#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const E2E_DIR = import.meta.dirname;
const REPO_ROOT = path.resolve(E2E_DIR, "../..");
const REPORTER_URL = pathToFileURL(
  path.join(E2E_DIR, "helpers/json-reporter.mjs"),
).href;

const TIER_DIRS = {
  "1": "tier1-features",
  "2": "tier2-boundaries",
  "3": "tier3-interactions",
  "4": "tier4-scenarios",
};

const VALID_TIERS = new Set(["1", "2", "3", "4", "all"]);
const VALID_MILESTONES = new Set(["M1", "M2", "M3", "M4", "all"]);
const VALID_FEATURE_RE = /^F(?:0[1-9]|1[0-6])$/;

function printUsage(stream = process.stdout) {
  stream.write(
    [
      "Usage: node tests/e2e/run-e2e.mjs [options]",
      "",
      "Zero-dependency opaque-box E2E test runner for web-coding-skill (Tiers 1-4).",
      "",
      "Options:",
      "  --tier <1|2|3|4|all>        Run a specific tier or all tiers (default: all)",
      "  --milestone <M1|M2|M3|M4|all> Filter tests by milestone tag (default: all)",
      "  --feature <F01..F16>        Filter tests by feature tag (optional)",
      "  --json                      Emit a single pure JSON result object to stdout",
      "  --skip-skills-ref           Use local offline spec validator instead of uvx",
      "  -h, --help                  Show this help message and exit 0",
      "",
      "Exit codes:",
      "  0  All selected tests passed (total > 0, failed === 0, skipped === 0)",
      "  1  One or more tests failed, were skipped, or matched 0 tests",
      "  2  Invalid CLI usage or flag value",
      "",
    ].join("\n"),
  );
}

function parseCliArgs(argv) {
  const opts = {
    tier: "all",
    milestone: "all",
    feature: null,
    json: false,
    skipSkillsRef: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      opts.help = true;
      continue;
    }
    if (arg === "--json") {
      opts.json = true;
      continue;
    }
    if (arg === "--skip-skills-ref") {
      opts.skipSkillsRef = true;
      continue;
    }

    const eqIdx = arg.indexOf("=");
    const flag = eqIdx !== -1 ? arg.slice(0, eqIdx) : arg;
    const inlineVal = eqIdx !== -1 ? arg.slice(eqIdx + 1) : null;

    if (flag === "--tier" || flag === "--milestone" || flag === "--feature") {
      let val = inlineVal;
      if (val === null) {
        if (i + 1 >= argv.length || argv[i + 1].startsWith("-")) {
          return { error: `Missing value for ${flag}` };
        }
        val = argv[++i];
      }
      if (!val || !val.trim()) {
        return { error: `Empty value for ${flag}` };
      }

      if (flag === "--tier") {
        if (!VALID_TIERS.has(val)) {
          return { error: `Invalid --tier "${val}" (expected 1, 2, 3, 4, or all)` };
        }
        opts.tier = val;
      } else if (flag === "--milestone") {
        if (!VALID_MILESTONES.has(val)) {
          return {
            error: `Invalid --milestone "${val}" (expected M1, M2, M3, M4, or all)`,
          };
        }
        opts.milestone = val;
      } else if (flag === "--feature") {
        if (val === "all") {
          opts.feature = null;
        } else if (!VALID_FEATURE_RE.test(val)) {
          return {
            error: `Invalid --feature "${val}" (expected F01..F16 or all)`,
          };
        } else {
          opts.feature = val;
        }
      }
      continue;
    }

    return { error: `Unknown argument: ${arg}` };
  }

  return { opts };
}

function discoverTierFiles(tier) {
  const tiers = tier === "all" ? ["1", "2", "3", "4"] : [tier];
  const files = [];
  for (const t of tiers) {
    const dir = path.join(E2E_DIR, TIER_DIRS[t]);
    if (!fs.existsSync(dir)) continue;
    const entries = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isFile() && e.name.endsWith(".e2e.test.mjs"))
      .map((e) => path.join(dir, e.name))
      .sort();
    files.push(...entries);
  }
  return files;
}

function inferTierFromFile(filePath) {
  const rel = path.relative(E2E_DIR, filePath).replace(/\\/g, "/");
  for (const [tierNum, dirName] of Object.entries(TIER_DIRS)) {
    if (rel.startsWith(dirName + "/")) return Number(tierNum);
  }
  return null;
}

function buildNamePattern(milestone, feature) {
  const lookaheads = [];
  if (feature) {
    lookaheads.push(`(?=.*\\[${feature}\\])`);
  }
  if (milestone && milestone !== "all") {
    lookaheads.push(`(?=.*\\[${milestone}\\])`);
  }
  if (lookaheads.length === 0) return null;
  return `^${lookaheads.join("")}.*$`;
}

function main() {
  const parsed = parseCliArgs(process.argv.slice(2));
  if (parsed.error) {
    process.stderr.write(`Error: ${parsed.error}\n\n`);
    printUsage(process.stderr);
    process.exit(2);
  }

  const { opts } = parsed;
  if (opts.help) {
    printUsage(process.stdout);
    process.exit(0);
  }

  const files = discoverTierFiles(opts.tier);
  if (files.length === 0) {
    const msg = `No E2E test files found for tier "${opts.tier}" under ${E2E_DIR}`;
    if (opts.json) {
      process.stdout.write(
        JSON.stringify(
          {
            ok: false,
            tier: opts.tier,
            milestone: opts.milestone,
            feature: opts.feature,
            total: 0,
            passed: 0,
            failed: 0,
            skipped: 0,
            durationMs: 0,
            files: [],
            tests: [],
            error: msg,
          },
          null,
          2,
        ) + "\n",
      );
    } else {
      process.stderr.write(`Error: ${msg}\n`);
    }
    process.exit(1);
  }

  const pattern = buildNamePattern(opts.milestone, opts.feature);
  const env = { ...process.env };
  if (opts.skipSkillsRef) {
    env.WCS_E2E_SKIP_SKILLS_REF = "1";
  }

  const startMs = Date.now();

  if (!opts.json) {
    const nodeArgs = ["--test", "--test-reporter=spec"];
    if (pattern) {
      nodeArgs.push(`--test-name-pattern=${pattern}`);
    }
    nodeArgs.push(...files);

    const res = spawnSync(process.execPath, nodeArgs, {
      cwd: REPO_ROOT,
      env,
      stdio: "inherit",
    });

    if (res.error) {
      process.stderr.write(`Runner error: ${res.error.message}\n`);
      process.exit(1);
    }
    process.exit(res.status === 0 ? 0 : 1);
  }

  // --json mode: isolate structured output to a temp NDJSON file so stdout stays 100% pure JSON
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wcs-e2e-report-"));
  const reportFile = path.join(tmpDir, "events.ndjson");
  env.WCS_E2E_REPORT_FILE = reportFile;

  try {
    const nodeArgs = ["--test", `--test-reporter=${REPORTER_URL}`];
    if (pattern) {
      nodeArgs.push(`--test-name-pattern=${pattern}`);
    }
    nodeArgs.push(...files);

    const res = spawnSync(process.execPath, nodeArgs, {
      cwd: REPO_ROOT,
      env,
      encoding: "utf8",
      maxBuffer: 50 * 1024 * 1024,
    });

    const durationMs = Date.now() - startMs;
    const tests = [];

    if (fs.existsSync(reportFile)) {
      const lines = fs
        .readFileSync(reportFile, "utf8")
        .split("\n")
        .filter((l) => l.trim().length > 0);
      for (const line of lines) {
        const rec = JSON.parse(line);
        const relFile = rec.file
          ? path.relative(REPO_ROOT, rec.file).replace(/\\/g, "/")
          : "";
        let status = rec.type === "test:pass" ? "pass" : "fail";
        if (rec.skip || rec.todo) {
          status = "skip";
        }
        tests.push({
          name: rec.name,
          file: relFile,
          tier: rec.file ? inferTierFromFile(rec.file) : null,
          status,
          durationMs: Math.round(rec.durationMs * 100) / 100,
          error: rec.error,
        });
      }
    }

    const passed = tests.filter((t) => t.status === "pass").length;
    const failed = tests.filter((t) => t.status === "fail").length;
    const skipped = tests.filter((t) => t.status === "skip").length;
    const total = tests.length;
    const childFailed = res.status !== 0 || Boolean(res.error);
    const ok = !childFailed && total > 0 && failed === 0 && skipped === 0;

    const payload = {
      ok,
      tier: opts.tier,
      milestone: opts.milestone,
      feature: opts.feature,
      total,
      passed,
      failed,
      skipped,
      durationMs,
      files: files.map((f) => path.relative(REPO_ROOT, f).replace(/\\/g, "/")),
      tests,
    };

    if (childFailed && failed === 0) {
      payload.runnerError =
        res.error?.message ||
        (res.stderr || res.stdout || `node --test exited with code ${res.status}`).trim();
    }

    process.stdout.write(JSON.stringify(payload, null, 2) + "\n");
    process.exit(ok ? 0 : 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();
