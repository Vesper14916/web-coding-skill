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
  runNode,
} from "../helpers/e2e-env.mjs";

const PITFALLS_SCRIPT = path.join(REPO_ROOT, "skills/web-coding/scripts/pitfalls.mjs");
const PITFALLS_DIR = path.join(REPO_ROOT, "skills/web-coding/references/pitfalls");
const WC_CHECK_SCRIPT = path.join(REPO_ROOT, "skills/web-coding/scripts/wc-check.mjs");

function makeValidPitfall({ id = "WCL-001", check = "review: reviewer verifies rule" } = {}) {
  return `# Fixture Pitfalls

### ${id} · Fixture rule
- applies: any · phase: P2 · stack: any · severity: P1
- symptom: Bad behavior observed.
- cause: Missing guard.
- rule: Enforce the guard consistently.
- check: ${check}
- source: project e2e boundary test
`;
}

// ============================================================================
// F06 Boundaries (5 tests)
// ============================================================================

test("T2-F06-1 [F06] [M2] unprefixed check: entry fails pitfalls.mjs lint with exit 1", (t) => {
  const tmp = makeTempDir(t, "wcs-t2-f06-1-");
  const file = path.join(tmp, "pitfalls.local.md");
  fs.writeFileSync(
    file,
    makeValidPitfall({ id: "WCL-001", check: "reviewer checks this manually without prefix" }),
  );
  const res = runNode(PITFALLS_SCRIPT, ["lint", file]);
  assert.equal(res.status, 1, formatCmdDiag(res, "unprefixed check: must fail pitfalls.mjs lint"));
  assert.match(res.stdout + res.stderr, /prefix|check:/i);
});

test("T2-F06-2 [F06] [M2] duplicate ID across active + archived/ and active + unsupported/ fails lint with exit 1", (t) => {
  const tmp1 = makeTempDir(t, "wcs-t2-f06-2a-");
  const pit1 = path.join(tmp1, "pitfalls");
  fs.mkdirSync(path.join(pit1, "archived"), { recursive: true });
  fs.writeFileSync(path.join(pit1, "frontend.md"), makeValidPitfall({ id: "WC-FE-901" }));
  fs.writeFileSync(path.join(pit1, "archived/old.md"), makeValidPitfall({ id: "WC-FE-901" }));
  const res1 = runNode(PITFALLS_SCRIPT, ["lint", pit1]);
  assert.equal(res1.status, 1, formatCmdDiag(res1, "duplicate active + archived/ ID must fail lint"));
  assert.match(res1.stdout + res1.stderr, /duplicate|WC-FE-901/i);

  const tmp2 = makeTempDir(t, "wcs-t2-f06-2b-");
  const pit2 = path.join(tmp2, "pitfalls");
  fs.mkdirSync(path.join(pit2, "unsupported"), { recursive: true });
  fs.writeFileSync(path.join(pit2, "frontend.md"), makeValidPitfall({ id: "WC-FE-902" }));
  fs.writeFileSync(path.join(pit2, "unsupported/old.md"), makeValidPitfall({ id: "WC-FE-902" }));
  const res2 = runNode(PITFALLS_SCRIPT, ["lint", pit2]);
  assert.equal(res2.status, 1, formatCmdDiag(res2, "duplicate active + unsupported/ ID must fail lint"));
  assert.match(res2.stdout + res2.stderr, /duplicate|WC-FE-902/i);
});

test("T2-F06-3 [F06] [M2] unknown grep: check ID fails pitfalls.mjs lint with exit 1", (t) => {
  const tmp = makeTempDir(t, "wcs-t2-f06-3-");
  const file = path.join(tmp, "pitfalls.local.md");
  fs.writeFileSync(
    file,
    makeValidPitfall({ id: "WCL-001", check: "grep: nonexistent-wc-check-id" }),
  );
  const res = runNode(PITFALLS_SCRIPT, ["lint", file]);
  assert.equal(res.status, 1, formatCmdDiag(res, "unknown grep: check ID must fail lint"));
  assert.match(res.stdout + res.stderr, /nonexistent-wc-check-id|unknown/i);
});

test("T2-F06-4 [F06] [M2] missing test: template:<path> fails pitfalls.mjs lint with exit 1", (t) => {
  const tmp = makeTempDir(t, "wcs-t2-f06-4-");
  const file = path.join(tmp, "pitfalls.local.md");
  fs.writeFileSync(
    file,
    makeValidPitfall({ id: "WCL-001", check: "test: template:nonexistent/missing.spec.ts.tmpl" }),
  );
  const res = runNode(PITFALLS_SCRIPT, ["lint", file]);
  assert.equal(res.status, 1, formatCmdDiag(res, "missing test: template:<path> must fail lint"));
  assert.match(res.stdout + res.stderr, /template|missing|not found/i);
});

test("T2-F06-5 [F06] [M2] unknown ci: step name fails lint (exit 1) and CLI usage errors exit 2", (t) => {
  const tmp = makeTempDir(t, "wcs-t2-f06-5-");
  const file = path.join(tmp, "pitfalls.local.md");
  fs.writeFileSync(
    file,
    makeValidPitfall({ id: "WCL-001", check: "ci: Completely Nonexistent Workflow Step Name" }),
  );
  const ciRes = runNode(PITFALLS_SCRIPT, ["lint", file]);
  assert.equal(ciRes.status, 1, formatCmdDiag(ciRes, "unknown ci: step name must fail lint"));
  assert.match(ciRes.stdout + ciRes.stderr, /step|ci:|unknown/i);

  const badCmd = runNode(PITFALLS_SCRIPT, ["unknown-subcommand"]);
  assert.equal(badCmd.status, 2, formatCmdDiag(badCmd, "unknown subcommand must exit 2"));

  const badLimit = runNode(PITFALLS_SCRIPT, ["query", "--limit", "-1"]);
  assert.equal(badLimit.status, 2, formatCmdDiag(badLimit, "--limit -1 must exit 2"));
});

// ============================================================================
// F07 Boundaries (5 tests)
// ============================================================================

test("T2-F07-1 [F07] [M2] bare rg command in check: fails pitfalls.mjs lint (exit 1)", (t) => {
  const tmp = makeTempDir(t, "wcs-t2-f07-1-");
  const file = path.join(tmp, "pitfalls.local.md");
  fs.writeFileSync(
    file,
    makeValidPitfall({ id: "WCL-001", check: "rg 'dangerouslySetInnerHTML' src/" }),
  );
  const res = runNode(PITFALLS_SCRIPT, ["lint", file]);
  assert.equal(res.status, 1, formatCmdDiag(res, "bare 'rg ...' check must fail lint"));
  assert.match(res.stdout + res.stderr, /prefix|check:/i);
});

test("T2-F07-2 [F07] [M2] bare unit or e2e free-text check: fails pitfalls.mjs lint (exit 1)", (t) => {
  const tmp = makeTempDir(t, "wcs-t2-f07-2-");
  const file = path.join(tmp, "pitfalls.local.md");
  fs.writeFileSync(
    file,
    makeValidPitfall({ id: "WCL-001", check: "unit test rejects malformed payloads" }),
  );
  const res1 = runNode(PITFALLS_SCRIPT, ["lint", file]);
  assert.equal(res1.status, 1, formatCmdDiag(res1, "bare 'unit ...' check must fail lint"));

  fs.writeFileSync(
    file,
    makeValidPitfall({ id: "WCL-002", check: "e2e playwright navigates to home page" }),
  );
  const res2 = runNode(PITFALLS_SCRIPT, ["lint", file]);
  assert.equal(res2.status, 1, formatCmdDiag(res2, "bare 'e2e ...' check must fail lint"));
});

test("T2-F07-3 [F07] [M2] empty prefix body (check: review:) fails pitfalls.mjs lint (exit 1)", (t) => {
  const tmp = makeTempDir(t, "wcs-t2-f07-3-");
  const file = path.join(tmp, "pitfalls.local.md");
  fs.writeFileSync(file, makeValidPitfall({ id: "WCL-001", check: "review:" }));
  const res = runNode(PITFALLS_SCRIPT, ["lint", file]);
  assert.equal(res.status, 1, formatCmdDiag(res, "empty prefix body 'review:' must fail lint"));
});

test("T2-F07-4 [F07] [M2] unknown check: prefix (check: manual: ...) fails pitfalls.mjs lint (exit 1)", (t) => {
  const tmp = makeTempDir(t, "wcs-t2-f07-4-");
  const file = path.join(tmp, "pitfalls.local.md");
  fs.writeFileSync(
    file,
    makeValidPitfall({ id: "WCL-001", check: "manual: inspect deployment logs" }),
  );
  const res = runNode(PITFALLS_SCRIPT, ["lint", file]);
  assert.equal(res.status, 1, formatCmdDiag(res, "unknown prefix 'manual:' must fail lint"));
});

test("T2-F07-5 [F07] [M2] multi-ID grep: containing one valid and one invalid ID fails pitfalls.mjs lint (exit 1)", (t) => {
  const tmp = makeTempDir(t, "wcs-t2-f07-5-");
  const file = path.join(tmp, "pitfalls.local.md");
  fs.writeFileSync(
    file,
    makeValidPitfall({ id: "WCL-001", check: "grep: nvmrc, bogus-nonexistent-id" }),
  );
  const res = runNode(PITFALLS_SCRIPT, ["lint", file]);
  assert.equal(res.status, 1, formatCmdDiag(res, "mixed valid/invalid grep: IDs must fail lint"));
  assert.match(res.stdout + res.stderr, /bogus-nonexistent-id/i);
});

// ============================================================================
// F08 Boundaries (5 tests)
// ============================================================================

test("T2-F08-1 [F08] [M2] reusing an archived WCM-JIG-* ID in an active temp pitfalls file fails lint (exit 1)", (t) => {
  const archivedDir = path.join(PITFALLS_DIR, "archived");
  assert.ok(fs.existsSync(archivedDir), "Expected archived/ directory to exist");
  const archivedEntries = parsePitfallEntriesInDir(archivedDir, { includeSubdirs: true });
  const jig = archivedEntries.find((e) => e.id.startsWith("WCM-JIG-"));
  assert.ok(jig, "Expected at least one archived WCM-JIG-* entry");

  const tmp = makeTempDir(t, "wcs-t2-f08-1-");
  const pitDir = path.join(tmp, "pitfalls");
  fs.mkdirSync(pitDir, { recursive: true });
  fs.cpSync(archivedDir, path.join(pitDir, "archived"), { recursive: true });
  fs.writeFileSync(path.join(pitDir, "json-in-git.md"), makeValidPitfall({ id: jig.id }));

  const res = runNode(PITFALLS_SCRIPT, ["lint", pitDir]);
  assert.equal(
    res.status,
    1,
    formatCmdDiag(res, `reusing archived ID ${jig.id} must fail pitfalls.mjs lint`),
  );
  assert.match(res.stdout + res.stderr, new RegExp(jig.id));
});

test("T2-F08-2 [F08] [M2] query --all --include-machine returns zero entries whose file is in archived/ or unsupported/", () => {
  const archivedDir = path.join(PITFALLS_DIR, "archived");
  assert.ok(fs.existsSync(archivedDir), "Expected archived/ directory to exist");

  const res = runNode(PITFALLS_SCRIPT, [
    "query",
    "--all",
    "--include-machine",
    "--format",
    "json",
  ]);
  assert.equal(res.status, 0, formatCmdDiag(res, "query --all --include-machine"));
  const data = parseJsonStrict(res.stdout, "query --all --include-machine");
  const bad = data.entries.filter((e) => /(?:^|[/\\])(archived|unsupported)[/\\]/.test(e.file));
  assert.deepEqual(bad, [], "No archived/ or unsupported/ entries may appear in query output");
});

test("T2-F08-3 [F08] [M2] archived markdown files preserve valid non-empty pitfall IDs", () => {
  const archivedDir = path.join(PITFALLS_DIR, "archived");
  assert.ok(fs.existsSync(archivedDir), "Expected archived/ directory to exist");
  const entries = parsePitfallEntriesInDir(archivedDir, { includeSubdirs: true });
  assert.ok(entries.length > 0, "Expected archived pitfall entries");
  for (const e of entries) {
    assert.match(e.id, /^(?:WC|WCM)-[A-Z0-9-]+$/, `Invalid archived ID: ${e.id}`);
    assert.ok(e.title.length > 0, `Archived entry ${e.id} must retain a title`);
  }
});

test("T2-F08-4 [F08] [M2] pitfalls.mjs query with non-matching --category returns 0 entries cleanly (exit 0)", () => {
  const res = runNode(PITFALLS_SCRIPT, [
    "query",
    "--category",
    "nonexistent-category-xyz",
    "--no-default",
    "--format",
    "json",
  ]);
  assert.equal(res.status, 0, formatCmdDiag(res, "query with no files/empty matches"));
  const data = parseJsonStrict(res.stdout, "empty query result");
  assert.equal(data.entries.length, 0);
});

test("T2-F08-5 [F08] [M2] missing required field (e.g., rule:) in a pitfall entry fails pitfalls.mjs lint (exit 1)", (t) => {
  const tmp = makeTempDir(t, "wcs-t2-f08-5-");
  const file = path.join(tmp, "pitfalls.local.md");
  fs.writeFileSync(
    file,
    `# Incomplete Pitfall

### WCL-001 · Missing rule field
- applies: any · phase: P2 · stack: any · severity: P1
- symptom: Something breaks.
- cause: Root cause.
- check: review: check something
- source: project e2e test
`,
  );
  const res = runNode(PITFALLS_SCRIPT, ["lint", file]);
  assert.equal(res.status, 1, formatCmdDiag(res, "missing required rule: field must fail lint"));
  assert.match(res.stdout + res.stderr, /rule/i);
});

// ============================================================================
// F09 Boundaries (5 tests)
// ============================================================================

test("T2-F09-1 [F09] [M2] env-example-values fails on non-empty secret value and passes on blank KEY=", (t) => {
  const bad = makeTempDir(t, "wcs-t2-f09-1-bad-");
  fs.writeFileSync(path.join(bad, ".env.example"), "API_KEY=secret123\n");
  const badRes = runNode(WC_CHECK_SCRIPT, [
    "--root",
    bad,
    "--only",
    "env-example-values",
    "--json",
  ]);
  assert.equal(badRes.status, 1, formatCmdDiag(badRes, "env-example-values must fail on API_KEY=secret123"));

  const good = makeTempDir(t, "wcs-t2-f09-1-good-");
  fs.writeFileSync(path.join(good, ".env.example"), "# comment\nAPI_KEY=\n");
  const goodRes = runNode(WC_CHECK_SCRIPT, [
    "--root",
    good,
    "--only",
    "env-example-values",
    "--json",
  ]);
  assert.equal(goodRes.status, 0, formatCmdDiag(goodRes, "env-example-values must pass on blank API_KEY="));
});

test("T2-F09-2 [F09] [M2] no-audit-ignore fails on 'npm audit || true' and passes on clean 'npm audit'", (t) => {
  const bad = makeTempDir(t, "wcs-t2-f09-2-bad-");
  fs.mkdirSync(path.join(bad, ".github/workflows"), { recursive: true });
  fs.writeFileSync(
    path.join(bad, ".github/workflows/ci.yml"),
    "name: CI\non: [push]\njobs:\n  audit:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm audit --audit-level=high || true\n",
  );
  const badRes = runNode(WC_CHECK_SCRIPT, ["--root", bad, "--only", "no-audit-ignore", "--json"]);
  assert.equal(badRes.status, 1, formatCmdDiag(badRes, "no-audit-ignore must fail on npm audit || true"));

  const good = makeTempDir(t, "wcs-t2-f09-2-good-");
  fs.mkdirSync(path.join(good, ".github/workflows"), { recursive: true });
  fs.writeFileSync(
    path.join(good, ".github/workflows/ci.yml"),
    "name: CI\non: [push]\njobs:\n  audit:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm audit --audit-level=high\n",
  );
  const goodRes = runNode(WC_CHECK_SCRIPT, ["--root", good, "--only", "no-audit-ignore", "--json"]);
  assert.equal(goodRes.status, 0, formatCmdDiag(goodRes, "no-audit-ignore must pass on clean npm audit"));
});

test("T2-F09-3 [F09] [M2] no-legacy-peer-deps fails on .npmrc legacy-peer-deps=true and --legacy-peer-deps, passes cleanly without", (t) => {
  const bad = makeTempDir(t, "wcs-t2-f09-3-bad-");
  fs.writeFileSync(path.join(bad, ".npmrc"), "legacy-peer-deps=true\n");
  const badRes = runNode(WC_CHECK_SCRIPT, [
    "--root",
    bad,
    "--only",
    "no-legacy-peer-deps",
    "--json",
  ]);
  assert.equal(badRes.status, 1, formatCmdDiag(badRes, "no-legacy-peer-deps must fail on .npmrc legacy-peer-deps=true"));

  const good = makeTempDir(t, "wcs-t2-f09-3-good-");
  fs.writeFileSync(path.join(good, "package.json"), JSON.stringify({ name: "clean", scripts: { ci: "npm ci" } }));
  const goodRes = runNode(WC_CHECK_SCRIPT, [
    "--root",
    good,
    "--only",
    "no-legacy-peer-deps",
    "--json",
  ]);
  assert.equal(goodRes.status, 0, formatCmdDiag(goodRes, "no-legacy-peer-deps must pass on clean project"));
});

test("T2-F09-4 [F09] [M2] no-playwright-networkidle fails on networkidle and passes on domcontentloaded", (t) => {
  const bad = makeTempDir(t, "wcs-t2-f09-4-bad-");
  fs.mkdirSync(path.join(bad, "e2e"), { recursive: true });
  fs.writeFileSync(
    path.join(bad, "e2e/home.spec.ts"),
    `import { test } from "@playwright/test";\ntest("bad", async ({ page }) => { await page.waitForLoadState("networkidle"); });\n`,
  );
  const badRes = runNode(WC_CHECK_SCRIPT, [
    "--root",
    bad,
    "--only",
    "no-playwright-networkidle",
    "--json",
  ]);
  assert.equal(badRes.status, 1, formatCmdDiag(badRes, "no-playwright-networkidle must fail on networkidle"));

  const good = makeTempDir(t, "wcs-t2-f09-4-good-");
  fs.mkdirSync(path.join(good, "e2e"), { recursive: true });
  fs.writeFileSync(
    path.join(good, "e2e/home.spec.ts"),
    `import { test } from "@playwright/test";\ntest("good", async ({ page }) => { await page.waitForLoadState("domcontentloaded"); });\n`,
  );
  const goodRes = runNode(WC_CHECK_SCRIPT, [
    "--root",
    good,
    "--only",
    "no-playwright-networkidle",
    "--json",
  ]);
  assert.equal(goodRes.status, 0, formatCmdDiag(goodRes, "no-playwright-networkidle must pass on domcontentloaded"));
});

test("T2-F09-5 [F09] [M2] guard-hook fails without hooks, reasonless waiver rejected vs reasoned waiver accepted, bad flags exit 2", (t) => {
  const noHook = makeTempDir(t, "wcs-t2-f09-5-nohook-");
  const noHookRes = runNode(WC_CHECK_SCRIPT, ["--root", noHook, "--only", "guard-hook", "--json"]);
  assert.equal(
    noHookRes.status,
    1,
    formatCmdDiag(noHookRes, "guard-hook must fail when neither .githooks/pre-push nor .claude/hooks/guard-push.sh exists"),
  );

  // Reasonless vs reasoned wc-check-ignore waiver
  const waiverDir = makeTempDir(t, "wcs-t2-f09-5-waiver-");
  fs.mkdirSync(path.join(waiverDir, "e2e"), { recursive: true });
  fs.writeFileSync(
    path.join(waiverDir, "e2e/waiver.spec.ts"),
    `// wc-check-ignore no-playwright-networkidle\nawait page.waitForLoadState("networkidle");\n`,
  );
  const badWaiver = runNode(WC_CHECK_SCRIPT, [
    "--root",
    waiverDir,
    "--only",
    "no-playwright-networkidle",
    "--json",
  ]);
  assert.equal(badWaiver.status, 1, formatCmdDiag(badWaiver, "reasonless waiver must be rejected (exit 1)"));

  fs.writeFileSync(
    path.join(waiverDir, "e2e/waiver.spec.ts"),
    `// wc-check-ignore no-playwright-networkidle: legacy third-party widget requires full settle\nawait page.waitForLoadState("networkidle");\n`,
  );
  const goodWaiver = runNode(WC_CHECK_SCRIPT, [
    "--root",
    waiverDir,
    "--only",
    "no-playwright-networkidle",
    "--json",
  ]);
  assert.equal(goodWaiver.status, 0, formatCmdDiag(goodWaiver, "reasoned waiver must be accepted (exit 0)"));

  // Bad flags exit 2
  const badWf = runNode(WC_CHECK_SCRIPT, ["--root", noHook, "--workflows-dir", "/nonexistent/wf-dir"]);
  assert.equal(badWf.status, 2, formatCmdDiag(badWf, "nonexistent --workflows-dir must exit 2"));

  const badOnly = runNode(WC_CHECK_SCRIPT, ["--root", noHook, "--only", "bogus-check-id"]);
  assert.equal(badOnly.status, 2, formatCmdDiag(badOnly, "unknown --only ID must exit 2"));
});
