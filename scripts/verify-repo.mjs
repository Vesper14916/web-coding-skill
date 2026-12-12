#!/usr/bin/env node
// verify-repo.mjs: unified local & CI verification runner for web-coding-skill.
// Zero external dependencies; Node >= 20 ESM only.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

const SKILLS_REF_PIN =
  "git+https://github.com/agentskills/agentskills@83021e2be457a9b6679148719c1f6074f0ad975e#subdirectory=skills-ref";

const HELP = `Usage: node scripts/verify-repo.mjs [options]

Runs all repository verification checks in deterministic order.

Options:
  --skip-skills-ref   Skip uvx skills-ref validate (for offline environments)
  --skip-pitfalls     Skip pitfalls.mjs lint, query budget checks, and tests/pitfalls.test.mjs
  --skip-sync         Skip sync-skill.mjs check --all, synced copies, and tests/sync-skill.test.mjs
  --skip-e2e          Skip tests/e2e/*.test.mjs if present
  -h, --help          Show this help message

Exit codes:
  0  All executed verification steps passed
  1  One or more verification steps failed
  2  CLI usage error (unknown flag or unexpected argument)`;

function parseArgs(argv) {
  const opts = {
    skipSkillsRef: false,
    skipPitfalls: false,
    skipSync: false,
    skipE2e: false,
    help: false,
  };
  for (const arg of argv) {
    if (arg === "-h" || arg === "--help") {
      opts.help = true;
      return opts;
    }
    if (arg === "--skip-skills-ref") opts.skipSkillsRef = true;
    else if (arg === "--skip-pitfalls") opts.skipPitfalls = true;
    else if (arg === "--skip-sync") opts.skipSync = true;
    else if (arg === "--skip-e2e") opts.skipE2e = true;
    else return { error: `unknown argument: ${arg}` };
  }
  return opts;
}

function runCmd(cmd, args, { cwd = REPO_ROOT, env = process.env } = {}) {
  const res = spawnSync(cmd, args, { cwd, env, encoding: "utf8" });
  return {
    status: res.status,
    stdout: res.stdout || "",
    stderr: res.stderr || "",
    error: res.error || null,
  };
}

function formatFailure(res, fallback = "") {
  if (res.error) return res.error.message;
  const out = `${res.stderr}\n${res.stdout}`.trim();
  if (!out) return fallback || `exited with status ${res.status}`;
  return out.split(/\r?\n/).slice(0, 12).join("\n  ");
}

function discoverSiteSkillDirs(root) {
  const sitesDir = path.join(root, "sites");
  if (!fs.existsSync(sitesDir)) return [];
  const found = [];
  for (const entry of fs.readdirSync(sitesDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const candidate = path.join(sitesDir, entry.name, ".agents", "skills", "web-coding");
    if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
      found.push(candidate);
    }
  }
  return found;
}

function collectFilesRecursive(dir, predicate) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  function walk(cur) {
    const entries = fs.readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      if (e.name === "node_modules" || e.name === ".git") continue;
      const abs = path.join(cur, e.name);
      if (e.isDirectory()) walk(abs);
      else if (e.isFile() && predicate(abs, e.name)) results.push(abs);
    }
  }
  walk(dir);
  return results;
}

function parseSkillDescription(skillMdText) {
  const text = skillMdText.replace(/^\uFEFF/, "");
  const lines = text.split(/\r?\n/);
  if (lines[0] !== "---") return { error: "missing opening '---' YAML frontmatter" };
  const end = lines.indexOf("---", 1);
  if (end === -1) return { error: "unclosed YAML frontmatter" };

  for (let i = 1; i < end; i++) {
    const m = /^description:\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    const raw = m[1].trim();
    // Block scalar (> , >- , | , |-)
    if (/^[>|][+-]?$/.test(raw)) {
      const folded = raw.startsWith(">");
      const blockLines = [];
      let baseIndent = null;
      for (let j = i + 1; j < end; j++) {
        const l = lines[j];
        if (l.trim() === "") {
          blockLines.push("");
          continue;
        }
        const ind = l.match(/^(\s*)/)[1].length;
        if (ind === 0) break;
        if (baseIndent === null) baseIndent = ind;
        blockLines.push(l.slice(Math.min(baseIndent, ind)));
      }
      while (blockLines.length > 0 && blockLines[blockLines.length - 1] === "") blockLines.pop();
      const desc = folded ? blockLines.join(" ").replace(/\s+/g, " ").trim() : blockLines.join("\n").trim();
      return { description: desc };
    }
    // Double-quoted scalar
    if (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2) {
      try {
        return { description: JSON.parse(raw) };
      } catch {
        return { description: raw.slice(1, -1) };
      }
    }
    // Single-quoted scalar
    if (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2) {
      return { description: raw.slice(1, -1).replace(/''/g, "'") };
    }
    // Plain scalar (may wrap onto indented continuation lines)
    const parts = [raw];
    for (let j = i + 1; j < end; j++) {
      if (/^\s+\S/.test(lines[j])) parts.push(lines[j].trim());
      else break;
    }
    return { description: parts.join(" ").trim() };
  }
  return { error: "missing description field in frontmatter" };
}

function runAllChecks(opts) {
  let passed = 0;
  let failed = 0;
  let skipped = 0;

  function record(name, status, detail = "") {
    if (status === "PASS") passed++;
    else if (status === "FAIL") failed++;
    else skipped++;
    const suffix = detail ? ` — ${detail}` : "";
    console.log(`[${status}] ${name}${suffix}`);
  }

  function step(name, fn) {
    try {
      const detail = fn();
      record(name, "PASS", typeof detail === "string" ? detail : "");
    } catch (err) {
      record(name, "FAIL", err instanceof Error ? err.message : String(err));
    }
  }

  const skillDir = path.join(REPO_ROOT, "skills", "web-coding");
  const pitfallsScript = path.join(skillDir, "scripts", "pitfalls.mjs");
  const checkStateScript = path.join(skillDir, "scripts", "check-state.mjs");
  const testGuardScript = path.join(skillDir, "scripts", "test-guard-push.mjs");
  const wcCheckScript = path.join(skillDir, "scripts", "wc-check.mjs");
  const syncScript = path.join(REPO_ROOT, "scripts", "sync-skill.mjs");

  // 1. skills-ref validate
  if (opts.skipSkillsRef) {
    record("1. skills-ref validate", "SKIP", "--skip-skills-ref");
  } else {
    step("1. skills-ref validate", () => {
      const targets = [skillDir];
      if (!opts.skipSync) {
        targets.push(path.join(REPO_ROOT, "plugins", "web-coding", "skills", "web-coding"));
        targets.push(...discoverSiteSkillDirs(REPO_ROOT));
      }
      for (const dir of targets) {
        const res = runCmd("uvx", ["--from", SKILLS_REF_PIN, "skills-ref", "validate", dir]);
        if (res.status !== 0) {
          throw new Error(`${path.relative(REPO_ROOT, dir)}: ${formatFailure(res)}`);
        }
      }
      return `${targets.length} skill dir(s) valid`;
    });
  }

  // 2. SKILL.md size & frontmatter limits
  step("2. SKILL.md line & description limits", () => {
    const targets = [path.join(skillDir, "SKILL.md")];
    if (!opts.skipSync) {
      targets.push(path.join(REPO_ROOT, "plugins", "web-coding", "skills", "web-coding", "SKILL.md"));
      for (const d of discoverSiteSkillDirs(REPO_ROOT)) {
        targets.push(path.join(d, "SKILL.md"));
      }
    }
    const summary = [];
    for (const file of targets) {
      const rel = path.relative(REPO_ROOT, file);
      if (!fs.existsSync(file)) throw new Error(`missing ${rel}`);
      const content = fs.readFileSync(file, "utf8");
      const lines = (content.match(/\n/g) || []).length;
      if (lines > 500) throw new Error(`${rel}: ${lines} lines (limit <= 500)`);
      const parsed = parseSkillDescription(content);
      if (parsed.error) throw new Error(`${rel}: ${parsed.error}`);
      if (!parsed.description) throw new Error(`${rel}: description is empty`);
      if (parsed.description.length > 1024) {
        throw new Error(`${rel}: description is ${parsed.description.length} chars (limit <= 1024)`);
      }
      summary.push(`${rel} (${lines} lines, ${parsed.description.length} chars)`);
    }
    return summary.join("; ");
  });

  // 3. pitfalls.mjs lint + query budget checks
  if (opts.skipPitfalls) {
    record("3. pitfalls.mjs lint & query budget", "SKIP", "--skip-pitfalls");
  } else {
    step("3. pitfalls.mjs lint & query budget", () => {
      const pitDir = path.join(skillDir, "references", "pitfalls");
      const lint = runCmd(process.execPath, [pitfallsScript, "lint", pitDir]);
      if (lint.status !== 0) throw new Error(`lint failed:\n  ${formatFailure(lint)}`);

      const q3 = runCmd(process.execPath, [pitfallsScript, "query", "--phase", "P2", "--limit", "3"]);
      if (q3.status !== 0) throw new Error(`query --phase P2 --limit 3 failed:\n  ${formatFailure(q3)}`);
      const q3Lines = q3.stdout.trim().split(/\r?\n/);
      const wcLines = q3Lines.filter((l) => /^WC/.test(l));
      if (wcLines.length !== 3) throw new Error(`expected 3 WC lines, got ${wcLines.length}`);
      if (!/^\(\+\d+ omitted; run with --all\)$/.test(q3Lines[q3Lines.length - 1] || "")) {
        throw new Error(`missing omitted line at end of query output: ${q3Lines[q3Lines.length - 1]}`);
      }

      const q3Json = runCmd(process.execPath, [pitfallsScript, "query", "--phase", "P2", "--limit", "3", "--format", "json"]);
      if (q3Json.status !== 0) throw new Error(`query json failed:\n  ${formatFailure(q3Json)}`);
      const parsed = JSON.parse(q3Json.stdout);
      if (!Array.isArray(parsed.entries) || parsed.entries.length !== 3 || !(parsed.omitted > 0) || !/omitted; run with --all/.test(parsed.omittedNote || "")) {
        throw new Error(`unexpected json query budget payload: ${q3Json.stdout.slice(0, 200)}`);
      }

      const qAll = runCmd(process.execPath, [pitfallsScript, "query", "--phase", "P2", "--all"]);
      if (qAll.status !== 0) throw new Error(`query --all failed:\n  ${formatFailure(qAll)}`);
      if (/omitted; run with --all/.test(qAll.stdout)) throw new Error("query --all still reported omitted entries");

      for (const ph of ["P1", "P1b"]) {
        const qp = runCmd(process.execPath, [pitfallsScript, "query", "--phase", ph, "--limit", "1"]);
        if (qp.status !== 0) throw new Error(`query --phase ${ph} failed:\n  ${formatFailure(qp)}`);
      }
      return "lint clean + query budgets verified";
    });
  }

  // 4. check-state.mjs on template + sites/reality-rift
  step("4. check-state.mjs (template & sites/reality-rift)", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wc-verify-state-"));
    try {
      const dst = path.join(tmp, ".web-coding", "state.md");
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(path.join(skillDir, "assets", "templates", "state.md"), dst);
      const rTmpl = runCmd(process.execPath, [checkStateScript, tmp]);
      if (rTmpl.status !== 0) throw new Error(`template state failed:\n  ${formatFailure(rTmpl)}`);
      const jTmpl = JSON.parse(rTmpl.stdout);
      if (jTmpl.ok !== true) throw new Error("template state ok !== true");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }

    const rSite = runCmd(process.execPath, [checkStateScript, path.join(REPO_ROOT, "sites", "reality-rift")]);
    if (rSite.status !== 0) throw new Error(`sites/reality-rift state failed:\n  ${formatFailure(rSite)}`);
    const jSite = JSON.parse(rSite.stdout);
    if (jSite.ok !== true || !Array.isArray(jSite.problems) || jSite.problems.length !== 0) {
      throw new Error(`sites/reality-rift check-state returned problems: ${JSON.stringify(jSite.problems)}`);
    }
    return "template + sites/reality-rift valid";
  });

  // 5. bash -n on all shell script templates
  step("5. bash -n on shell script templates", () => {
    const templatesDir = path.join(skillDir, "assets", "templates");
    const shellFiles = collectFilesRecursive(templatesDir, (abs, name) => {
      if (name.endsWith(".sh") || name.endsWith(".sh.tmpl")) return true;
      if (path.basename(path.dirname(abs)) === "githooks") return true;
      const head = fs.readFileSync(abs, "utf8").slice(0, 64);
      return /^#!\/usr\/bin\/env\s+bash|^#!\/bin\/(?:ba)?sh/.test(head);
    });
    if (shellFiles.length === 0) throw new Error("no shell templates found");
    for (const file of shellFiles) {
      const res = runCmd("bash", ["-n", file]);
      if (res.status !== 0) throw new Error(`${path.relative(REPO_ROOT, file)}: ${formatFailure(res)}`);
    }
    return `${shellFiles.length} shell script(s) clean`;
  });

  // 6. node --check on all .mjs files
  step("6. node --check on all .mjs files", () => {
    const roots = [
      path.join(REPO_ROOT, "scripts"),
      path.join(skillDir, "scripts"),
      path.join(REPO_ROOT, "evals"),
      path.join(REPO_ROOT, "tests"),
    ];
    const files = [];
    for (const r of roots) {
      files.push(...collectFilesRecursive(r, (_abs, name) => name.endsWith(".mjs")));
    }
    files.sort((a, b) => a.localeCompare(b));
    if (files.length === 0) throw new Error("no .mjs files found");
    for (const file of files) {
      const res = runCmd(process.execPath, ["--check", file]);
      if (res.status !== 0) throw new Error(`${path.relative(REPO_ROOT, file)}: ${formatFailure(res)}`);
    }
    return `${files.length} .mjs file(s) clean`;
  });

  // 7. test-guard-push.mjs
  step("7. test-guard-push.mjs", () => {
    const res = runCmd(process.execPath, [testGuardScript]);
    if (res.status !== 0) throw new Error(`test-guard-push failed:\n  ${formatFailure(res)}`);
    const lastLine = res.stdout.trim().split(/\r?\n/).pop() || "passed";
    return lastLine;
  });

  // 8. wc-check.mjs --list + clean/dirty fixture + repo workflow self-checks
  step("8. wc-check.mjs (list, fixture, repo workflows)", () => {
    const listRes = runCmd(process.execPath, [wcCheckScript, "--list"]);
    if (listRes.status !== 0) throw new Error(`wc-check --list failed:\n  ${formatFailure(listRes)}`);

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wc-verify-fixture-"));
    try {
      const repoDir = path.join(tmp, "repo");
      fs.mkdirSync(repoDir, { recursive: true });
      const T = path.join(skillDir, "assets", "templates");
      const gitEnv = {
        ...process.env,
        GIT_CONFIG_GLOBAL: path.join(tmp, "gitconfig"),
        GIT_CONFIG_NOSYSTEM: "1",
      };
      fs.writeFileSync(gitEnv.GIT_CONFIG_GLOBAL, "[user]\n\tname = t\n\temail = t@example.com\n[init]\n\tdefaultBranch = main\n");

      const initRes = runCmd("git", ["init", "-q", "."], { cwd: repoDir, env: gitEnv });
      if (initRes.status !== 0) throw new Error(`git init failed: ${formatFailure(initRes)}`);

      fs.mkdirSync(path.join(repoDir, ".github", "workflows"), { recursive: true });
      fs.mkdirSync(path.join(repoDir, ".claude", "hooks"), { recursive: true });
      fs.mkdirSync(path.join(repoDir, ".githooks"), { recursive: true });
      fs.mkdirSync(path.join(repoDir, "src", "server"), { recursive: true });

      fs.copyFileSync(path.join(T, "ci.yml.tmpl"), path.join(repoDir, ".github", "workflows", "ci.yml"));
      fs.copyFileSync(path.join(T, "main-guard.yml.tmpl"), path.join(repoDir, ".github", "workflows", "main-guard.yml"));
      fs.copyFileSync(path.join(T, "e2e", "e2e-ci.yml.tmpl"), path.join(repoDir, ".github", "workflows", "e2e.yml"));
      fs.copyFileSync(path.join(T, "claude-settings.json.tmpl"), path.join(repoDir, ".claude", "settings.json"));
      fs.copyFileSync(path.join(T, "guard-push.sh.tmpl"), path.join(repoDir, ".claude", "hooks", "guard-push.sh"));
      fs.chmodSync(path.join(repoDir, ".claude", "hooks", "guard-push.sh"), 0o755);
      fs.copyFileSync(path.join(T, "githooks", "pre-push.tmpl"), path.join(repoDir, ".githooks", "pre-push"));
      fs.chmodSync(path.join(repoDir, ".githooks", "pre-push"), 0o755);

      fs.writeFileSync(path.join(repoDir, ".nvmrc"), "22\n");
      fs.writeFileSync(path.join(repoDir, "package.json"), JSON.stringify({ name: "fixture", scripts: { check: "true" } }, null, 2) + "\n");
      fs.writeFileSync(path.join(repoDir, "package-lock.json"), "{}\n");
      fs.writeFileSync(path.join(repoDir, ".env.example"), "NEXT_PUBLIC_SUPABASE_ANON_KEY=\nSUPABASE_SECRET_KEY=\n");
      fs.writeFileSync(path.join(repoDir, "src", "server", "db.ts"), 'import "server-only";\nexport const db = 1;\n');

      const addClean = runCmd("git", ["add", "-A"], { cwd: repoDir, env: gitEnv });
      if (addClean.status !== 0) throw new Error(`git add clean fixture failed: ${formatFailure(addClean)}`);

      const cleanCheck = runCmd(process.execPath, [wcCheckScript, "--root", repoDir]);
      if (cleanCheck.status !== 0) {
        throw new Error(`clean fixture failed wc-check:\n  ${formatFailure(cleanCheck)}`);
      }

      // Plant violations and verify wc-check catches them
      fs.writeFileSync(path.join(repoDir, "src", "server", "leak.ts"), "export const x = 1;\n");
      fs.appendFileSync(path.join(repoDir, ".env.example"), "NEXT_PUBLIC_API_SECRET=\n");
      const badStep = ["      - run: npm", "install"].join(" ");
      fs.appendFileSync(path.join(repoDir, ".github", "workflows", "ci.yml"), `${badStep}\n`);
      runCmd("git", ["add", "-A"], { cwd: repoDir, env: gitEnv });

      const dirtyCheck = runCmd(process.execPath, [wcCheckScript, "--root", repoDir, "--json"]);
      if (dirtyCheck.status !== 1) {
        throw new Error(`expected planted violations to exit 1, got ${dirtyCheck.status}`);
      }
      const report = JSON.parse(dirtyCheck.stdout);
      for (const id of ["server-only-import", "public-secret-names", "ci-npm-ci"]) {
        const entry = (report.checks || []).find((c) => c.id === id);
        if (!entry || entry.status !== "fail") {
          throw new Error(`expected check "${id}" to fail on planted violations`);
        }
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }

    const wfSelf = runCmd(process.execPath, [
      wcCheckScript,
      "--root",
      REPO_ROOT,
      "--only",
      "no-pull-request-target,workflow-run-injection,workflow-permissions,workflow-timeouts,ci-npm-ci",
    ]);
    if (wfSelf.status !== 0) {
      throw new Error(`repo workflow self-check failed:\n  ${formatFailure(wfSelf)}`);
    }
    return "list + clean/dirty fixtures + repo workflows clean";
  });

  // 9. sync-skill.mjs check --all
  if (opts.skipSync) {
    record("9. sync-skill.mjs check --all", "SKIP", "--skip-sync");
  } else {
    step("9. sync-skill.mjs check --all", () => {
      const res = runCmd(process.execPath, [syncScript, "check", "--all"]);
      if (res.status !== 0) throw new Error(`sync drift detected:\n  ${formatFailure(res)}`);
      return "zero drift";
    });
  }

  // 10. Repository unit tests (+ optional E2E tests)
  step("10a. unit tests (tests/*.test.mjs)", () => {
    const testsDir = path.join(REPO_ROOT, "tests");
    if (!fs.existsSync(testsDir)) throw new Error("tests/ directory missing");
    const excluded = [];
    const unitFiles = fs
      .readdirSync(testsDir, { withFileTypes: true })
      .filter((e) => {
        if (!e.isFile() || !e.name.endsWith(".test.mjs")) return false;
        if (opts.skipSync && e.name === "sync-skill.test.mjs") {
          excluded.push(`${e.name} (--skip-sync)`);
          return false;
        }
        if (opts.skipPitfalls && e.name === "pitfalls.test.mjs") {
          excluded.push(`${e.name} (--skip-pitfalls)`);
          return false;
        }
        return true;
      })
      .map((e) => path.join(testsDir, e.name))
      .sort((a, b) => a.localeCompare(b));
    if (unitFiles.length === 0) throw new Error("no tests/*.test.mjs files found");
    const res = runCmd(process.execPath, ["--test", ...unitFiles]);
    if (res.status !== 0) throw new Error(`unit tests failed:\n  ${formatFailure(res)}`);
    const note = excluded.length ? ` (excluded: ${excluded.join(", ")})` : "";
    return `${unitFiles.length} test file(s) passed${note}`;
  });

  const e2eDir = path.join(REPO_ROOT, "tests", "e2e");
  const e2eFiles = fs.existsSync(e2eDir)
    ? collectFilesRecursive(e2eDir, (_abs, name) => name.endsWith(".test.mjs"))
    : [];
  if (opts.skipE2e) {
    record("10b. e2e tests (tests/e2e/*.test.mjs)", "SKIP", "--skip-e2e");
  } else if (e2eFiles.length === 0) {
    record("10b. e2e tests (tests/e2e/*.test.mjs)", "SKIP", "no tests/e2e/*.test.mjs present");
  } else {
    step("10b. e2e tests (tests/e2e/*.test.mjs)", () => {
      const res = runCmd(process.execPath, ["--test", ...e2eFiles]);
      if (res.status !== 0) throw new Error(`e2e tests failed:\n  ${formatFailure(res)}`);
      return `${e2eFiles.length} e2e test file(s) passed`;
    });
  }

  console.log(`\nverify-repo: ${passed} passed, ${failed} failed, ${skipped} skipped`);
  return failed > 0 ? 1 : 0;
}

function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    process.stdout.write(`${HELP}\n`);
    return 0;
  }
  if (opts.error) {
    process.stderr.write(`verify-repo: ${opts.error}\n\n${HELP}\n`);
    return 2;
  }
  return runAllChecks(opts);
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = main();
}
