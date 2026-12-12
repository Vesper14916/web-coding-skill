import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  REALITY_RIFT_BASE_COMMIT,
  REALITY_RIFT_FROZEN_PATHS,
  REPO_ROOT,
  assertRelativeLinksExist,
  cleanGitEnv,
  formatCmdDiag,
  makeTempDir,
  parseFrontmatter,
  parseJsonStrict,
  parsePitfallEntriesInDir,
  runCmd,
  runNode,
  runSkillsRefValidate,
  walkFiles,
} from "../helpers/e2e-env.mjs";
import { copyRepoToTemp, initTempGitRepo, mountPrePushHook } from "../helpers/fixtures.mjs";
import { runMainGuardScript } from "../helpers/main-guard-harness.mjs";

const SYNC_SCRIPT = path.join(REPO_ROOT, "scripts/sync-skill.mjs");
const PITFALLS_SCRIPT = path.join(REPO_ROOT, "skills/web-coding/scripts/pitfalls.mjs");
const PITFALLS_DIR = path.join(REPO_ROOT, "skills/web-coding/references/pitfalls");
const TEMPLATES_DIR = path.join(REPO_ROOT, "skills/web-coding/assets/templates");
const WC_CHECK_SCRIPT = path.join(REPO_ROOT, "skills/web-coding/scripts/wc-check.mjs");
const CHECK_STATE_SCRIPT = path.join(REPO_ROOT, "skills/web-coding/scripts/check-state.mjs");
const TEST_GUARD_SCRIPT = path.join(REPO_ROOT, "skills/web-coding/scripts/test-guard-push.mjs");
const VERIFY_REPO_SCRIPT = path.join(REPO_ROOT, "scripts/verify-repo.mjs");

// ============================================================================
// Tier 3: Cross-Feature Pairwise Interactions (16 tests)
// ============================================================================

test("T3-01 [F02][F05] [M1] sync-skill.mjs x pitfalls.mjs x skills-ref roundtrip in isolated temp repo", (t) => {
  const tmpRepo = copyRepoToTemp(t, { prefix: "wcs-t3-01-" });
  // Normalize baseline first so temp repo starts clean regardless of concurrent M2/M3 edits
  assert.equal(
    runNode(SYNC_SCRIPT, ["sync", "--all", "--force", "--repo-root", tmpRepo]).status,
    0,
  );

  // Edit canonical skill file
  fs.appendFileSync(
    path.join(tmpRepo, "skills/web-coding/references/categories/showcase.md"),
    "\n<!-- T3-01 canonical edit -->\n",
  );

  const driftRes = runNode(SYNC_SCRIPT, ["check", "--all", "--json", "--repo-root", tmpRepo]);
  assert.equal(driftRes.status, 1, formatCmdDiag(driftRes, "check --all must detect canonical drift"));

  const syncRes = runNode(SYNC_SCRIPT, ["sync", "--all", "--repo-root", tmpRepo]);
  assert.equal(syncRes.status, 0, formatCmdDiag(syncRes, "sync --all must reconcile drift"));

  const cleanRes = runNode(SYNC_SCRIPT, ["check", "--all", "--json", "--repo-root", tmpRepo]);
  assert.equal(cleanRes.status, 0, formatCmdDiag(cleanRes, "check --all must exit 0 after sync"));

  const validPitfallDir = makeTempDir(t, "wcs-t3-01-pit-");
  const validPitfallFile = path.join(validPitfallDir, "pitfalls.local.md");
  fs.writeFileSync(
    validPitfallFile,
    `# Valid Pitfall Fixture

### WCL-001 · Synced script lint verification
- applies: any · phase: P2 · stack: any · severity: P1
- symptom: Synced copy script fails to execute.
- cause: Broken mirror copy.
- rule: Keep canonical and synced scripts identical.
- check: review: verify synced pitfalls.mjs runs cleanly
- source: project e2e sync interaction
`,
  );

  const copies = [
    path.join(tmpRepo, "skills/web-coding"),
    path.join(tmpRepo, "plugins/web-coding/skills/web-coding"),
    path.join(tmpRepo, "sites/reality-rift/.agents/skills/web-coding"),
  ];
  for (const dir of copies) {
    const val = runSkillsRefValidate(dir);
    assert.equal(val.status, 0, formatCmdDiag(val, `skills-ref validate ${dir}`));
    const lint = runNode(path.join(dir, "scripts/pitfalls.mjs"), [
      "lint",
      validPitfallFile,
    ]);
    assert.equal(lint.status, 0, formatCmdDiag(lint, `synced pitfalls.mjs lint via ${dir}`));
  }
});

test("T3-02 [F05][F13] [M1] check-state.mjs x sync-skill.mjs plugin-version upgrade lifecycle", (t) => {
  const tmpProj = makeTempDir(t, "wcs-t3-02-");
  fs.mkdirSync(path.join(tmpProj, ".web-coding"), { recursive: true });
  const statePath = path.join(tmpProj, ".web-coding/state.md");
  const seedState = fs
    .readFileSync(path.join(TEMPLATES_DIR, "state.md"), "utf8")
    .replace('plugin-version: "{{plugin-version}}"', 'plugin-version: "0.2.0"')
    .replace('updated: "YYYY-MM-DD"', 'updated: "2026-12-11"');
  fs.writeFileSync(statePath, seedState);

  // Sync once, then revert state.md plugin-version to simulate older project state before upgrade
  assert.equal(runNode(SYNC_SCRIPT, ["sync", "--target", tmpProj]).status, 0);
  fs.writeFileSync(statePath, seedState);

  const preStatus = runNode(SYNC_SCRIPT, ["status", "--target", tmpProj, "--json"]);
  const preJson = parseJsonStrict(preStatus.stdout, "pre-upgrade status");
  assert.equal(preJson.stateVersion, "0.2.0");
  assert.notEqual(preJson.stateVersion, preJson.canonicalVersion);

  const syncRes = runNode(SYNC_SCRIPT, ["sync", "--target", tmpProj, "--json"]);
  assert.equal(syncRes.status, 0, formatCmdDiag(syncRes, "sync --target upgrade"));
  const syncJson = parseJsonStrict(syncRes.stdout, "sync --target upgrade");
  assert.equal(syncJson.target.stateMd.updated, true);

  const stateRes = runNode(CHECK_STATE_SCRIPT, [tmpProj]);
  assert.equal(stateRes.status, 0, formatCmdDiag(stateRes, "check-state.mjs after upgrade"));
  const stateJson = parseJsonStrict(stateRes.stdout, "check-state.mjs after upgrade");
  assert.equal(stateJson.ok, true);
  assert.equal(stateJson.pluginVersion, syncJson.skillVersion);
  assert.deepEqual(stateJson.problems, []);

  const postStatus = runNode(SYNC_SCRIPT, ["status", "--target", tmpProj, "--json"]);
  assert.equal(postStatus.status, 0, formatCmdDiag(postStatus, "post-upgrade status"));
  const postJson = parseJsonStrict(postStatus.stdout, "post-upgrade status");
  assert.equal(postJson.clean, true);
  assert.equal(postJson.stateVersion, postJson.canonicalVersion);
});

test("T3-03 [F01][F03] [M1] .gitignore x canonical skills/web-coding/ x sync-skill.mjs in isolated temp git repo", (t) => {
  const tmpRepo = copyRepoToTemp(t, {
    prefix: "wcs-t3-03-",
    gitInit: true,
    initialBranch: "feat/test-ignore",
    initialCommit: true,
  });
  const env = cleanGitEnv();

  // Create coordination files under .agents/teamwork/ AND sync a new site copy under sites/demo/.agents/skills/
  fs.mkdirSync(path.join(tmpRepo, ".agents/teamwork/run1"), { recursive: true });
  fs.writeFileSync(path.join(tmpRepo, ".agents/teamwork/run1/handoff.md"), "# temp\n");

  const demoSite = path.join(tmpRepo, "sites/demo");
  fs.mkdirSync(demoSite, { recursive: true });
  const syncRes = runNode(SYNC_SCRIPT, [
    "sync",
    "--target",
    demoSite,
    "--repo-root",
    tmpRepo,
  ]);
  assert.equal(syncRes.status, 0, formatCmdDiag(syncRes, "sync --target sites/demo"));

  const statusRes = runCmd("git", ["status", "--porcelain", "-uall"], { cwd: tmpRepo, env });
  assert.equal(statusRes.status, 0, formatCmdDiag(statusRes, "git status in temp repo"));
  assert.doesNotMatch(
    statusRes.stdout,
    /\.agents\/teamwork\//,
    ".agents/teamwork/ must remain completely hidden from git status",
  );
  assert.match(
    statusRes.stdout,
    /sites\/demo\/\.agents\/skills\/web-coding\/SKILL\.md/,
    "Vendored .agents/skills/web-coding/ must remain visible/trackable to git",
  );
});

test("T3-04 [F03][F04] [M1] AGENTS.md documented verification scripts all execute cleanly (exit 0)", (t) => {
  const validPitfallDir = makeTempDir(t, "wcs-t3-04-pit-");
  const validPitfallFile = path.join(validPitfallDir, "pitfalls.local.md");
  fs.writeFileSync(
    validPitfallFile,
    `# Valid Pitfall Fixture

### WCL-001 · Documented script smoke check
- applies: any · phase: P1b · stack: any · severity: P2
- symptom: Script referenced in AGENTS.md fails to run.
- cause: Broken CLI entrypoint.
- rule: Keep AGENTS.md verification commands working.
- check: review: verify CLI exits 0
- source: project e2e AGENTS.md interaction
`,
  );

  const cmds = [
    [PITFALLS_SCRIPT, ["lint", validPitfallFile], "pitfalls.mjs lint"],
    [CHECK_STATE_SCRIPT, ["sites/reality-rift"], "check-state.mjs sites/reality-rift"],
    [TEST_GUARD_SCRIPT, [], "test-guard-push.mjs"],
    [WC_CHECK_SCRIPT, ["--list"], "wc-check.mjs --list"],
  ];
  for (const [script, args, label] of cmds) {
    const res = runNode(script, args);
    assert.equal(res.status, 0, formatCmdDiag(res, label));
  }
});

test("T3-05 [F06][F09] [M2] wc-check.mjs CHECK_IDS x pitfalls.mjs grep: entries have 100% referential integrity", () => {
  const listRes = runNode(WC_CHECK_SCRIPT, ["--list", "--json"]);
  assert.equal(listRes.status, 0, formatCmdDiag(listRes, "wc-check --list --json"));
  const validIds = new Set(parseJsonStrict(listRes.stdout, "wc-check --list --json").map((c) => c.id));

  const entries = parsePitfallEntriesInDir(PITFALLS_DIR, { includeSubdirs: false });
  const grepEntries = entries.filter((e) => /^grep:\s+/i.test(e.fields.check || ""));
  assert.ok(grepEntries.length >= 20, `Expected >= 20 active grep: pitfalls after M2 normalization, got ${grepEntries.length}`);

  const broken = [];
  for (const e of grepEntries) {
    const head = e.fields.check.replace(/^grep:\s*/i, "").split(/[—(;]/)[0];
    const ids = head
      .split(/[\s,]+/)
      .map((s) => s.replace(/^`|`$/g, "").trim())
      .filter((s) => /^[a-z0-9-]+$/.test(s));
    for (const id of ids) {
      if (!validIds.has(id)) broken.push(`${e.id} -> ${id}`);
    }
  }
  assert.deepEqual(broken, [], `Broken grep: -> wc-check ID references: ${broken.join(", ")}`);
});

test("T3-06 [F06][F07] [M2] pitfalls.mjs ci: and test: template: entries resolve 100% against assets/templates/", () => {
  const tmplWorkflows = walkFiles(TEMPLATES_DIR, (_, name) => name.endsWith(".yml.tmpl"));
  const stepNames = new Set();
  for (const f of tmplWorkflows) {
    for (const m of fs.readFileSync(f, "utf8").matchAll(/^\s*-\s*name:\s*["']?([^"'\n]+?)["']?\s*$/gm)) {
      stepNames.add(m[1].trim().toLowerCase());
    }
  }

  const entries = parsePitfallEntriesInDir(PITFALLS_DIR, { includeSubdirs: false });
  const ciEntries = entries.filter((e) => /^ci:\s+/i.test(e.fields.check || ""));
  const tmplEntries = entries.filter((e) => /^test:\s*template:/i.test(e.fields.check || ""));
  assert.ok(ciEntries.length > 0, "Expected ci: entries in active pitfalls");
  assert.ok(tmplEntries.length > 0, "Expected test: template: entries in active pitfalls");

  for (const e of ciEntries) {
    const step = e.fields.check.replace(/^ci:\s*/i, "").split(/\s*[—(]/)[0].trim().toLowerCase();
    assert.ok(
      [...stepNames].some((s) => s === step || s.includes(step) || step.includes(s)),
      `${e.id} references unknown CI step "${step}"`,
    );
  }
  for (const e of tmplEntries) {
    const m = /^test:\s*template:([^\s,;)]+)/i.exec(e.fields.check.trim());
    assert.ok(m, `Invalid template syntax in ${e.id}`);
    const rel = m[1].replace(/^`|`$/g, "");
    assert.ok(
      fs.existsSync(path.join(TEMPLATES_DIR, rel)),
      `${e.id} references missing template assets/templates/${rel}`,
    );
  }
});

test("T3-07 [F06][F08] [M2] pitfalls.mjs lint x archived/ x stats --json x pitfalls/README.md count consistency", () => {
  assert.ok(fs.existsSync(path.join(PITFALLS_DIR, "archived")), "archived/ must exist");
  const lintRes = runNode(PITFALLS_SCRIPT, ["lint", PITFALLS_DIR]);
  assert.equal(lintRes.status, 0, formatCmdDiag(lintRes, "pitfalls.mjs lint"));

  const statsRes = runNode(PITFALLS_SCRIPT, ["stats", "--json", PITFALLS_DIR]);
  assert.equal(statsRes.status, 0, formatCmdDiag(statsRes, "pitfalls.mjs stats --json"));
  const stats = parseJsonStrict(statsRes.stdout, "pitfalls.mjs stats --json");

  const queryRes = runNode(PITFALLS_SCRIPT, [
    "query",
    "--all",
    "--include-machine",
    "--format",
    "json",
  ]);
  assert.equal(queryRes.status, 0, formatCmdDiag(queryRes, "pitfalls.mjs query --all --include-machine"));
  const queryJson = parseJsonStrict(queryRes.stdout, "query --all --include-machine");

  const activeCount = parsePitfallEntriesInDir(PITFALLS_DIR, { includeSubdirs: false }).length;
  assert.equal(
    queryJson.entries.length,
    activeCount,
    "query --all --include-machine must return exact active count (excluding archived/ and unsupported/)",
  );
  const statsStr = JSON.stringify(stats);
  assert.ok(
    statsStr.includes(String(activeCount)),
    `stats --json should report active count ${activeCount}`,
  );
  const readme = fs.readFileSync(path.join(PITFALLS_DIR, "README.md"), "utf8");
  assert.ok(
    readme.includes(String(activeCount)),
    `pitfalls/README.md should report active count ${activeCount}`,
  );
});

test("T3-08 [F06][F09] [M2] pitfalls.mjs query --files (.agents/, .cursor/) x local .web-coding/pitfalls.local.md merge", (t) => {
  const tmp = makeTempDir(t, "wcs-t3-08-");
  const wcDir = path.join(tmp, ".web-coding");
  fs.mkdirSync(wcDir, { recursive: true });
  fs.writeFileSync(
    path.join(wcDir, "pitfalls.local.md"),
    `# Project-Local Pitfalls

### WCL-001 · Keep agent skill instructions synced
- applies: any · phase: P2, P4 · stack: any · severity: P0
- symptom: Agent rules diverge across .agents/ and .cursor/.
- cause: Manual edits without running sync.
- rule: Always edit canonical skill and re-sync copies.
- check: review: verify sync-skill check passes before PR merge
- source: project local test
`,
  );

  const lintRes = runNode(PITFALLS_SCRIPT, ["lint", wcDir]);
  assert.equal(lintRes.status, 0, formatCmdDiag(lintRes, "lint local pitfalls"));

  const qRes = runNode(PITFALLS_SCRIPT, [
    "query",
    "--phase",
    "P2",
    "--files",
    ".agents/skills/web-coding/SKILL.md,.cursor/rules/app.mdc",
    "--all",
    "--format",
    "json",
    wcDir,
  ]);
  assert.equal(qRes.status, 0, formatCmdDiag(qRes, "query --files .agents/,.cursor/ with local pitfalls"));
  const data = parseJsonStrict(qRes.stdout, "query with local pitfalls");
  assert.ok(
    data.entries.some((e) => e.id === "WCL-001"),
    "Local WCL-001 entry must be merged alongside core pitfalls",
  );
  assert.ok(
    data.entries.some((e) => e.id.startsWith("WC-")),
    "Core WC-* pitfalls must also be included",
  );
});

test("T3-09 [F09][F10] [M3] wc-check.mjs workflow checks x hardened repo workflows AND assembled templated project", (t) => {
  // 1. Live repo workflows pass wc-check
  const repoRes = runNode(WC_CHECK_SCRIPT, [
    "--root",
    REPO_ROOT,
    "--only",
    "no-pull-request-target,workflow-run-injection,workflow-permissions,workflow-timeouts,ci-npm-ci,no-audit-ignore,no-legacy-peer-deps",
    "--json",
  ]);
  assert.equal(repoRes.status, 0, formatCmdDiag(repoRes, "wc-check on repo workflows"));

  // 2. Assembled project from canonical workflow templates passes wc-check
  const tmp = makeTempDir(t, "wcs-t3-09-");
  const wfDir = path.join(tmp, ".github/workflows");
  fs.mkdirSync(wfDir, { recursive: true });
  fs.copyFileSync(path.join(TEMPLATES_DIR, "ci.yml.tmpl"), path.join(wfDir, "ci.yml"));
  fs.copyFileSync(path.join(TEMPLATES_DIR, "main-guard.yml.tmpl"), path.join(wfDir, "main-guard.yml"));
  fs.copyFileSync(path.join(TEMPLATES_DIR, "e2e/e2e-ci.yml.tmpl"), path.join(wfDir, "e2e.yml"));
  fs.writeFileSync(path.join(tmp, ".nvmrc"), "22\n");
  fs.writeFileSync(path.join(tmp, ".env.example"), "NEXT_PUBLIC_SITE_URL=\n");

  const tmplRes = runNode(WC_CHECK_SCRIPT, [
    "--root",
    tmp,
    "--only",
    "no-pull-request-target,workflow-run-injection,workflow-permissions,workflow-timeouts,ci-npm-ci,env-example-values,nvmrc",
    "--json",
  ]);
  assert.equal(tmplRes.status, 0, formatCmdDiag(tmplRes, "wc-check on templated project"));
});

test("T3-10 [F09][F11] [M3] githooks/pre-push.tmpl x wc-check.mjs guard-hook passes config check AND blocks main push", (t) => {
  const { dir, hookPath, gitEnv } = mountPrePushHook(t, { initGit: true, branch: "main" });

  const wcRes = runNode(WC_CHECK_SCRIPT, ["--root", dir, "--only", "guard-hook", "--json"]);
  assert.equal(wcRes.status, 0, formatCmdDiag(wcRes, "wc-check guard-hook with .githooks/pre-push"));

  const blockRes = runCmd(hookPath, ["origin", "https://example.invalid/repo.git"], {
    cwd: dir,
    env: gitEnv,
    input:
      "refs/heads/main aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa refs/heads/main 0000000000000000000000000000000000000000\n",
  });
  assert.notEqual(blockRes.status, 0, formatCmdDiag(blockRes, "pre-push must block main push"));
});

test("T3-11 [F11][F12] [M3] 3-layer push protection (wc-check + local .githooks/pre-push + server main-guard.yml)", async (t) => {
  const tmp = makeTempDir(t, "wcs-t3-11-");
  const bareDir = path.join(tmp, "remote.git");
  const workDir = path.join(tmp, "work");
  fs.mkdirSync(bareDir, { recursive: true });
  const env = cleanGitEnv();

  let r = runCmd("git", ["init", "--bare", "-b", "main", bareDir], { cwd: tmp, env });
  if (r.status !== 0) {
    r = runCmd("git", ["init", "--bare", bareDir], { cwd: tmp, env });
    assert.equal(r.status, 0, formatCmdDiag(r, "git init --bare"));
    runCmd("git", ["symbolic-ref", "HEAD", "refs/heads/main"], { cwd: bareDir, env });
  }

  initTempGitRepo(workDir, "main");
  assert.equal(runCmd("git", ["remote", "add", "origin", bareDir], { cwd: workDir, env }).status, 0);
  fs.writeFileSync(path.join(workDir, "README.md"), "# seed\n");
  runCmd("git", ["add", "README.md"], { cwd: workDir, env });
  runCmd("git", ["commit", "-m", "initial"], { cwd: workDir, env });
  assert.equal(runCmd("git", ["push", "-u", "origin", "main"], { cwd: workDir, env }).status, 0);

  // Install Layer 1 hook + Layer 2 workflow
  mountPrePushHook(t, { dir: workDir, initGit: false });
  assert.equal(
    runCmd("git", ["config", "core.hooksPath", ".githooks"], { cwd: workDir, env }).status,
    0,
  );
  fs.mkdirSync(path.join(workDir, ".github/workflows"), { recursive: true });
  const mgPath = path.join(workDir, ".github/workflows/main-guard.yml");
  fs.copyFileSync(path.join(TEMPLATES_DIR, "main-guard.yml.tmpl"), mgPath);

  // Layer 0: wc-check guard-hook passes
  const wcRes = runNode(WC_CHECK_SCRIPT, ["--root", workDir, "--only", "guard-hook", "--json"]);
  assert.equal(wcRes.status, 0, formatCmdDiag(wcRes, "Layer 0 wc-check guard-hook"));

  // Layer 1: direct git push origin main is blocked locally
  fs.writeFileSync(path.join(workDir, "direct.txt"), "bypass attempt\n");
  runCmd("git", ["add", "direct.txt"], { cwd: workDir, env });
  runCmd("git", ["commit", "-m", "direct commit"], { cwd: workDir, env });
  const localPush = runCmd("git", ["push", "origin", "main"], { cwd: workDir, env });
  assert.notEqual(localPush.status, 0, formatCmdDiag(localPush, "Layer 1 pre-push must block main"));

  // Layer 2: even if bypassed with --no-verify, server main-guard catches unmerged commit and passes merged PR
  const directGuard = await runMainGuardScript(mgPath, { prs: [] });
  assert.equal(directGuard.failed, true, "Layer 2 main-guard must reject direct push without merged PR");

  const prGuard = await runMainGuardScript(mgPath, {
    prs: [{ number: 101, merged_at: "2026-12-11T12:00:00Z", base: { ref: "main" } }],
  });
  assert.equal(prGuard.failed, false, "Layer 2 main-guard must accept PR #101 merged to main");
});

test("T3-12 [F10][F12] [M3] .github/workflows/main-guard.yml x CI hygiene rules and wrong-base rejection", async () => {
  const wfPath = path.join(REPO_ROOT, ".github/workflows/main-guard.yml");
  assert.ok(fs.existsSync(wfPath), "Expected .github/workflows/main-guard.yml");
  const text = fs.readFileSync(wfPath, "utf8");
  assert.match(text, /uses:\s*actions\/github-script@[0-9a-f]{40}/);
  assert.match(text, /^permissions:\s*\{\s*\}/m);
  assert.match(text, /timeout-minutes:\s*\d+/);

  const ok = await runMainGuardScript(wfPath, {
    prs: [{ number: 12, merged_at: "2026-12-11T00:00:00Z", base: { ref: "main" } }],
  });
  assert.equal(ok.failed, false);

  const badBase = await runMainGuardScript(wfPath, {
    prs: [{ number: 13, merged_at: "2026-12-11T00:00:00Z", base: { ref: "staging" } }],
  });
  assert.equal(badBase.failed, true, "Wrong-base PR must be rejected by live main-guard.yml");
});

test("T3-13 [F02][F13] [M3] verify-skill.md.tmpl x skills-ref validate x check-state.mjs in agent-neutral downstream project", (t) => {
  const proj = makeTempDir(t, "wcs-t3-13-");
  const verifyDir = path.join(proj, ".agents/skills/verify");
  fs.mkdirSync(verifyDir, { recursive: true });
  fs.copyFileSync(path.join(TEMPLATES_DIR, "verify-skill.md.tmpl"), path.join(verifyDir, "SKILL.md"));

  const val = runSkillsRefValidate(verifyDir);
  assert.equal(val.status, 0, formatCmdDiag(val, "skills-ref validate downstream verify skill"));

  fs.mkdirSync(path.join(proj, ".web-coding"), { recursive: true });
  const stateContent = fs
    .readFileSync(path.join(TEMPLATES_DIR, "state.md"), "utf8")
    .replace('plugin-version: "{{plugin-version}}"', 'plugin-version: "0.3.0"')
    .replace('updated: "YYYY-MM-DD"', 'updated: "2026-12-11"');
  fs.writeFileSync(path.join(proj, ".web-coding/state.md"), stateContent);

  const st = runNode(CHECK_STATE_SCRIPT, [proj]);
  assert.equal(st.status, 0, formatCmdDiag(st, "check-state.mjs on zero-Claude project"));
  assert.equal(fs.existsSync(path.join(proj, ".claude")), false);
});

test("T3-14 [F05][F13] [M3] scripts/verify-repo.mjs x sync-skill.mjs & pitfalls.mjs failure propagation", (t) => {
  assert.ok(fs.existsSync(VERIFY_REPO_SCRIPT), "Expected scripts/verify-repo.mjs to exist");
  const cleanRes = runNode(VERIFY_REPO_SCRIPT, ["--skip-skills-ref"], { timeout: 90_000 });
  assert.equal(cleanRes.status, 0, formatCmdDiag(cleanRes, "verify-repo.mjs on live repo"));

  // Temp repo with planted unprefixed pitfall must fail verify-repo.mjs
  const tmpRepo = copyRepoToTemp(t, { prefix: "wcs-t3-14-" });
  fs.appendFileSync(
    path.join(tmpRepo, "skills/web-coding/references/pitfalls/frontend.md"),
    `\n### WC-FE-999 · Planted bad pitfall\n- applies: any · phase: P1b · stack: any · severity: P2\n- symptom: x\n- cause: y\n- rule: z\n- check: unprefixed free text\n- source: project e2e\n`,
  );
  const badRes = runCmd(
    process.execPath,
    [path.join(tmpRepo, "scripts/verify-repo.mjs"), "--skip-skills-ref"],
    { cwd: tmpRepo, timeout: 90_000 },
  );
  assert.notEqual(
    badRes.status,
    0,
    formatCmdDiag(badRes, "verify-repo.mjs must propagate failure on unprefixed pitfall"),
  );
});

test("T3-15 [F01][F14] [M4] Reality Rift P2 freeze x vendored skill sync x lessons/reality-rift.md", () => {
  const diffRes = runCmd("git", [
    "diff",
    "--name-only",
    REALITY_RIFT_BASE_COMMIT,
    "--",
    ...REALITY_RIFT_FROZEN_PATHS,
  ]);
  assert.equal(diffRes.status, 0);
  assert.equal(diffRes.stdout.trim(), "", "Reality Rift frozen app code must remain untouched");

  const statusRes = runNode(SYNC_SCRIPT, ["status", "--target", "sites/reality-rift", "--json"]);
  assert.equal(statusRes.status, 0, formatCmdDiag(statusRes, "sites/reality-rift sync status must be clean"));
  const statusJson = parseJsonStrict(statusRes.stdout, "sites/reality-rift status");
  assert.equal(statusJson.clean, true);

  const lessonsText = fs.readFileSync(path.join(REPO_ROOT, "lessons/reality-rift.md"), "utf8");
  assert.match(lessonsText, /subtree\s+split/i);
  assert.match(lessonsText, /content-visibility/i);
});

test("T3-16 [F15][F16] [M4] multi-agent documentation suite x canonical version and cross-document link integrity", () => {
  const docs = [
    "AGENTS.md",
    "README.md",
    "docs/ARCHITECTURE.md",
    "docs/AGENT_ONBOARDING.md",
    "docs/ROUND2_PLAN.md",
  ];
  for (const rel of docs) {
    assertRelativeLinksExist(path.join(REPO_ROOT, rel));
  }

  const skillFm = parseFrontmatter(
    fs.readFileSync(path.join(REPO_ROOT, "skills/web-coding/SKILL.md"), "utf8"),
  );
  const pluginJson = parseJsonStrict(
    fs.readFileSync(path.join(REPO_ROOT, "plugins/web-coding/.claude-plugin/plugin.json"), "utf8"),
    "plugin.json",
  );
  assert.equal(pluginJson.version, String(skillFm.data.metadata["web-coding-version"]));
});
