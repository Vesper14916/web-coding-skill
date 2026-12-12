import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  REPO_ROOT,
  formatCmdDiag,
  makeTempDir,
  parseJsonStrict,
  parsePitfallEntriesInDir,
  runCmd,
  runNode,
  walkFiles,
} from "../helpers/e2e-env.mjs";

const PITFALLS_SCRIPT = path.join(REPO_ROOT, "skills/web-coding/scripts/pitfalls.mjs");
const PITFALLS_DIR = path.join(REPO_ROOT, "skills/web-coding/references/pitfalls");
const TEMPLATES_DIR = path.join(REPO_ROOT, "skills/web-coding/assets/templates");
const WC_CHECK_SCRIPT = path.join(REPO_ROOT, "skills/web-coding/scripts/wc-check.mjs");

// ============================================================================
// F06: pitfalls.mjs strict prefix enforcement & test: semantics (5 tests)
// ============================================================================

test("T1-F06-1 [F06] [M2] pitfalls.mjs lint passes cleanly on canonical pitfalls directory", () => {
  const res = runNode(PITFALLS_SCRIPT, ["lint", PITFALLS_DIR]);
  assert.equal(res.status, 0, formatCmdDiag(res, "pitfalls.mjs lint"));
  assert.match(res.stdout + res.stderr, /ok:/i);
});

test("T1-F06-2 [F06] [M2] pitfalls.mjs stats and stats --json exit 0 with per-file, severity, check-kind, and machine counts", () => {
  const humanRes = runNode(PITFALLS_SCRIPT, ["stats", PITFALLS_DIR]);
  assert.equal(humanRes.status, 0, formatCmdDiag(humanRes, "pitfalls.mjs stats"));
  assert.ok(humanRes.stdout.trim().length > 0, "stats output must be non-empty");

  const jsonRes = runNode(PITFALLS_SCRIPT, ["stats", "--json", PITFALLS_DIR]);
  assert.equal(jsonRes.status, 0, formatCmdDiag(jsonRes, "pitfalls.mjs stats --json"));
  const data = parseJsonStrict(jsonRes.stdout, "pitfalls.mjs stats --json");
  assert.ok(typeof data === "object" && data !== null);
  const serialized = JSON.stringify(data).toLowerCase();
  assert.match(serialized, /p0/, "stats --json must include severity breakdown (P0..P3)");
  assert.match(serialized, /ci|grep|review/, "stats --json must include check-kind breakdown");
  assert.match(serialized, /machine/, "stats --json must include machine-checked count");
  assert.match(serialized, /file/, "stats --json must include per-file counts");
});

test("T1-F06-3 [F06] [M2] pitfalls.mjs query --phase P2 --limit 3 --format json enforces limit, omittedNote, and machineExcluded > 0", () => {
  const res = runNode(PITFALLS_SCRIPT, [
    "query",
    "--phase",
    "P2",
    "--limit",
    "3",
    "--format",
    "json",
  ]);
  assert.equal(res.status, 0, formatCmdDiag(res, "pitfalls.mjs query --phase P2 --limit 3"));
  const data = parseJsonStrict(res.stdout, "pitfalls.mjs query --phase P2 --limit 3");
  assert.equal(data.entries.length, 3, "Expected exactly 3 entries with --limit 3");
  assert.ok(data.omitted > 0, `Expected omitted > 0, got ${data.omitted}`);
  assert.match(String(data.omittedNote), /omitted;\s*run with --all/);
  assert.ok(
    data.machineExcluded > 0,
    `Expected machineExcluded > 0 when ci:/grep:/test: template: entries are offloaded, got ${data.machineExcluded}`,
  );
});

test("T1-F06-4 [F06] [M2] test: template:<path> is machine-excluded by default while test: <spec> stays visible and filterable via --kind", (t) => {
  const tmpDir = makeTempDir(t, "wcs-t1-f06-4-");
  const fixturePath = path.join(tmpDir, "pitfalls.local.md");
  fs.writeFileSync(
    fixturePath,
    `# Custom Test Semantics

### WCL-001 · Template-enforced smoke check
- applies: any · phase: P1b, P4 · stack: any · severity: P1
- symptom: Smoke check fails silently.
- cause: Template missing.
- rule: Keep smoke spec intact.
- check: test: template:e2e/smoke.spec.ts.tmpl
- source: project e2e fixture

### WCL-002 · Project-authored unit check
- applies: any · phase: P2 · stack: any · severity: P1
- symptom: Invalid input accepted by route handler.
- cause: Missing validation test.
- rule: Write a unit test rejecting invalid payloads.
- check: test: unit test rejects malformed payload with 400
- source: project e2e fixture
`,
  );

  const defRes = runNode(PITFALLS_SCRIPT, [
    "query",
    "--no-default",
    "--format",
    "json",
    fixturePath,
  ]);
  assert.equal(defRes.status, 0, formatCmdDiag(defRes, "default query on test: semantics fixture"));
  const defJson = parseJsonStrict(defRes.stdout, "default query");
  const defIds = defJson.entries.map((e) => e.id);
  assert.ok(defIds.includes("WCL-002"), "test: <spec> must remain visible in default query");
  assert.ok(
    !defIds.includes("WCL-001"),
    "test: template:<path> must be machine-excluded by default",
  );
  assert.ok(defJson.machineExcluded >= 1, "machineExcluded must count test: template:<path>");

  const kindRes = runNode(PITFALLS_SCRIPT, [
    "query",
    "--no-default",
    "--kind",
    "test",
    "--format",
    "json",
    fixturePath,
  ]);
  assert.equal(kindRes.status, 0, formatCmdDiag(kindRes, "query --kind test"));
  const kindJson = parseJsonStrict(kindRes.stdout, "query --kind test");
  assert.ok(
    kindJson.entries.some((e) => e.id === "WCL-002"),
    "--kind test must return test: <spec> entry",
  );
});

test("T1-F06-5 [F06] [M2] pitfalls.mjs query --files routes .agents/ and .cursor/ paths cleanly", () => {
  const res = runNode(PITFALLS_SCRIPT, [
    "query",
    "--files",
    ".agents/skills/web-coding/SKILL.md,.cursor/rules/project.mdc",
    "--format",
    "json",
  ]);
  assert.equal(res.status, 0, formatCmdDiag(res, "pitfalls.mjs query --files .agents/,.cursor/"));
  const data = parseJsonStrict(res.stdout, "query --files .agents/,.cursor/");
  assert.ok(Array.isArray(data.entries) && data.entries.length > 0);
  // Confirm FILE_TOPICS actually recognizes .agents/ and .cursor/ by checking script behavior
  const scriptSrc = fs.readFileSync(PITFALLS_SCRIPT, "utf8");
  assert.match(scriptSrc, /\.agents\b/, "pitfalls.mjs FILE_TOPICS must route .agents/ paths");
  assert.match(scriptSrc, /\.cursor\b/, "pitfalls.mjs FILE_TOPICS must route .cursor/ paths");
});

// ============================================================================
// F07: 100% pitfall check: prefix normalization (5 tests)
// ============================================================================

test("T1-F07-1 [F07] [M2] 100% of active core pitfalls use explicit ^(ci|test|grep|review|owner): prefixes", () => {
  const entries = parsePitfallEntriesInDir(PITFALLS_DIR, { includeSubdirs: false });
  assert.ok(entries.length > 50, `Expected substantial active pitfall catalog, got ${entries.length}`);
  const prefixRe = /^(ci|test|grep|review|owner):\s+\S/;
  const bad = entries.filter((e) => !prefixRe.test(e.fields.check || ""));
  assert.equal(
    bad.length,
    0,
    `Found ${bad.length} active pitfalls without explicit check: prefix (first 10):\n` +
      bad
        .slice(0, 10)
        .map((e) => `  ${e.file}:${e.line} ${e.id}: check="${e.fields.check || "<missing>"}"`)
        .join("\n"),
  );
});

test("T1-F07-2 [F07] [M2] zero legacy free-text rg/unit/e2e unprefixed check: lines remain in active pitfalls", () => {
  const entries = parsePitfallEntriesInDir(PITFALLS_DIR, { includeSubdirs: false });
  const legacy = entries.filter((e) =>
    /^(?:rg|unit|e2e|manual|playwright|lighthouse)\b/i.test((e.fields.check || "").trim()),
  );
  assert.equal(
    legacy.length,
    0,
    `Found ${legacy.length} legacy unprefixed check: lines:\n` +
      legacy
        .slice(0, 10)
        .map((e) => `  ${e.file}:${e.line} ${e.id}: ${e.fields.check}`)
        .join("\n"),
  );
});

test("T1-F07-3 [F07] [M2] every grep: prefix in active pitfalls references valid wc-check.mjs check IDs", () => {
  const listRes = runNode(WC_CHECK_SCRIPT, ["--list", "--json"]);
  assert.equal(listRes.status, 0, formatCmdDiag(listRes, "wc-check --list --json"));
  const validIds = new Set(parseJsonStrict(listRes.stdout, "wc-check --list --json").map((c) => c.id));

  const entries = parsePitfallEntriesInDir(PITFALLS_DIR, { includeSubdirs: false });
  const grepEntries = entries.filter((e) => /^grep:\s+/i.test(e.fields.check || ""));
  assert.ok(grepEntries.length > 0, "Expected at least one active pitfall with check: grep:");

  const invalid = [];
  for (const e of grepEntries) {
    const body = e.fields.check.replace(/^grep:\s*/i, "");
    // Extract comma/space separated IDs before any trailing prose/parenthetical note
    const head = body.split(/[—(;]/)[0];
    const ids = head
      .split(/[\s,]+/)
      .map((s) => s.replace(/^`|`$/g, "").trim())
      .filter((s) => /^[a-z0-9-]+$/.test(s));
    assert.ok(ids.length > 0, `${e.id} has check: grep: with no parseable IDs: ${e.fields.check}`);
    for (const id of ids) {
      if (!validIds.has(id)) {
        invalid.push(`${e.file}:${e.line} ${e.id} references unknown wc-check ID "${id}"`);
      }
    }
  }
  assert.deepEqual(invalid, [], `Invalid grep: check IDs:\n  - ${invalid.join("\n  - ")}`);
});

test("T1-F07-4 [F07] [M2] every ci: prefix in active pitfalls matches a step name in assets/templates/*.yml.tmpl", () => {
  const tmplFiles = walkFiles(TEMPLATES_DIR, (_, name) => name.endsWith(".yml.tmpl"));
  assert.ok(tmplFiles.length > 0, "Expected workflow templates under assets/templates/");

  const stepNames = new Set();
  for (const f of tmplFiles) {
    const text = fs.readFileSync(f, "utf8");
    for (const m of text.matchAll(/^\s*-\s*name:\s*["']?([^"'\n]+?)["']?\s*$/gm)) {
      stepNames.add(m[1].trim().toLowerCase());
    }
  }
  assert.ok(stepNames.size > 0, "Expected named steps in workflow templates");

  const entries = parsePitfallEntriesInDir(PITFALLS_DIR, { includeSubdirs: false });
  const ciEntries = entries.filter((e) => /^ci:\s+/i.test(e.fields.check || ""));
  assert.ok(ciEntries.length > 0, "Expected active pitfalls with check: ci:");

  const unmatched = [];
  for (const e of ciEntries) {
    const rawStep = e.fields.check.replace(/^ci:\s*/i, "").trim();
    const candidate = rawStep.split(/\s*[—(]/)[0].trim().toLowerCase();
    // Accept exact step name match OR substring match against any template step name
    const found = [...stepNames].some(
      (sn) => sn === candidate || sn.includes(candidate) || candidate.includes(sn),
    );
    if (!found) {
      unmatched.push(`${e.file}:${e.line} ${e.id}: ci: "${rawStep}"`);
    }
  }
  assert.deepEqual(
    unmatched,
    [],
    `Unmatched ci: step names (available template steps: ${[...stepNames].join(", ")}):\n  - ${unmatched.join("\n  - ")}`,
  );
});

test("T1-F07-5 [F07] [M2] every test: template:<relpath> in active pitfalls resolves to an existing file in assets/templates/", () => {
  const entries = parsePitfallEntriesInDir(PITFALLS_DIR, { includeSubdirs: false });
  const tmplEntries = entries.filter((e) => /^test:\s*template:/i.test(e.fields.check || ""));
  assert.ok(
    tmplEntries.length > 0,
    "Expected at least one active pitfall using check: test: template:<relpath>",
  );

  const missing = [];
  for (const e of tmplEntries) {
    const m = /^test:\s*template:([^\s,;)]+)/i.exec(e.fields.check.trim());
    assert.ok(m, `Malformed test: template: check in ${e.id}: ${e.fields.check}`);
    const relPath = m[1].replace(/^`|`$/g, "");
    const resolved = path.join(TEMPLATES_DIR, relPath);
    if (!fs.existsSync(resolved)) {
      missing.push(`${e.file}:${e.line} ${e.id}: missing assets/templates/${relPath}`);
    }
  }
  assert.deepEqual(missing, [], `Missing template references:\n  - ${missing.join("\n  - ")}`);
});

// ============================================================================
// F08: Pitfall library lossless curation & archival (5 tests)
// ============================================================================

test("T1-F08-1 [F08] [M2] references/pitfalls/archived/ exists with archived .md files preserving WC-*/WCM-* IDs", () => {
  const archivedDir = path.join(PITFALLS_DIR, "archived");
  assert.ok(
    fs.existsSync(archivedDir) && fs.statSync(archivedDir).isDirectory(),
    "Expected skills/web-coding/references/pitfalls/archived/ directory",
  );
  const archivedEntries = parsePitfallEntriesInDir(archivedDir, { includeSubdirs: true });
  assert.ok(
    archivedEntries.length >= 12,
    `Expected >= 12 archived pitfall entries with preserved IDs, got ${archivedEntries.length}`,
  );
});

test("T1-F08-2 [F08] [M2] archived/ includes retired duplicate WCM-JIG entries", () => {
  const archivedDir = path.join(PITFALLS_DIR, "archived");
  assert.ok(fs.existsSync(archivedDir), "archived/ directory must exist");
  const archivedEntries = parsePitfallEntriesInDir(archivedDir, { includeSubdirs: true });
  const jigArchived = archivedEntries.filter((e) => e.id.startsWith("WCM-JIG-"));
  assert.ok(
    jigArchived.length >= 10,
    `Expected retired WCM-JIG-* duplicate entries in archived/ (>= 10), found ${jigArchived.length}`,
  );
});

test("T1-F08-3 [F08] [M2] pitfalls.mjs query --all --include-machine --format json excludes archived/ and unsupported/ entries", () => {
  const res = runNode(PITFALLS_SCRIPT, [
    "query",
    "--all",
    "--include-machine",
    "--format",
    "json",
  ]);
  assert.equal(res.status, 0, formatCmdDiag(res, "pitfalls.mjs query --all --include-machine"));
  const data = parseJsonStrict(res.stdout, "query --all --include-machine");
  const leaked = data.entries.filter(
    (e) =>
      String(e.file).includes("/archived/") ||
      String(e.file).includes("\\archived\\") ||
      String(e.file).includes("/unsupported/") ||
      String(e.file).includes("\\unsupported\\"),
  );
  assert.deepEqual(
    leaked.map((e) => `${e.id} (${e.file})`),
    [],
    "query must never load entries from archived/ or unsupported/",
  );
});

test("T1-F08-4 [F08] [M2] global pitfall IDs across active + archived/ + unsupported/ are 100% unique", () => {
  const archivedDir = path.join(PITFALLS_DIR, "archived");
  assert.ok(fs.existsSync(archivedDir), "archived/ directory must exist for global ID uniqueness check");
  const allEntries = parsePitfallEntriesInDir(PITFALLS_DIR, { includeSubdirs: true });
  const seen = new Map();
  const dupes = [];
  for (const e of allEntries) {
    if (seen.has(e.id)) {
      dupes.push(`${e.id}: ${seen.get(e.id)} AND ${e.file}:${e.line}`);
    } else {
      seen.set(e.id, `${e.file}:${e.line}`);
    }
  }
  assert.deepEqual(dupes, [], `Duplicate global pitfall IDs:\n  - ${dupes.join("\n  - ")}`);
});

test("T1-F08-5 [F08] [M2] pitfalls/README.md has valid CONTRIBUTING.md link, accurate count, removes obsolete M4b note, and WC-REM-004 is agent-neutral", () => {
  const readmePath = path.join(PITFALLS_DIR, "README.md");
  const readme = fs.readFileSync(readmePath, "utf8");

  assert.doesNotMatch(
    readme,
    /No prefix counts as `review:` until the M4b rewrite/i,
    "pitfalls/README.md must remove obsolete M4b unprefixed note",
  );

  // Check CONTRIBUTING.md relative link resolves
  const contribMatch = /\[[^\]]*CONTRIBUTING[^\]]*\]\(([^)]+)\)/i.exec(readme);
  assert.ok(contribMatch, "pitfalls/README.md must link to CONTRIBUTING.md");
  const resolvedContrib = path.resolve(PITFALLS_DIR, contribMatch[1].split("#")[0]);
  assert.ok(
    fs.existsSync(resolvedContrib),
    `CONTRIBUTING link in pitfalls/README.md is broken: ${contribMatch[1]} -> ${resolvedContrib}`,
  );

  // Check active count accuracy
  const activeCount = parsePitfallEntriesInDir(PITFALLS_DIR, { includeSubdirs: false }).length;
  assert.ok(
    readme.includes(String(activeCount)),
    `pitfalls/README.md should document the current active entry count (${activeCount})`,
  );

  // Check WC-REM-004 uses agent-neutral wording
  const remoteText = fs.readFileSync(path.join(PITFALLS_DIR, "remote-workflow.md"), "utf8");
  const rem004Match = /###\s+WC-REM-004[\s\S]*?(?=\n###\s+|\n##\s+|$)/.exec(remoteText);
  assert.ok(rem004Match, "WC-REM-004 must exist in remote-workflow.md");
  assert.doesNotMatch(
    rem004Match[0],
    /Claude Code only/i,
    "WC-REM-004 must use agent-neutral wording rather than Claude Code only",
  );
});

// ============================================================================
// F09: wc-check.mjs enhancements & unit tests (5 tests)
// ============================================================================

test("T1-F09-1 [F09] [M2] wc-check.mjs --list --json includes all 4 new checks", () => {
  const res = runNode(WC_CHECK_SCRIPT, ["--list", "--json"]);
  assert.equal(res.status, 0, formatCmdDiag(res, "wc-check --list --json"));
  const list = parseJsonStrict(res.stdout, "wc-check --list --json");
  const ids = new Set(list.map((c) => c.id));
  for (const expectedId of [
    "env-example-values",
    "no-audit-ignore",
    "no-legacy-peer-deps",
    "no-playwright-networkidle",
  ]) {
    assert.ok(
      ids.has(expectedId),
      `Expected wc-check --list --json to include "${expectedId}" (found: ${[...ids].join(", ")})`,
    );
  }
});

test("T1-F09-2 [F09] [M2] clean fixture passes all 4 new wc-check.mjs rules", (t) => {
  const tmp = makeTempDir(t, "wcs-t1-f09-2-");
  fs.writeFileSync(path.join(tmp, ".env.example"), "# names only\nAPI_KEY=\nNEXT_PUBLIC_URL=\n");
  fs.writeFileSync(
    path.join(tmp, "package.json"),
    JSON.stringify({ name: "clean", scripts: { audit: "npm audit --audit-level=high" } }, null, 2),
  );
  fs.mkdirSync(path.join(tmp, "e2e"), { recursive: true });
  fs.writeFileSync(
    path.join(tmp, "e2e/smoke.spec.ts"),
    'import { test } from "@playwright/test";\ntest("ok", async ({ page }) => { await page.waitForLoadState("domcontentloaded"); });\n',
  );

  const res = runNode(WC_CHECK_SCRIPT, [
    "--root",
    tmp,
    "--only",
    "env-example-values,no-audit-ignore,no-legacy-peer-deps,no-playwright-networkidle",
    "--json",
  ]);
  assert.equal(res.status, 0, formatCmdDiag(res, "wc-check clean 4 new rules"));
  const data = parseJsonStrict(res.stdout, "wc-check clean 4 new rules");
  assert.equal(data.ok, true);
  assert.equal(data.checks.length, 4);
  for (const c of data.checks) {
    assert.notEqual(c.status, "fail", `Check ${c.id} should not fail on clean fixture`);
  }
});

test("T1-F09-3 [F09] [M2] wc-check.mjs accepts --workflows-dir <dir> on subdirectory site and passes clean parent workflows", (t) => {
  const tmp = makeTempDir(t, "wcs-t1-f09-3-");
  const wfDir = path.join(tmp, ".github/workflows");
  const siteDir = path.join(tmp, "sites/demo");
  fs.mkdirSync(wfDir, { recursive: true });
  fs.mkdirSync(siteDir, { recursive: true });

  fs.writeFileSync(
    path.join(wfDir, "ci.yml"),
    `name: CI
on: [push]
permissions: {}
defaults:
  run:
    shell: bash
jobs:
  check:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    permissions:
      contents: read
    steps:
      - run: npm ci
`,
  );

  const res = runNode(WC_CHECK_SCRIPT, [
    "--root",
    siteDir,
    "--workflows-dir",
    wfDir,
    "--only",
    "workflow-permissions,workflow-timeouts,ci-npm-ci",
    "--json",
  ]);
  assert.equal(res.status, 0, formatCmdDiag(res, "wc-check --workflows-dir"));
  const data = parseJsonStrict(res.stdout, "wc-check --workflows-dir");
  assert.equal(data.ok, true);
  assert.ok(
    data.checks.some((c) => c.id === "workflow-permissions" && c.status === "pass"),
    "workflow-permissions must actively PASS (not skip) when --workflows-dir is supplied",
  );
});

test("T1-F09-4 [F09] [M2] guard-hook check passes with .githooks/pre-push alone (zero .claude/ directory)", (t) => {
  const tmp = makeTempDir(t, "wcs-t1-f09-4-");
  fs.mkdirSync(path.join(tmp, ".githooks"), { recursive: true });
  const hook = path.join(tmp, ".githooks/pre-push");
  fs.writeFileSync(hook, "#!/usr/bin/env bash\nexit 0\n");
  fs.chmodSync(hook, 0o755);

  const res = runNode(WC_CHECK_SCRIPT, ["--root", tmp, "--only", "guard-hook", "--json"]);
  assert.equal(res.status, 0, formatCmdDiag(res, "wc-check --only guard-hook with .githooks/pre-push"));
  const data = parseJsonStrict(res.stdout, "wc-check guard-hook");
  assert.equal(data.ok, true);
  assert.equal(data.checks[0].status, "pass", "guard-hook must pass when .githooks/pre-push exists");
});

test("T1-F09-5 [F09] [M2] tests/pitfalls.test.mjs and tests/wc-check.test.mjs exist and pass under node --test", () => {
  const pitfallsTest = path.join(REPO_ROOT, "tests/pitfalls.test.mjs");
  const wcCheckTest = path.join(REPO_ROOT, "tests/wc-check.test.mjs");
  assert.ok(fs.existsSync(pitfallsTest), "Expected tests/pitfalls.test.mjs to exist");
  assert.ok(fs.existsSync(wcCheckTest), "Expected tests/wc-check.test.mjs to exist");

  const res = runCmd(process.execPath, ["--test", pitfallsTest, wcCheckTest]);
  assert.equal(
    res.status,
    0,
    formatCmdDiag(res, "node --test tests/pitfalls.test.mjs tests/wc-check.test.mjs"),
  );
});
