import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  REPO_ROOT,
  assertRelativeLinksExist,
  formatCmdDiag,
  makeTempDir,
  parseFrontmatter,
  parseJsonStrict,
  runCmd,
  runNode,
  runSkillsRefValidate,
} from "../helpers/e2e-env.mjs";
import { copyRepoToTemp } from "../helpers/fixtures.mjs";

const SYNC_SCRIPT = path.join(REPO_ROOT, "scripts/sync-skill.mjs");

// ============================================================================
// F01 Boundaries (5 tests)
// ============================================================================

test("T2-F01-1 [F01] [M1] nested .agents/teamwork/deep/file.md is ignored by git", () => {
  const res = runCmd("git", ["check-ignore", ".agents/teamwork/deep/sub/file.md"]);
  assert.equal(
    res.status,
    0,
    formatCmdDiag(res, "deeply nested .agents/teamwork/ path must be ignored"),
  );
});

test("T2-F01-2 [F01] [M1] nested sites/x/.agents/skills/web-coding/SKILL.md is NOT ignored by git", () => {
  const res = runCmd("git", ["check-ignore", "sites/x/.agents/skills/web-coding/SKILL.md"]);
  assert.equal(
    res.status,
    1,
    formatCmdDiag(res, "vendored site .agents/skills/ path must NOT be ignored"),
  );
});

test("T2-F01-3 [F01] [M1] .env.local and .env.production are ignored while .env.example is NOT ignored", () => {
  for (const secretEnv of [".env.local", ".env.production", "sites/x/.env.local"]) {
    const res = runCmd("git", ["check-ignore", secretEnv]);
    assert.equal(res.status, 0, formatCmdDiag(res, `${secretEnv} must be ignored`));
  }
  const ex = runCmd("git", ["check-ignore", ".env.example"]);
  assert.equal(ex.status, 1, formatCmdDiag(ex, ".env.example must NOT be ignored"));
});

test("T2-F01-4 [F01] [M1] .git/info/exclude excludes PROJECT.md, TEST_INFRA.md, and TEST_READY.md via git check-ignore", () => {
  for (const name of ["PROJECT.md", "TEST_INFRA.md", "TEST_READY.md"]) {
    const res = runCmd("git", ["check-ignore", "--no-index", name]);
    assert.equal(res.status, 0, formatCmdDiag(res, `${name} must be excluded by .git/info/exclude`));
  }
});

test("T2-F01-5 [F01] [M1] git ls-files contains zero .agents/teamwork/ entries", () => {
  const res = runCmd("git", ["ls-files", ".agents/teamwork"]);
  assert.equal(res.status, 0, formatCmdDiag(res, "git ls-files .agents/teamwork"));
  assert.equal(
    res.stdout.trim(),
    "",
    `git index must track zero .agents/teamwork/ files, found:\n${res.stdout}`,
  );
});

// ============================================================================
// F02 Boundaries (5 tests)
// ============================================================================

test("T2-F02-1 [F02] [M1] unquoted YAML description containing ': ' fails live skills-ref validate (reproducing P0 bug)", (t) => {
  const tmp = makeTempDir(t, "wcs-t2-f02-1-");
  const skillDir = path.join(tmp, "web-coding");
  fs.mkdirSync(skillDir, { recursive: true });
  fs.writeFileSync(
    path.join(skillDir, "SKILL.md"),
    `---
name: web-coding
description: Plans a site. Chinese requests too: 做一个网站, 搭个人主页.
license: MIT
---

# Web Coding
`,
  );

  const res = runSkillsRefValidate(skillDir);
  assert.notEqual(
    res.status,
    0,
    formatCmdDiag(res, "unquoted ': ' in YAML description must fail skills-ref validate"),
  );
});

test("T2-F02-2 [F02] [M1] quoted and folded block-scalar YAML descriptions with ': ' and CJK both pass skills-ref validate", (t) => {
  const tmp = makeTempDir(t, "wcs-t2-f02-2-");

  const quotedDir = path.join(tmp, "quoted", "web-coding");
  fs.mkdirSync(quotedDir, { recursive: true });
  fs.writeFileSync(
    path.join(quotedDir, "SKILL.md"),
    `---
name: web-coding
description: "Plans a site. Chinese requests too: 做一个网站, 搭个人主页."
license: MIT
---

# Web Coding
`,
  );
  const resQ = runSkillsRefValidate(quotedDir);
  assert.equal(resQ.status, 0, formatCmdDiag(resQ, "quoted ': ' + CJK description must pass"));

  const blockDir = path.join(tmp, "block", "web-coding");
  fs.mkdirSync(blockDir, { recursive: true });
  fs.writeFileSync(
    path.join(blockDir, "SKILL.md"),
    `---
name: web-coding
description: >-
  Plans a site. Chinese requests too: 做一个网站, 搭个人主页.
license: MIT
---

# Web Coding
`,
  );
  const resB = runSkillsRefValidate(blockDir);
  assert.equal(resB.status, 0, formatCmdDiag(resB, "block-scalar ': ' + CJK description must pass"));
});

test("T2-F02-3 [F02] [M1] exact description length boundary: 1024 chars passes vs 1025 chars fails skills-ref validate", (t) => {
  const tmp = makeTempDir(t, "wcs-t2-f02-3-");

  const okDir = path.join(tmp, "ok", "web-coding");
  fs.mkdirSync(okDir, { recursive: true });
  const desc1024 = "a".repeat(1024);
  fs.writeFileSync(
    path.join(okDir, "SKILL.md"),
    `---\nname: web-coding\ndescription: "${desc1024}"\n---\n\n# Web Coding\n`,
  );
  const res1024 = runSkillsRefValidate(okDir);
  assert.equal(res1024.status, 0, formatCmdDiag(res1024, "1024-char description must pass"));

  const badDir = path.join(tmp, "bad", "web-coding");
  fs.mkdirSync(badDir, { recursive: true });
  const desc1025 = "a".repeat(1025);
  fs.writeFileSync(
    path.join(badDir, "SKILL.md"),
    `---\nname: web-coding\ndescription: "${desc1025}"\n---\n\n# Web Coding\n`,
  );
  const res1025 = runSkillsRefValidate(badDir);
  assert.notEqual(res1025.status, 0, formatCmdDiag(res1025, "1025-char description must fail"));
});

test("T2-F02-4 [F02] [M1] exact SKILL.md line count boundary: 500 lines passes budget vs 501 lines breaches budget", () => {
  const header = `---\nname: web-coding\ndescription: "Valid description."\n---\n`;
  const headerLines = header.split("\n").length - 1; // 4 lines
  const makeDoc = (totalLines) => {
    const bodyCount = totalLines - headerLines;
    return header + Array.from({ length: bodyCount }, (_, i) => `Line ${i + 1}`).join("\n");
  };

  const doc500 = parseFrontmatter(makeDoc(500));
  assert.equal(doc500.ok, true);
  assert.equal(doc500.lineCount, 500);
  assert.ok(doc500.lineCount <= 500);

  const doc501 = parseFrontmatter(makeDoc(501));
  assert.equal(doc501.ok, true);
  assert.equal(doc501.lineCount, 501);
  assert.ok(doc501.lineCount > 500, "501 lines must breach the <= 500 line budget");

  // Also verify live canonical SKILL.md stays within 500
  const liveLines = fs
    .readFileSync(path.join(REPO_ROOT, "skills/web-coding/SKILL.md"), "utf8")
    .replace(/\r\n/g, "\n")
    .split("\n").length;
  assert.ok(liveLines <= 500, `Live SKILL.md breached 500-line budget (${liveLines})`);
});

test("T2-F02-5 [F02] [M1] mismatched skill name and missing closing --- delimiter both fail skills-ref validate", (t) => {
  const tmp = makeTempDir(t, "wcs-t2-f02-5-");

  const mismatchDir = path.join(tmp, "mismatch", "web-coding");
  fs.mkdirSync(mismatchDir, { recursive: true });
  fs.writeFileSync(
    path.join(mismatchDir, "SKILL.md"),
    `---\nname: wrong-name\ndescription: "Valid description."\n---\n\n# Wrong\n`,
  );
  const resMismatch = runSkillsRefValidate(mismatchDir);
  assert.notEqual(
    resMismatch.status,
    0,
    formatCmdDiag(resMismatch, "name mismatching directory must fail skills-ref validate"),
  );

  const unclosedDir = path.join(tmp, "unclosed", "web-coding");
  fs.mkdirSync(unclosedDir, { recursive: true });
  fs.writeFileSync(
    path.join(unclosedDir, "SKILL.md"),
    `---\nname: web-coding\ndescription: "Missing closing delimiter."\n\n# Body\n`,
  );
  const resUnclosed = runSkillsRefValidate(unclosedDir);
  assert.notEqual(
    resUnclosed.status,
    0,
    formatCmdDiag(resUnclosed, "missing closing --- must fail skills-ref validate"),
  );
});

// ============================================================================
// F03 Boundaries (5 tests)
// ============================================================================

test("T2-F03-1 [F03] [M1] missing or modified plugins/web-coding/agents/reviewer.md causes check --adapters to exit 1", (t) => {
  const tmpRepo = copyRepoToTemp(t, { prefix: "wcs-t2-f03-1-" });
  const initSync = runNode(SYNC_SCRIPT, ["sync", "--adapters", "--repo-root", tmpRepo]);
  assert.equal(initSync.status, 0, formatCmdDiag(initSync, "baseline sync --adapters"));

  const revPath = path.join(tmpRepo, "plugins/web-coding/agents/reviewer.md");
  fs.appendFileSync(revPath, "\n# unauthorized manual edit\n");
  const modRes = runNode(SYNC_SCRIPT, ["check", "--adapters", "--json", "--repo-root", tmpRepo]);
  assert.equal(modRes.status, 1, formatCmdDiag(modRes, "modified reviewer.md must exit 1"));
  const modJson = parseJsonStrict(modRes.stdout, "modified reviewer.md");
  assert.equal(modJson.adapters.reviewerInSync, false);

  fs.unlinkSync(revPath);
  const missRes = runNode(SYNC_SCRIPT, ["check", "--adapters", "--json", "--repo-root", tmpRepo]);
  assert.equal(missRes.status, 1, formatCmdDiag(missRes, "missing reviewer.md must exit 1"));
  const missJson = parseJsonStrict(missRes.stdout, "missing reviewer.md");
  assert.equal(missJson.adapters.reviewerInSync, false);
  assert.equal(missJson.adapters.reviewerStatus, "missing");
});

test("T2-F03-2 [F03] [M1] extra untracked file inside plugins/web-coding/skills/web-coding/ is flagged as extra (exit 1)", (t) => {
  const tmpRepo = copyRepoToTemp(t, { prefix: "wcs-t2-f03-2-" });
  assert.equal(runNode(SYNC_SCRIPT, ["sync", "--adapters", "--repo-root", tmpRepo]).status, 0);

  fs.writeFileSync(
    path.join(tmpRepo, "plugins/web-coding/skills/web-coding/ROGUE.md"),
    "rogue extra file\n",
  );
  const res = runNode(SYNC_SCRIPT, ["check", "--adapters", "--json", "--repo-root", tmpRepo]);
  assert.equal(res.status, 1, formatCmdDiag(res, "extra file in adapter must exit 1"));
  const json = parseJsonStrict(res.stdout, "extra file check");
  assert.equal(json.clean, false);
  assert.ok(json.adapters.extra.includes("ROGUE.md"), `Expected ROGUE.md in extra: ${JSON.stringify(json.adapters.extra)}`);
});

test("T2-F03-3 [F03] [M1] deleting a file from plugins/web-coding/skills/web-coding/ is flagged as missing (exit 1)", (t) => {
  const tmpRepo = copyRepoToTemp(t, { prefix: "wcs-t2-f03-3-" });
  assert.equal(runNode(SYNC_SCRIPT, ["sync", "--adapters", "--repo-root", tmpRepo]).status, 0);

  fs.unlinkSync(path.join(tmpRepo, "plugins/web-coding/skills/web-coding/references/taste.md"));
  const res = runNode(SYNC_SCRIPT, ["check", "--adapters", "--json", "--repo-root", tmpRepo]);
  assert.equal(res.status, 1, formatCmdDiag(res, "missing file in adapter must exit 1"));
  const json = parseJsonStrict(res.stdout, "missing file check");
  assert.equal(json.clean, false);
  assert.ok(
    json.adapters.missing.includes("references/taste.md"),
    `Expected references/taste.md in missing: ${JSON.stringify(json.adapters.missing)}`,
  );
});

test("T2-F03-4 [F03] [M1] corrupting plugins/web-coding/.claude-plugin/plugin.json is caught by JSON validation", (t) => {
  const tmpRepo = copyRepoToTemp(t, { prefix: "wcs-t2-f03-4-" });
  const pluginJsonPath = path.join(tmpRepo, "plugins/web-coding/.claude-plugin/plugin.json");
  fs.writeFileSync(pluginJsonPath, "{ invalid json");
  assert.throws(
    () => JSON.parse(fs.readFileSync(pluginJsonPath, "utf8")),
    SyntaxError,
    "Corrupted plugin.json must fail JSON parsing",
  );
});

test("T2-F03-5 [F03] [M1] sync-skill.mjs against a --repo-root missing skills/web-coding/SKILL.md exits 1 cleanly", (t) => {
  const emptyRepo = makeTempDir(t, "wcs-t2-f03-5-");
  const res = runNode(SYNC_SCRIPT, ["check", "--adapters", "--json", "--repo-root", emptyRepo]);
  assert.equal(res.status, 1, formatCmdDiag(res, "missing canonical SKILL.md must exit 1"));
  const json = parseJsonStrict(res.stdout, "missing canonical error JSON");
  assert.equal(json.ok, false);
  assert.match(String(json.error), /SKILL\.md|canonical/i);
});

// ============================================================================
// F04 Boundaries (5 tests)
// ============================================================================

test("T2-F04-1 [F04] [M1] root AGENTS.md contains zero broken relative markdown links", () => {
  assertRelativeLinksExist(path.join(REPO_ROOT, "AGENTS.md"));
});

test("T2-F04-2 [F04] [M1] root CLAUDE.md stays a concise shim (<= 30 lines) without duplicating AGENTS.md body", () => {
  const claudeText = fs.readFileSync(path.join(REPO_ROOT, "CLAUDE.md"), "utf8");
  const lines = claudeText.replace(/\r\n/g, "\n").split("\n");
  assert.ok(lines.length <= 30, `Root CLAUDE.md must stay <= 30 lines (got ${lines.length})`);
  assert.doesNotMatch(
    claudeText,
    /^## Verification Commands/m,
    "CLAUDE.md should delegate via @AGENTS.md instead of duplicating AGENTS.md sections",
  );
});

test("T2-F04-3 [F04] [M1] root AGENTS.md does not instruct editing plugins/web-coding/skills/web-coding/ directly", () => {
  const text = fs.readFileSync(path.join(REPO_ROOT, "AGENTS.md"), "utf8");
  assert.doesNotMatch(
    text,
    /always\s+edit\s+`?plugins\/web-coding\//i,
    "AGENTS.md must never instruct direct edits to plugins/web-coding/",
  );
  assert.match(text, /Always edit `skills\/web-coding\/`|edit `skills\/web-coding\/`/i);
});

test("T2-F04-4 [F04] [M1] sites/reality-rift/AGENTS.md points to existing .agents/skills/web-coding/ path", () => {
  const rrAgentsPath = path.join(REPO_ROOT, "sites/reality-rift/AGENTS.md");
  const text = fs.readFileSync(rrAgentsPath, "utf8");
  assert.match(text, /\.agents\/skills\/web-coding\/SKILL\.md/);
  assert.ok(
    fs.existsSync(path.join(REPO_ROOT, "sites/reality-rift/.agents/skills/web-coding/SKILL.md")),
    "Referenced vendored SKILL.md in sites/reality-rift must exist",
  );
});

test("T2-F04-5 [F04] [M1] sites/reality-rift/CLAUDE.md delegates via @AGENTS.md cleanly without conflicting canonical path", () => {
  const text = fs.readFileSync(path.join(REPO_ROOT, "sites/reality-rift/CLAUDE.md"), "utf8");
  assert.equal(text.replace(/\r\n/g, "\n").split("\n")[0].trim(), "@AGENTS.md");
  assert.match(text, /\.agents\/skills\/web-coding\//);
});

// ============================================================================
// F05 Boundaries (5 tests)
// ============================================================================

test("T2-F05-1 [F05] [M1] symlink escape in target SKILL.md, manifest, or state.md is rejected by sync --target --force (exit 1)", (t) => {
  const tmp = makeTempDir(t, "wcs-t2-f05-1-");
  const outsideFile = path.join(tmp, "outside-secret.txt");
  fs.writeFileSync(outsideFile, "UNTOUCHED_SECRET\n");

  const proj = path.join(tmp, "proj");
  const skillDir = path.join(proj, ".agents/skills/web-coding");
  fs.mkdirSync(skillDir, { recursive: true });
  fs.symlinkSync(outsideFile, path.join(skillDir, "SKILL.md"));

  const res = runNode(SYNC_SCRIPT, ["sync", "--target", proj, "--force", "--json"]);
  assert.equal(res.status, 1, formatCmdDiag(res, "symlink escape must be rejected with exit 1"));
  assert.equal(
    fs.readFileSync(outsideFile, "utf8"),
    "UNTOUCHED_SECRET\n",
    "Outside symlink target file must remain completely untouched",
  );
});

test("T2-F05-2 [F05] [M1] internal directory symlink aliasing inside target skill tree is rejected by sync --force and check (exit 1)", (t) => {
  const proj = makeTempDir(t, "wcs-t2-f05-2-");
  assert.equal(runNode(SYNC_SCRIPT, ["sync", "--target", proj]).status, 0);

  const skillDir = path.join(proj, ".agents/skills/web-coding");
  fs.symlinkSync("../scripts", path.join(skillDir, "references/evil-alias"));

  const checkRes = runNode(SYNC_SCRIPT, ["check", "--target", proj, "--json"]);
  assert.equal(checkRes.status, 1, formatCmdDiag(checkRes, "check must reject internal symlink"));

  const syncRes = runNode(SYNC_SCRIPT, ["sync", "--target", proj, "--force", "--json"]);
  assert.equal(syncRes.status, 1, formatCmdDiag(syncRes, "sync --force must reject internal symlink"));
});

test("T2-F05-3 [F05] [M1] local modification blocks sync --target without --force (preserving edit) and succeeds with --force", (t) => {
  const proj = makeTempDir(t, "wcs-t2-f05-3-");
  assert.equal(runNode(SYNC_SCRIPT, ["sync", "--target", proj]).status, 0);

  const tastePath = path.join(proj, ".agents/skills/web-coding/references/taste.md");
  fs.appendFileSync(tastePath, "\nLOCAL_TWEAK_MARKER\n");

  const blocked = runNode(SYNC_SCRIPT, ["sync", "--target", proj, "--json"]);
  assert.equal(blocked.status, 1, formatCmdDiag(blocked, "local edit without --force must exit 1"));
  const blockedJson = parseJsonStrict(blocked.stdout, "blocked sync --target");
  assert.equal(blockedJson.ok, false);
  assert.equal(blockedJson.target.blocked, true);
  assert.equal(blockedJson.target.reason, "local-modifications");
  assert.match(fs.readFileSync(tastePath, "utf8"), /LOCAL_TWEAK_MARKER/, "Local edit must be preserved when blocked");

  const forced = runNode(SYNC_SCRIPT, ["sync", "--target", proj, "--force", "--json"]);
  assert.equal(forced.status, 0, formatCmdDiag(forced, "sync --target --force must exit 0"));
  assert.doesNotMatch(fs.readFileSync(tastePath, "utf8"), /LOCAL_TWEAK_MARKER/, "--force must restore canonical content");
});

test("T2-F05-4 [F05] [M1] corrupted .skill-manifest.json fails status (manifestValid: false) and blocks sync without --force", (t) => {
  const proj = makeTempDir(t, "wcs-t2-f05-4-");
  assert.equal(runNode(SYNC_SCRIPT, ["sync", "--target", proj]).status, 0);

  const manifestPath = path.join(proj, ".agents/skills/web-coding/.skill-manifest.json");
  fs.writeFileSync(manifestPath, "{ broken json");

  const statusRes = runNode(SYNC_SCRIPT, ["status", "--target", proj, "--json"]);
  assert.equal(statusRes.status, 1, formatCmdDiag(statusRes, "corrupted manifest status must exit 1"));
  const statusJson = parseJsonStrict(statusRes.stdout, "corrupted manifest status");
  assert.equal(statusJson.manifestPresent, true);
  assert.equal(statusJson.manifestValid, false);
  assert.ok(statusJson.manifestError, "manifestError must be populated");

  const syncBlocked = runNode(SYNC_SCRIPT, ["sync", "--target", proj, "--json"]);
  assert.equal(syncBlocked.status, 1, formatCmdDiag(syncBlocked, "corrupted manifest must block sync without --force"));
  const syncJson = parseJsonStrict(syncBlocked.stdout, "corrupted manifest blocked sync");
  assert.equal(syncJson.target.blocked, true);
  assert.equal(syncJson.target.reason, "invalid-manifest");
});

test("T2-F05-5 [F05] [M1] invalid CLI args exit 2, empty target exits 1, and file-vs-directory collision resolves with --force", (t) => {
  const badInvocations = [
    [],
    ["bogus"],
    ["sync"],
    ["sync", "--target", ""],
    ["check", "--all", "--dry-run"],
  ];
  for (const args of badInvocations) {
    const res = runNode(SYNC_SCRIPT, args);
    assert.equal(res.status, 2, formatCmdDiag(res, `sync-skill.mjs ${args.join(" ")} must exit 2`));
  }

  const emptyProj = makeTempDir(t, "wcs-t2-f05-5-empty-");
  const checkEmpty = runNode(SYNC_SCRIPT, ["check", "--target", emptyProj, "--json"]);
  assert.equal(checkEmpty.status, 1, formatCmdDiag(checkEmpty, "check on empty target must exit 1"));
  const statusEmpty = runNode(SYNC_SCRIPT, ["status", "--target", emptyProj, "--json"]);
  assert.equal(statusEmpty.status, 1, formatCmdDiag(statusEmpty, "status on empty target must exit 1"));

  // File-vs-directory collision resolved cleanly with --force
  const collProj = makeTempDir(t, "wcs-t2-f05-5-coll-");
  const refsDir = path.join(collProj, ".agents/skills/web-coding/references");
  fs.mkdirSync(refsDir, { recursive: true });
  fs.writeFileSync(path.join(refsDir, "pitfalls"), "file blocking directory\n");

  const resolveRes = runNode(SYNC_SCRIPT, ["sync", "--target", collProj, "--force", "--json"]);
  assert.equal(resolveRes.status, 0, formatCmdDiag(resolveRes, "sync --force must resolve file-vs-dir collision"));
  assert.ok(fs.statSync(path.join(refsDir, "pitfalls")).isDirectory());
  assert.equal(runNode(SYNC_SCRIPT, ["check", "--target", collProj]).status, 0);
});
