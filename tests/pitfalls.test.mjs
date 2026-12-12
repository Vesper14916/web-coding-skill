import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  CHECK_PREFIXES,
  DEFAULT_DIR,
  MACHINE_KINDS,
  QUERY_KINDS,
  checkReferences,
  collectRetiredFiles,
  computeStats,
  fileWeights,
  parseCheck,
  parseRetiredFile,
  templateStepNames,
  validateTemplateRef,
} from "../skills/web-coding/scripts/pitfalls.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");
const PITFALLS_CLI = path.join(REPO_ROOT, "skills", "web-coding", "scripts", "pitfalls.mjs");
const LIVE_PITFALLS_DIR = path.join(REPO_ROOT, "skills", "web-coding", "references", "pitfalls");
const REALITY_RIFT_LOCAL = path.join(REPO_ROOT, "sites", "reality-rift", ".web-coding");

const tempDirs = [];

function makeTempDir(prefix = "pitfalls-test-") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
}

function runCli(args, cwd = REPO_ROOT) {
  return spawnSync(process.execPath, [PITFALLS_CLI, ...args], {
    cwd,
    encoding: "utf8",
  });
}

function makeEntry({
  id = "WC-FE-001",
  title = "Example pitfall",
  applies = "any",
  phase = "P1",
  stack = "any",
  severity = "P1",
  symptom = "something breaks",
  cause = "missing guard",
  rule = "always guard",
  check = "review: inspect the guard",
  source = "project test",
  tail = "",
} = {}) {
  const lines = [
    `### ${id} · ${title}`,
    `- applies: ${applies} · phase: ${phase} · stack: ${stack} · severity: ${severity}`,
    `- symptom: ${symptom}`,
    `- cause: ${cause}`,
    `- rule: ${rule}`,
    `- check: ${check}`,
    `- source: ${source}`,
  ];
  if (tail) lines.push("", tail);
  return `${lines.join("\n")}\n`;
}

describe("pitfalls.mjs — exports & strict check: prefix parsing", () => {
  it("exports expected canonical constants", () => {
    assert.deepEqual(CHECK_PREFIXES, ["ci", "test", "grep", "review", "owner"]);
    assert.deepEqual(QUERY_KINDS, ["ci", "grep", "test-template", "test", "review", "owner"]);
    assert.deepEqual([...MACHINE_KINDS].sort(), ["ci", "grep", "test-template"]);
  });

  it("rejects unprefixed, unknown-prefix, empty, and malformed check: values", () => {
    const badCases = [
      "unit test foo",
      "rg -n foo src",
      "manual: inspect code",
      "rg: foo",
      "CI: Checkout",
      "http://example.com",
      "ci:",
      "test:",
      "grep:",
      "review:",
      "owner:",
      "ci:   ",
      "ci:Checkout",
      "review:check diff",
      "ci: ; note only",
      "grep: ; note only",
      "test: ; note only",
      "test: template: ; note only",
      "test: template:",
      "test: Template:e2e/smoke.spec.ts.tmpl",
      "grep: env-files, ",
      "grep: , env-files",
      "grep: env-files, , lockfile",
    ];
    for (const val of badCases) {
      const r = parseCheck(val);
      assert.ok(r.error, `expected parseCheck(${JSON.stringify(val)}) to error, got ${JSON.stringify(r)}`);
    }
  });

  it("accepts all 6 canonical check forms with exact checkKind and machine flag", () => {
    const ci = parseCheck("ci: Check (npm run check); runs with no secrets");
    assert.equal(ci.error, undefined);
    assert.equal(ci.kind, "ci");
    assert.equal(ci.ref, "Check (npm run check)");
    assert.equal(ci.machine, true);

    const grep = parseCheck("grep: env-files, committed-secrets; extra note");
    assert.equal(grep.error, undefined);
    assert.equal(grep.kind, "grep");
    assert.equal(grep.ref, "env-files, committed-secrets");
    assert.equal(grep.machine, true);

    const tpl = parseCheck("test: template:e2e/fixtures.ts.tmpl; auto fixture");
    assert.equal(tpl.error, undefined);
    assert.equal(tpl.kind, "test-template");
    assert.equal(tpl.ref, "e2e/fixtures.ts.tmpl");
    assert.equal(tpl.machine, true);

    const tplTicks = parseCheck("test: template:`e2e/smoke.spec.ts.tmpl`; backticks allowed");
    assert.equal(tplTicks.error, undefined);
    assert.equal(tplTicks.kind, "test-template");
    assert.equal(tplTicks.ref, "e2e/smoke.spec.ts.tmpl");
    assert.equal(tplTicks.machine, true);

    const test = parseCheck("test: unit test checking edge cases");
    assert.equal(test.error, undefined);
    assert.equal(test.kind, "test");
    assert.equal(test.machine, false);

    const rev = parseCheck("review: compare workflow steps with package.json");
    assert.equal(rev.error, undefined);
    assert.equal(rev.kind, "review");
    assert.equal(rev.machine, false);

    const owner = parseCheck("owner: confirm DNS records in dashboard");
    assert.equal(owner.error, undefined);
    assert.equal(owner.kind, "owner");
    assert.equal(owner.machine, false);
  });

  it("fails lint CLI with exit 1 on unprefixed check: in active files", () => {
    const dir = makeTempDir();
    const pitfallsDir = path.join(dir, "pitfalls");
    writeFile(
      path.join(pitfallsDir, "frontend.md"),
      `# Frontend\n\n${makeEntry({ id: "WC-FE-001", check: "unit test without prefix" })}`,
    );
    const res = runCli(["lint", pitfallsDir]);
    assert.equal(res.status, 1);
    assert.match(res.stdout, /missing kind prefix/);
  });
});

describe("pitfalls.mjs — reference validation & template path traversal", () => {
  it("extracts real workflow step names from assets/templates/*.yml.tmpl", () => {
    const steps = templateStepNames();
    assert.ok(steps.has("Checkout"));
    assert.ok(steps.has("Check (npm run check)"));
    assert.ok(steps.has("Compute data base commit"));
    assert.ok(steps.has("Cache Playwright browsers"));
    assert.ok(steps.has("Smoke e2e against the preview URL"));
    assert.ok(steps.has("Pushed commit came from a merged pull request"));
    // Commented step must not be matched
    assert.ok(!steps.has("Validate project skills"));
  });

  it("validates ci:, grep:, and test: template: references in lint", () => {
    const dir = makeTempDir();
    const pitfallsDir = path.join(dir, "pitfalls");
    writeFile(
      path.join(pitfallsDir, "ci-testing.md"),
      [
        "# CI",
        "",
        makeEntry({ id: "WC-CI-001", check: "ci: Check (npm run check); clean env" }),
        makeEntry({ id: "WC-CI-002", check: "grep: env-files, no-audit-ignore; note" }),
        makeEntry({ id: "WC-CI-003", check: "test: template:e2e/smoke.spec.ts.tmpl; smoke" }),
        makeEntry({ id: "WC-CI-004", check: "test: unit test authored per project" }),
        makeEntry({ id: "WC-CI-005", check: "review: check PR diff" }),
        makeEntry({ id: "WC-CI-006", check: "owner: confirm on preview" }),
      ].join("\n"),
    );
    const ok = runCli(["lint", pitfallsDir]);
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.match(ok.stdout, /6 entries.*3 machine-checked/);

    // Invalid CI step
    writeFile(
      path.join(pitfallsDir, "ci-testing.md"),
      `# CI\n\n${makeEntry({ id: "WC-CI-001", check: "ci: Nonexistent Step" })}`,
    );
    const badCi = runCli(["lint", pitfallsDir]);
    assert.equal(badCi.status, 1);
    assert.match(badCi.stdout, /no step named "Nonexistent Step"/);

    // Invalid grep ID
    writeFile(
      path.join(pitfallsDir, "ci-testing.md"),
      `# CI\n\n${makeEntry({ id: "WC-CI-001", check: "grep: env-files, bogus-check-id" })}`,
    );
    const badGrep = runCli(["lint", pitfallsDir]);
    assert.equal(badGrep.status, 1);
    assert.match(badGrep.stdout, /"bogus-check-id" is not a wc-check ID/);
  });

  it("blocks missing files, directories, traversal, absolute, backslash, and symlink escapes in test: template:", async () => {
    const tmp = makeTempDir();
    const tplRoot = path.join(tmp, "templates");
    const outside = path.join(tmp, "secret.txt");
    writeFile(path.join(tplRoot, "e2e", "smoke.spec.ts.tmpl"), "export {};\n");
    writeFile(outside, "outside secret\n");
    fs.symlinkSync(outside, path.join(tplRoot, "e2e", "escape.tmpl"));

    // Valid regular file
    assert.equal(validateTemplateRef("e2e/smoke.spec.ts.tmpl", tplRoot).ok, true);

    const invalidRefs = [
      "e2e/nonexistent.ts",
      "e2e",
      "../secret.txt",
      "e2e/../../secret.txt",
      "/etc/passwd",
      "e2e\\smoke.spec.ts.tmpl",
      "e2e/./smoke.spec.ts.tmpl",
      "e2e//smoke.spec.ts.tmpl",
      "e2e/smoke.spec.ts.tmpl\0",
      "e2e/escape.tmpl",
    ];
    for (const ref of invalidRefs) {
      const r = validateTemplateRef(ref, tplRoot);
      assert.equal(r.ok, false, `expected validateTemplateRef(${JSON.stringify(ref)}) to fail`);
    }

    // Verify checkReferences enforces template validation even on WCL- entries
    const errors = [];
    await checkReferences(
      [{ id: "WCL-001", file: "/tmp/pitfalls.local.md", checkKind: "test-template", checkRef: "../secret.txt", checkLine: 6 }],
      errors,
      { templatesDir: tplRoot },
    );
    assert.equal(errors.length, 1);
    assert.match(errors[0].msg, /invalid test template path/);
  });
});

describe("pitfalls.mjs — local project entries (WCL-NNN)", () => {
  it("enforces strict check: prefixes on WCL- while allowing custom ci: steps and keeping test: visible", () => {
    const dir = makeTempDir();
    const localDir = path.join(dir, ".web-coding");
    writeFile(
      path.join(localDir, "pitfalls.local.md"),
      [
        "# Local pitfalls",
        "",
        makeEntry({ id: "WCL-001", check: "test: e2e check for hero" }),
        makeEntry({ id: "WCL-002", check: "ci: Project Custom CI Step" }),
        makeEntry({ id: "WCL-003", check: "review: verify visual alignment" }),
      ].join("\n"),
    );

    const lintRes = runCli(["lint", localDir]);
    assert.equal(lintRes.status, 0, lintRes.stdout + lintRes.stderr);
    assert.match(lintRes.stdout, /3 entries.*1 machine-checked/);

    // Query with --no-default should show WCL-001 (test) and WCL-003 (review), excluding WCL-002 (ci)
    const qRes = runCli(["query", "--no-default", "--format", "json", localDir]);
    assert.equal(qRes.status, 0, qRes.stderr);
    const data = JSON.parse(qRes.stdout);
    assert.deepEqual(
      data.entries.map((e) => e.id),
      ["WCL-001", "WCL-003"],
    );
    assert.equal(data.machineExcluded, 1);

    // Unprefixed WCL fails lint
    writeFile(
      path.join(localDir, "pitfalls.local.md"),
      `# Local\n\n${makeEntry({ id: "WCL-001", check: "e2e without prefix" })}`,
    );
    const badRes = runCli(["lint", localDir]);
    assert.equal(badRes.status, 1);
  });

  it("lints sites/reality-rift/.web-coding cleanly with 0 machine-checked", () => {
    const res = runCli(["lint", REALITY_RIFT_LOCAL]);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.match(res.stdout, /ok: 3 entries in 1 file\(s\) .*0 machine-checked/);
  });
});

describe("pitfalls.mjs — global ID uniqueness across active + archived/ + unsupported/", () => {
  it("allows non-colliding active + archived + unsupported (including mixed IDs and legacy unprefixed retired entries)", () => {
    const dir = makeTempDir();
    const pitfallsDir = path.join(dir, "pitfalls");
    writeFile(
      path.join(pitfallsDir, "frontend.md"),
      `# Frontend\n\n${makeEntry({ id: "WC-FE-001", check: "test: unit test" })}`,
    );
    writeFile(
      path.join(pitfallsDir, "archived", "duplicates.md"),
      [
        "# Archived",
        "",
        makeEntry({ id: "WC-FE-002", check: "legacy unprefixed check" }),
        makeEntry({ id: "WCM-JIG-001", check: "legacy unprefixed check" }),
      ].join("\n"),
    );
    writeFile(path.join(pitfallsDir, "archived", "README.md"), "### NOT-AN-ID\n");
    writeFile(
      path.join(pitfallsDir, "unsupported", "data-contract.md"),
      `# Unsupported\n\n${makeEntry({ id: "WC-DATA-032", check: "legacy unprefixed check" })}`,
    );
    writeFile(path.join(pitfallsDir, "unsupported", "README.md"), "### NOT-AN-ID\n");

    const res = runCli(["lint", pitfallsDir]);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.match(res.stdout, /ok: 1 entries in 1 file\(s\)/);

    const retired = collectRetiredFiles([pitfallsDir], [path.join(pitfallsDir, "frontend.md")]);
    assert.equal(retired.archivedFiles.length, 1);
    assert.equal(retired.unsupportedFiles.length, 1);
  });

  it("detects every collision pair and malformed headings in retired files", () => {
    // 1. active <-> archived (even when linting a single file!)
    {
      const dir = makeTempDir();
      const pitfallsDir = path.join(dir, "pitfalls");
      const fe = path.join(pitfallsDir, "frontend.md");
      writeFile(fe, `# Frontend\n\n${makeEntry({ id: "WC-FE-001", check: "review: check" })}`);
      writeFile(
        path.join(pitfallsDir, "archived", "frontend.md"),
        `# Archived\n\n${makeEntry({ id: "WC-FE-001", check: "old" })}`,
      );
      const resDir = runCli(["lint", pitfallsDir]);
      assert.equal(resDir.status, 1);
      assert.match(resDir.stdout, /duplicate ID WC-FE-001/);

      const resSingle = runCli(["lint", fe]);
      assert.equal(resSingle.status, 1);
      assert.match(resSingle.stdout, /duplicate ID WC-FE-001/);
    }

    // 2. active <-> unsupported
    {
      const dir = makeTempDir();
      const pitfallsDir = path.join(dir, "pitfalls");
      writeFile(
        path.join(pitfallsDir, "data-contract.md"),
        `# Data\n\n${makeEntry({ id: "WC-DATA-032", check: "review: check" })}`,
      );
      writeFile(
        path.join(pitfallsDir, "unsupported", "data-contract.md"),
        `# Unsupported\n\n${makeEntry({ id: "WC-DATA-032", check: "old" })}`,
      );
      const res = runCli(["lint", pitfallsDir]);
      assert.equal(res.status, 1);
      assert.match(res.stdout, /duplicate ID WC-DATA-032/);
    }

    // 3. archived <-> unsupported
    {
      const dir = makeTempDir();
      const pitfallsDir = path.join(dir, "pitfalls");
      writeFile(
        path.join(pitfallsDir, "frontend.md"),
        `# Frontend\n\n${makeEntry({ id: "WC-FE-001", check: "review: check" })}`,
      );
      writeFile(
        path.join(pitfallsDir, "archived", "a.md"),
        `# Archived\n\n${makeEntry({ id: "WC-DATA-032", check: "old" })}`,
      );
      writeFile(
        path.join(pitfallsDir, "unsupported", "u.md"),
        `# Unsupported\n\n${makeEntry({ id: "WC-DATA-032", check: "old" })}`,
      );
      const res = runCli(["lint", pitfallsDir]);
      assert.equal(res.status, 1);
      assert.match(res.stdout, /duplicate ID WC-DATA-032/);
    }

    // 4. archived <-> archived
    {
      const dir = makeTempDir();
      const pitfallsDir = path.join(dir, "pitfalls");
      writeFile(
        path.join(pitfallsDir, "frontend.md"),
        `# Frontend\n\n${makeEntry({ id: "WC-FE-001", check: "review: check" })}`,
      );
      writeFile(
        path.join(pitfallsDir, "archived", "a.md"),
        [
          "# Archived",
          "",
          makeEntry({ id: "WC-FE-009", check: "old" }),
          makeEntry({ id: "WC-FE-009", check: "old 2" }),
        ].join("\n"),
      );
      const res = runCli(["lint", pitfallsDir]);
      assert.equal(res.status, 1);
      assert.match(res.stdout, /duplicate ID WC-FE-009/);
    }

    // 5. malformed heading in archived/
    {
      const dir = makeTempDir();
      const pitfallsDir = path.join(dir, "pitfalls");
      writeFile(
        path.join(pitfallsDir, "frontend.md"),
        `# Frontend\n\n${makeEntry({ id: "WC-FE-001", check: "review: check" })}`,
      );
      const badArchived = path.join(pitfallsDir, "archived", "bad.md");
      writeFile(badArchived, "# Archived\n\n### BAD-ID · malformed\n");
      const parsed = parseRetiredFile(badArchived);
      assert.equal(parsed.errors.length, 1);
      const res = runCli(["lint", pitfallsDir]);
      assert.equal(res.status, 1);
      assert.match(res.stdout, /invalid retired ID "BAD-ID"/);
    }
  });
});

describe("pitfalls.mjs — query semantics, --kind, --files, and retired isolation", () => {
  function createQueryFixture() {
    const dir = makeTempDir();
    const pitfallsDir = path.join(dir, "pitfalls");
    writeFile(
      path.join(pitfallsDir, "ci-testing.md"),
      [
        "# CI",
        "",
        makeEntry({ id: "WC-CI-001", severity: "P0", check: "ci: Check (npm run check)" }),
        makeEntry({ id: "WC-CI-002", severity: "P0", check: "grep: env-files" }),
        makeEntry({ id: "WC-CI-003", severity: "P1", check: "test: template:e2e/smoke.spec.ts.tmpl" }),
        makeEntry({ id: "WC-CI-004", severity: "P1", check: "test: unit test for feature" }),
        makeEntry({ id: "WC-CI-005", severity: "P1", check: "review: check diff" }),
        makeEntry({ id: "WC-CI-006", severity: "P2", check: "owner: confirm dashboard" }),
      ].join("\n"),
    );
    writeFile(
      path.join(pitfallsDir, "remote-workflow.md"),
      [
        "# Remote",
        "",
        makeEntry({ id: "WC-REM-001", severity: "P1", check: "review: check agent rules" }),
        makeEntry({ id: "WC-REM-002", severity: "P1", check: "review: check hooks" }),
      ].join("\n"),
    );
    writeFile(
      path.join(pitfallsDir, "frontend.md"),
      [
        "# Frontend",
        "",
        makeEntry({ id: "WC-FE-001", severity: "P1", check: "test: component test" }),
        makeEntry({ id: "WC-FE-002", severity: "P1", check: "test: a11y test" }),
      ].join("\n"),
    );
    writeFile(
      path.join(pitfallsDir, "archived", "ci-testing.md"),
      `# Archived\n\n${makeEntry({ id: "WC-CI-099", severity: "P0", check: "review: archived" })}`,
    );
    writeFile(
      path.join(pitfallsDir, "unsupported", "data-contract.md"),
      `# Unsupported\n\n${makeEntry({ id: "WC-DATA-032", severity: "P0", check: "review: unsupported" })}`,
    );
    return pitfallsDir;
  }

  it("follows exact --kind and machine-exclusion truth table and never loads archived/unsupported", () => {
    const pitfallsDir = createQueryFixture();
    const q = (...extra) => {
      const res = runCli(["query", "--no-default", "--all", "--format", "json", ...extra, pitfallsDir]);
      assert.equal(res.status, 0, res.stderr);
      return JSON.parse(res.stdout);
    };

    // Default: excludes ci, grep, test-template; shows test, review, owner; never archived/unsupported
    const def = q();
    const defIds = def.entries.map((e) => e.id);
    assert.ok(!defIds.includes("WC-CI-001"));
    assert.ok(!defIds.includes("WC-CI-002"));
    assert.ok(!defIds.includes("WC-CI-003"));
    assert.ok(defIds.includes("WC-CI-004"));
    assert.ok(defIds.includes("WC-CI-005"));
    assert.ok(defIds.includes("WC-CI-006"));
    assert.ok(!defIds.includes("WC-CI-099"));
    assert.ok(!defIds.includes("WC-DATA-032"));
    assert.equal(def.machineExcluded, 3);
    assert.ok(def.entries.every((e) => e.machineChecked === false));

    // --include-machine: all 10 active entries, still zero archived/unsupported
    const all = q("--include-machine");
    assert.equal(all.entries.length, 10);
    assert.equal(all.machineExcluded, 0);
    assert.equal(all.entries.filter((e) => e.machineChecked).length, 3);
    assert.ok(!all.entries.some((e) => e.id === "WC-CI-099" || e.id === "WC-DATA-032"));

    // --kind test: shows project-authored test, counts test-template in machineExcluded
    const kTest = q("--kind", "test");
    assert.deepEqual(
      kTest.entries.map((e) => e.id),
      ["WC-CI-004", "WC-FE-001", "WC-FE-002"],
    );
    assert.equal(kTest.machineExcluded, 1);

    // --kind test --include-machine: shows both test and test-template
    const kTestAll = q("--kind", "test", "--include-machine");
    assert.deepEqual(
      kTestAll.entries.map((e) => e.id),
      ["WC-CI-003", "WC-CI-004", "WC-FE-001", "WC-FE-002"],
    );
    assert.equal(kTestAll.machineExcluded, 0);

    // --kind test-template: shows test-template without requiring --include-machine
    const kTpl = q("--kind", "test-template");
    assert.deepEqual(
      kTpl.entries.map((e) => e.id),
      ["WC-CI-003"],
    );
    assert.equal(kTpl.machineExcluded, 0);
    assert.equal(kTpl.entries[0].machineChecked, true);

    // --kind ci,grep: shows ci and grep without requiring --include-machine
    const kCiGrep = q("--kind", "ci,grep");
    assert.deepEqual(
      kCiGrep.entries.map((e) => e.id),
      ["WC-CI-001", "WC-CI-002"],
    );
    assert.equal(kCiGrep.machineExcluded, 0);

    // --kind review,owner
    const kRevOwn = q("--kind", "review,owner");
    assert.deepEqual(
      kRevOwn.entries.map((e) => e.id),
      ["WC-CI-005", "WC-REM-001", "WC-REM-002", "WC-CI-006"],
    );
    assert.equal(kRevOwn.machineExcluded, 0);

    // Invalid --kind exits 2
    assert.equal(runCli(["query", "--no-default", "--kind", "bogus", pitfallsDir]).status, 2);
    assert.equal(runCli(["query", "--no-default", "--kind=", pitfallsDir]).status, 2);
  });

  it("maps .agents/, .cursor/, and .cursorrules in FILE_TOPICS without false positives", () => {
    for (const p of [
      ".agents/skills/web-coding/SKILL.md",
      "sites/demo/.agents/skills/web-coding/SKILL.md",
      ".cursor/rules/app.mdc",
      ".cursorrules",
      "sub/.cursorrules",
    ]) {
      const w = fileWeights([p]);
      assert.ok(w.topics.has("remote-workflow"), `expected ${p} to weight remote-workflow`);
      assert.ok(w.topics.has("docs-process"), `expected ${p} to weight docs-process`);
    }
    for (const p of ["src/agents/runner.ts", "src/components/cursor.tsx"]) {
      const w = fileWeights([p]);
      assert.ok(!w.topics.has("remote-workflow"), `expected ${p} NOT to weight remote-workflow`);
      assert.ok(!w.topics.has("docs-process"), `expected ${p} NOT to weight docs-process`);
    }

    // Verify budget-limited query promotes remote-workflow when --files matches .agents/
    const pitfallsDir = createQueryFixture();
    const res = runCli([
      "query",
      "--no-default",
      "--severity",
      "P1",
      "--files",
      ".agents/skills/web-coding/SKILL.md",
      "--limit",
      "2",
      "--format",
      "json",
      pitfallsDir,
    ]);
    assert.equal(res.status, 0, res.stderr);
    const data = JSON.parse(res.stdout);
    assert.deepEqual(
      data.entries.map((e) => e.id),
      ["WC-REM-001", "WC-REM-002"],
    );
  });
});

describe("pitfalls.mjs — stats subcommand & live repository checks", () => {
  it("computes accurate stats in text and JSON modes on synthetic fixture", () => {
    const dir = makeTempDir();
    const pitfallsDir = path.join(dir, "pitfalls");
    writeFile(
      path.join(pitfallsDir, "ci-testing.md"),
      [
        "# CI",
        "",
        makeEntry({ id: "WC-CI-001", severity: "P0", check: "ci: Check (npm run check)" }),
        makeEntry({ id: "WC-CI-002", severity: "P1", check: "grep: env-files" }),
        makeEntry({ id: "WC-CI-003", severity: "P2", check: "test: unit test" }),
      ].join("\n"),
    );
    writeFile(
      path.join(pitfallsDir, "archived", "ci-testing.md"),
      `# Archived\n\n${makeEntry({ id: "WC-CI-010", check: "legacy" })}`,
    );
    writeFile(
      path.join(pitfallsDir, "unsupported", "data-contract.md"),
      `# Unsupported\n\n${makeEntry({ id: "WC-DATA-032", check: "legacy" })}`,
    );

    const { stats } = computeStats([pitfallsDir]);
    assert.equal(stats.total, 3);
    assert.equal(stats.machineChecked, 2);
    assert.equal(stats.humanChecked, 1);
    assert.equal(stats.archived.count, 1);
    assert.equal(stats.unsupported.count, 1);
    assert.equal(stats.totalReservedIds, 5);

    const cliJson = runCli(["stats", "--json", pitfallsDir]);
    assert.equal(cliJson.status, 0, cliJson.stderr);
    const parsed = JSON.parse(cliJson.stdout);
    assert.equal(parsed.total, 3);
    assert.equal(parsed.totalReservedIds, 5);

    const cliText = runCli(["stats", pitfallsDir]);
    assert.equal(cliText.status, 0, cliText.stderr);
    assert.match(cliText.stdout, /ci-testing\.md/);
    assert.match(cliText.stdout, /Total reserved IDs:\s+5/);

    const missing = runCli(["stats", path.join(dir, "does-not-exist")]);
    assert.equal(missing.status, 2);
  });

  it("passes live repository lint, stats, and query checks", () => {
    assert.equal(DEFAULT_DIR, LIVE_PITFALLS_DIR);

    const lintRes = runCli(["lint", LIVE_PITFALLS_DIR]);
    assert.equal(lintRes.status, 0, lintRes.stdout + lintRes.stderr);

    const statsRes = runCli(["stats", "--json", LIVE_PITFALLS_DIR]);
    assert.equal(statsRes.status, 0, statsRes.stderr);
    const stats = JSON.parse(statsRes.stdout);
    assert.ok(stats.total > 0);
    assert.ok(stats.machineChecked > 0);
    assert.ok(stats.archived.count > 0);
    assert.ok(stats.unsupported.count >= 1);
    assert.equal(stats.machineChecked + stats.humanChecked, stats.total);
    const sevSum = Object.values(stats.bySeverity).reduce((a, b) => a + b, 0);
    const kindSum = Object.values(stats.byKind).reduce((a, b) => a + b, 0);
    assert.equal(sevSum, stats.total);
    assert.equal(kindSum, stats.total);
    assert.equal(stats.totalReservedIds, stats.total + stats.archived.count + stats.unsupported.count);

    const queryRes = runCli(["query", "--phase", "P2", "--limit", "3", "--format", "json"]);
    assert.equal(queryRes.status, 0, queryRes.stderr);
    const q = JSON.parse(queryRes.stdout);
    assert.equal(q.entries.length, 3);
    assert.ok(q.omitted > 0);
    assert.match(q.omittedNote, /^\(\+\d+ omitted; run with --all\)$/);
  });
});
