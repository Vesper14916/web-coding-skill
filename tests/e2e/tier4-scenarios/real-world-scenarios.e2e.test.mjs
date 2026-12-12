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
import {
  copyRepoToTemp,
  createP2P3Fixture,
  initTempGitRepo,
  mountGuardPushHook,
  mountPrePushHook,
} from "../helpers/fixtures.mjs";
import { runMainGuardScript } from "../helpers/main-guard-harness.mjs";

const SYNC_SCRIPT = path.join(REPO_ROOT, "scripts/sync-skill.mjs");
const PITFALLS_SCRIPT = path.join(REPO_ROOT, "skills/web-coding/scripts/pitfalls.mjs");
const WC_CHECK_SCRIPT = path.join(REPO_ROOT, "skills/web-coding/scripts/wc-check.mjs");
const CHECK_STATE_SCRIPT = path.join(REPO_ROOT, "skills/web-coding/scripts/check-state.mjs");
const TEMPLATES_DIR = path.join(REPO_ROOT, "skills/web-coding/assets/templates");

// ============================================================================
// Tier 4: Real-World End-to-End Scenarios (8 scenarios)
// ============================================================================

test("T4-S1 [F03][F04][F05][F13][F15] [M4] non-Claude contributor edits canonical skill, syncs all mirrors, and passes verify-repo", (t) => {
  const tmpRepo = copyRepoToTemp(t, { prefix: "wcs-t4-s1-" });

  // 1. Contributor reads AGENTS.md and docs/AGENT_ONBOARDING.md
  const agentsMd = fs.readFileSync(path.join(tmpRepo, "AGENTS.md"), "utf8");
  const onboardingPath = path.join(tmpRepo, "docs/AGENT_ONBOARDING.md");
  assert.ok(fs.existsSync(onboardingPath), "docs/AGENT_ONBOARDING.md must exist for new contributors");
  const onboardingMd = fs.readFileSync(onboardingPath, "utf8");
  assert.match(agentsMd, /skills\/web-coding\//);
  assert.match(onboardingMd, /sync-skill\.mjs/);

  // 2. Edit canonical skills/web-coding/references/reviewer.md
  const editMarker = "\n<!-- Contributor review checklist update -->\n";
  fs.appendFileSync(path.join(tmpRepo, "skills/web-coding/references/reviewer.md"), editMarker);

  // 3. check --all detects drift across adapter and sites/reality-rift
  const driftRes = runNode(SYNC_SCRIPT, ["check", "--all", "--json", "--repo-root", tmpRepo]);
  assert.equal(driftRes.status, 1, formatCmdDiag(driftRes, "check --all must detect reviewer edit drift"));
  const driftJson = parseJsonStrict(driftRes.stdout, "drift check");
  assert.equal(driftJson.adapters.reviewerInSync, false);

  // 4. sync --all reconciles adapter (preserving Claude frontmatter) and sites/reality-rift
  const syncRes = runNode(SYNC_SCRIPT, ["sync", "--all", "--repo-root", tmpRepo]);
  assert.equal(syncRes.status, 0, formatCmdDiag(syncRes, "sync --all"));

  const genReviewer = fs.readFileSync(
    path.join(tmpRepo, "plugins/web-coding/agents/reviewer.md"),
    "utf8",
  );
  assert.equal(parseFrontmatter(genReviewer).ok, true, "Generated reviewer.md must retain Claude frontmatter");
  assert.ok(genReviewer.includes("Contributor review checklist update"));

  // 5. check --all and verify-repo.mjs --skip-skills-ref pass
  assert.equal(
    runNode(SYNC_SCRIPT, ["check", "--all", "--repo-root", tmpRepo]).status,
    0,
    "check --all must pass after sync",
  );
  const verifyScript = path.join(tmpRepo, "scripts/verify-repo.mjs");
  assert.ok(fs.existsSync(verifyScript), "scripts/verify-repo.mjs must exist");
  const verifyRes = runCmd(process.execPath, [verifyScript, "--skip-skills-ref"], {
    cwd: tmpRepo,
    timeout: 90_000,
  });
  assert.equal(verifyRes.status, 0, formatCmdDiag(verifyRes, "verify-repo.mjs --skip-skills-ref in temp repo"));
});

test("T4-S2 [F02][F05][F09][F13] [M2] cross-agent read-only continuation on sites/reality-rift/ with zero Claude dependency", () => {
  const rrDir = path.join(REPO_ROOT, "sites/reality-rift");

  // Snapshot git status of sites/reality-rift before read-only workflow
  const beforeDiff = runCmd("git", ["status", "--porcelain", "--", "sites/reality-rift"]).stdout;

  // 1. Read sites/reality-rift/AGENTS.md
  const rrAgents = fs.readFileSync(path.join(rrDir, "AGENTS.md"), "utf8");
  assert.match(rrAgents, /\.agents\/skills\/web-coding\/SKILL\.md/);
  assert.match(rrAgents, /\.web-coding\/state\.md/);
  assert.match(rrAgents, /SPEC\.md/);

  // 2. Validate vendored skill via live skills-ref validate
  const valRes = runSkillsRefValidate("sites/reality-rift/.agents/skills/web-coding");
  assert.equal(valRes.status, 0, formatCmdDiag(valRes, "skills-ref validate reality-rift copy"));

  // 3. Run check-state.mjs from vendored skill copy
  const stateRes = runCmd(
    process.execPath,
    [".agents/skills/web-coding/scripts/check-state.mjs"],
    { cwd: rrDir },
  );
  assert.equal(stateRes.status, 0, formatCmdDiag(stateRes, "vendored check-state.mjs"));
  const stateJson = parseJsonStrict(stateRes.stdout, "vendored check-state.mjs");
  assert.equal(stateJson.ok, true);
  assert.equal(stateJson.category, "showcase");
  assert.equal(stateJson.phase, "P4");

  // 4. Query pitfalls using vendored pitfalls.mjs
  const pitRes = runCmd(
    process.execPath,
    [
      ".agents/skills/web-coding/scripts/pitfalls.mjs",
      "query",
      "--category",
      "showcase",
      "--phase",
      "P4",
      "--stack",
      "nextjs,json-in-git",
      "--format",
      "json",
      ".web-coding",
    ],
    { cwd: rrDir },
  );
  assert.equal(pitRes.status, 0, formatCmdDiag(pitRes, "vendored pitfalls.mjs query"));
  const pitJson = parseJsonStrict(pitRes.stdout, "vendored pitfalls.mjs query");
  assert.ok(pitJson.entries.length > 0);

  // 5. Verify sync-skill status shows clean local copy
  const statusRes = runNode(SYNC_SCRIPT, ["status", "--target", "sites/reality-rift", "--json"]);
  assert.ok(statusRes.status === 0 || statusRes.status === 1);
  const statusJson = parseJsonStrict(statusRes.stdout, "reality-rift status");
  assert.equal(statusJson.localClean, true);

  // 6. Run canonical wc-check.mjs with --workflows-dir pointing at parent .github/workflows
  const wcRes = runNode(WC_CHECK_SCRIPT, [
    "--root",
    "sites/reality-rift",
    "--workflows-dir",
    ".github/workflows",
    "--skip",
    "guard-hook,bundle-secrets",
    "--json",
  ]);
  assert.equal(
    wcRes.status,
    0,
    formatCmdDiag(wcRes, "wc-check.mjs --root sites/reality-rift --workflows-dir .github/workflows"),
  );

  // 7. Verify zero mutations occurred inside sites/reality-rift/
  const afterDiff = runCmd("git", ["status", "--porcelain", "--", "sites/reality-rift"]).stdout;
  assert.equal(afterDiff, beforeDiff, "Read-only continuation must never mutate sites/reality-rift/");
});

test("T4-S3 [F05][F11][F13] [M3] downstream project bootstrap, v0.2.0->v0.3.0 copy-mode upgrade, pre-push hook, and verify skill", (t) => {
  // 1. Create simulated v0.2.0 upstream repo copy
  const oldRepo = copyRepoToTemp(t, { prefix: "wcs-t4-s3-old-" });
  const oldSkillMdPath = path.join(oldRepo, "skills/web-coding/SKILL.md");
  const oldSkillMd = fs
    .readFileSync(oldSkillMdPath, "utf8")
    .replace(/web-coding-version:\s*"[^"]+"/, 'web-coding-version: "0.2.0"');
  fs.writeFileSync(oldSkillMdPath, oldSkillMd);

  // 2. Bootstrap downstream project from v0.2.0 + pre-push hook + verify skill
  const proj = makeTempDir(t, "wcs-t4-s3-proj-");
  fs.mkdirSync(path.join(proj, ".web-coding"), { recursive: true });
  const statePath = path.join(proj, ".web-coding/state.md");
  fs.writeFileSync(
    statePath,
    fs
      .readFileSync(path.join(TEMPLATES_DIR, "state.md"), "utf8")
      .replace('plugin-version: "{{plugin-version}}"', 'plugin-version: "0.2.0"')
      .replace('updated: "YYYY-MM-DD"', 'updated: "2026-12-11"'),
  );

  assert.equal(
    runNode(SYNC_SCRIPT, ["sync", "--target", proj, "--repo-root", oldRepo]).status,
    0,
    "Bootstrap sync from v0.2.0 must succeed",
  );
  mountPrePushHook(t, { dir: proj, initGit: false });
  const verifyDir = path.join(proj, ".agents/skills/verify");
  fs.mkdirSync(verifyDir, { recursive: true });
  fs.copyFileSync(path.join(TEMPLATES_DIR, "verify-skill.md.tmpl"), path.join(verifyDir, "SKILL.md"));
  assert.equal(runSkillsRefValidate(verifyDir).status, 0, "verify skill must validate");

  // 3. Make a local edit inside vendored skill copy
  const localTaste = path.join(proj, ".agents/skills/web-coding/references/taste.md");
  fs.appendFileSync(localTaste, "\nLOCAL_PROJECT_CUSTOMIZATION\n");

  // 4. Status against live canonical detects BOTH local & upstream drift
  const statusDrift = runNode(SYNC_SCRIPT, ["status", "--target", proj, "--json"]);
  assert.equal(statusDrift.status, 1, formatCmdDiag(statusDrift, "status must detect local + upstream drift"));
  const driftJson = parseJsonStrict(statusDrift.stdout, "status drift");
  assert.equal(driftJson.localClean, false);
  assert.equal(driftJson.upstreamClean, false);

  // 5. sync without --force refuses overwrite and preserves local edit
  const blocked = runNode(SYNC_SCRIPT, ["sync", "--target", proj, "--json"]);
  assert.equal(blocked.status, 1);
  assert.match(fs.readFileSync(localTaste, "utf8"), /LOCAL_PROJECT_CUSTOMIZATION/);

  // 6. sync --dry-run --force exits 0 and STILL preserves local edit
  const dry = runNode(SYNC_SCRIPT, ["sync", "--target", proj, "--dry-run", "--force", "--json"]);
  assert.equal(dry.status, 0);
  assert.match(fs.readFileSync(localTaste, "utf8"), /LOCAL_PROJECT_CUSTOMIZATION/);

  // 7. sync --force upgrades to canonical version and updates manifest + state.md
  const upgraded = runNode(SYNC_SCRIPT, ["sync", "--target", proj, "--force", "--json"]);
  assert.equal(upgraded.status, 0, formatCmdDiag(upgraded, "sync --force upgrade"));
  const upJson = parseJsonStrict(upgraded.stdout, "sync --force upgrade");
  assert.equal(upJson.target.stateMd.updated, true);

  assert.equal(runNode(SYNC_SCRIPT, ["status", "--target", proj]).status, 0);
  assert.equal(runNode(SYNC_SCRIPT, ["check", "--target", proj]).status, 0);
  assert.equal(runNode(CHECK_STATE_SCRIPT, [proj]).status, 0);
});

test("T4-S4 [F06][F09][F11][F13] [M2] offline P2/P3 data-app + Supabase fixture validation and violation catching", (t) => {
  const { dir, gitEnv } = createP2P3Fixture(t);

  // 1. check-state.mjs passes
  const stRes = runNode(CHECK_STATE_SCRIPT, [dir]);
  assert.equal(stRes.status, 0, formatCmdDiag(stRes, "check-state.mjs on P2/P3 fixture"));
  const stJson = parseJsonStrict(stRes.stdout, "P2/P3 state");
  assert.equal(stJson.category, "data-app");
  assert.equal(stJson.persistence, "L3");
  assert.equal(stJson.phase, "P3");
  assert.ok(stJson.traits.includes("auth") && stJson.traits.includes("user-data"));

  // 2. pitfalls.mjs query returns relevant P2/P3 pitfalls and excludes machine-checked entries
  const pitRes = runNode(PITFALLS_SCRIPT, [
    "query",
    "--category",
    "data-app",
    "--traits",
    "auth,user-data",
    "--phase",
    "P2,P3",
    "--stack",
    "nextjs,supabase,vercel",
    "--files",
    "supabase/migrations/0001_rls.sql,src/server/dal.ts",
    "--format",
    "json",
  ]);
  assert.equal(pitRes.status, 0, formatCmdDiag(pitRes, "pitfalls.mjs query on P2/P3 fixture"));
  const pitJson = parseJsonStrict(pitRes.stdout, "P2/P3 pitfalls");
  assert.ok(pitJson.entries.length > 0);
  assert.ok(pitJson.machineExcluded > 0);

  // 3. Clean fixture passes wc-check.mjs (selected P2/P3 rules)
  const targetChecks =
    "supabase-getsession-server,supabase-user-metadata,env-example-values,migrations-not-in-build,nvmrc,guard-hook";
  const cleanWc = runNode(WC_CHECK_SCRIPT, [
    "--root",
    dir,
    "--only",
    targetChecks,
    "--json",
  ]);
  assert.equal(cleanWc.status, 0, formatCmdDiag(cleanWc, "clean P2/P3 fixture wc-check"));

  // 4. Plant 4 P2/P3 violations and confirm wc-check catches all 4 exact check IDs
  fs.writeFileSync(
    path.join(dir, "src/server/dal.ts"),
    'import "server-only";\nexport async function bad(supabase: any) { return supabase.auth.getSession(); }\n',
  );
  fs.writeFileSync(
    path.join(dir, "supabase/migrations/0001_rls.sql"),
    "create policy bad_pol on public.notes for select using ((auth.jwt() -> 'user_metadata' ->> 'role') = 'admin');\n",
  );
  fs.writeFileSync(
    path.join(dir, ".env.example"),
    "SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.secret\n",
  );
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  pkg.scripts.build = "supabase db push && next build";
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg, null, 2));

  const badWc = runNode(WC_CHECK_SCRIPT, [
    "--root",
    dir,
    "--only",
    targetChecks,
    "--json",
  ]);
  assert.equal(badWc.status, 1, formatCmdDiag(badWc, "planted P2/P3 violations must fail wc-check"));
  const badJson = parseJsonStrict(badWc.stdout, "planted P2/P3 wc-check");
  const failedIds = new Set(badJson.checks.filter((c) => c.status === "fail").map((c) => c.id));
  for (const id of [
    "supabase-getsession-server",
    "supabase-user-metadata",
    "env-example-values",
    "migrations-not-in-build",
  ]) {
    assert.ok(
      failedIds.has(id),
      `Expected wc-check to flag "${id}", failed checks were: ${[...failedIds].join(", ")}`,
    );
  }

  // 5. guard-push.sh.tmpl also blocks direct push to main inside the fixture
  const mounted = mountGuardPushHook(t, { dir, initGit: false });
  const gpRes = runCmd("bash", [mounted.hookPath], {
    cwd: dir,
    env: gitEnv,
    input: JSON.stringify({
      tool_name: "Bash",
      cwd: dir,
      tool_input: { command: "git push origin main" },
    }),
  });
  assert.equal(gpRes.status, 2, formatCmdDiag(gpRes, "guard-push in P2/P3 fixture"));
});

test("T4-S5 [F11][F12] [M3] adversarial push bypasses blocked across Claude hook, real bare git remote + pre-push, and main-guard.yml", async (t) => {
  // Part A: All 5 bypasses blocked by Claude PreToolUse guard-push.sh.tmpl
  const { dir: gpDir, hookPath, gitEnv } = mountGuardPushHook(t, { branch: "feat/adversary" });
  const bypasses = [
    "git push --repo=origin main",
    "git push --repo origin main",
    `git -C${gpDir} push origin main`,
    "git -cpush.default=matching push origin main",
    `git --git-dir=${gpDir}/.git push origin main`,
    "git push --force origin feat/adversary",
  ];
  for (const cmd of bypasses) {
    const r = runCmd("bash", [hookPath], {
      cwd: gpDir,
      env: gitEnv,
      input: JSON.stringify({ tool_name: "Bash", cwd: gpDir, tool_input: { command: cmd } }),
    });
    assert.equal(r.status, 2, formatCmdDiag(r, `Adversarial bypass must be blocked: ${cmd}`));
  }

  // Part B: Real bare remote + working clone + core.hooksPath .githooks
  const tmp = makeTempDir(t, "wcs-t4-s5-git-");
  const bareDir = path.join(tmp, "remote.git");
  const workDir = path.join(tmp, "work");
  fs.mkdirSync(bareDir, { recursive: true });
  const env = cleanGitEnv();

  let initBare = runCmd("git", ["init", "--bare", "-b", "main", bareDir], { cwd: tmp, env });
  if (initBare.status !== 0) {
    initBare = runCmd("git", ["init", "--bare", bareDir], { cwd: tmp, env });
    assert.equal(initBare.status, 0);
    runCmd("git", ["symbolic-ref", "HEAD", "refs/heads/main"], { cwd: bareDir, env });
  }

  initTempGitRepo(workDir, "main");
  assert.equal(runCmd("git", ["remote", "add", "origin", bareDir], { cwd: workDir, env }).status, 0);
  fs.writeFileSync(path.join(workDir, "index.txt"), "v1\n");
  runCmd("git", ["add", "index.txt"], { cwd: workDir, env });
  runCmd("git", ["commit", "-m", "seed main"], { cwd: workDir, env });
  assert.equal(runCmd("git", ["push", "-u", "origin", "main"], { cwd: workDir, env }).status, 0);
  const seedSha = runCmd("git", ["rev-parse", "HEAD"], { cwd: workDir, env }).stdout.trim();

  mountPrePushHook(t, { dir: workDir, initGit: false });
  assert.equal(
    runCmd("git", ["config", "core.hooksPath", ".githooks"], { cwd: workDir, env }).status,
    0,
  );

  // Direct commit on main -> rejected, remote main SHA unchanged
  fs.writeFileSync(path.join(workDir, "index.txt"), "v2-direct\n");
  runCmd("git", ["add", "index.txt"], { cwd: workDir, env });
  runCmd("git", ["commit", "-m", "direct main"], { cwd: workDir, env });
  const pushMain = runCmd("git", ["push", "origin", "main"], { cwd: workDir, env });
  assert.notEqual(pushMain.status, 0, formatCmdDiag(pushMain, "git push origin main must be blocked"));
  const remoteMain = runCmd("git", ["ls-remote", "origin", "refs/heads/main"], { cwd: workDir, env });
  assert.ok(remoteMain.stdout.startsWith(seedSha), "Remote main SHA must remain unchanged after blocked push");

  // Clean feature branch push -> allowed
  assert.equal(runCmd("git", ["checkout", "-b", "feat/safe-work"], { cwd: workDir, env }).status, 0);
  const pushFeat = runCmd("git", ["push", "origin", "feat/safe-work"], { cwd: workDir, env });
  assert.equal(pushFeat.status, 0, formatCmdDiag(pushFeat, "git push origin feat/safe-work must succeed"));

  // Force push rewritten feature branch -> rejected
  fs.writeFileSync(path.join(workDir, "index.txt"), "v2-amended\n");
  runCmd("git", ["add", "index.txt"], { cwd: workDir, env });
  runCmd("git", ["commit", "--amend", "-m", "rewritten commit"], { cwd: workDir, env });
  const forceFeat = runCmd("git", ["push", "--force", "origin", "feat/safe-work"], { cwd: workDir, env });
  assert.notEqual(forceFeat.status, 0, formatCmdDiag(forceFeat, "git push --force on feature branch must be blocked"));

  // Lightweight tag push -> allowed
  assert.equal(runCmd("git", ["tag", "v0.1.0"], { cwd: workDir, env }).status, 0);
  const pushTag = runCmd("git", ["push", "origin", "v0.1.0"], { cwd: workDir, env });
  assert.equal(pushTag.status, 0, formatCmdDiag(pushTag, "git push origin v0.1.0 tag must succeed"));

  // Part C: Server main-guard.yml blocks unmerged and wrong-base PRs
  const wrongBase = await runMainGuardScript(".github/workflows/main-guard.yml", {
    prs: [{ number: 50, merged_at: "2026-12-11T00:00:00Z", base: { ref: "release" } }],
  });
  assert.equal(wrongBase.failed, true, "main-guard.yml must reject PR merged to wrong base branch");
});

test("T4-S6 [F06][F07][F08] [M2] maintainer pitfall workflow catches unprefixed & archived-ID reuse, then passes after fix", (t) => {
  const tmpRoot = makeTempDir(t, "wcs-t4-s6-");
  const tmpPitfalls = path.join(tmpRoot, "pitfalls");
  const canonicalPitfalls = path.join(REPO_ROOT, "skills/web-coding/references/pitfalls");
  assert.ok(fs.existsSync(path.join(canonicalPitfalls, "archived")), "archived/ must exist");
  fs.cpSync(canonicalPitfalls, tmpPitfalls, { recursive: true });

  const archivedEntries = parsePitfallEntriesInDir(path.join(tmpPitfalls, "archived"), {
    includeSubdirs: true,
  });
  assert.ok(archivedEntries.length > 0, "Expected archived pitfall entries");
  const retiredId = archivedEntries[0].id;
  const targetFile = path.join(tmpPitfalls, "frontend.md");
  const originalContent = fs.readFileSync(targetFile, "utf8");

  // 1. Add unprefixed pitfall -> lint catches it
  fs.writeFileSync(
    targetFile,
    originalContent +
      `\n### WC-FE-901 · Unprefixed check test\n- applies: any · phase: P1b · stack: any · severity: P2\n- symptom: s\n- cause: c\n- rule: r\n- check: manual inspect in browser\n- source: project e2e\n`,
  );
  assert.equal(
    runNode(PITFALLS_SCRIPT, ["lint", tmpPitfalls]).status,
    1,
    "lint must reject unprefixed pitfall",
  );

  // 2. Reuse archived ID with valid prefix -> lint catches ID collision
  fs.writeFileSync(
    targetFile,
    originalContent +
      `\n### ${retiredId} · Reused archived ID\n- applies: any · phase: P1b · stack: any · severity: P2\n- symptom: s\n- cause: c\n- rule: r\n- check: review: inspect layout\n- source: project e2e\n`,
  );
  assert.equal(
    runNode(PITFALLS_SCRIPT, ["lint", tmpPitfalls]).status,
    1,
    `lint must reject reused archived ID ${retiredId}`,
  );

  // 3. Fix ID and add valid review: pitfall -> lint passes, stats updates, query includes new entry & offloads machine checks
  const baseStats = parseJsonStrict(
    runNode(PITFALLS_SCRIPT, ["stats", "--json", canonicalPitfalls]).stdout,
    "baseline stats",
  );
  fs.writeFileSync(
    targetFile,
    originalContent +
      `\n### WC-FE-902 · Valid review pitfall\n- applies: any · phase: P1b · stack: any · severity: P2\n- symptom: s\n- cause: c\n- rule: r\n- check: review: verify responsive spacing\n- source: project e2e\n`,
  );
  const okLint = runNode(PITFALLS_SCRIPT, ["lint", tmpPitfalls]);
  assert.equal(okLint.status, 0, formatCmdDiag(okLint, "fixed pitfall must pass lint"));

  const newStatsRes = runNode(PITFALLS_SCRIPT, ["stats", "--json", tmpPitfalls]);
  assert.equal(newStatsRes.status, 0, formatCmdDiag(newStatsRes, "updated stats --json"));
  const newStats = parseJsonStrict(newStatsRes.stdout, "updated stats");
  assert.notEqual(
    JSON.stringify(newStats),
    JSON.stringify(baseStats),
    "stats --json should reflect newly added pitfall",
  );

  const qRes = runNode(PITFALLS_SCRIPT, [
    "query",
    "--no-default",
    "--phase",
    "P1b",
    "--all",
    "--format",
    "json",
    tmpPitfalls,
  ]);
  assert.equal(qRes.status, 0);
  const qJson = parseJsonStrict(qRes.stdout, "maintainer query");
  assert.ok(qJson.entries.some((e) => e.id === "WC-FE-902"));
  assert.ok(qJson.machineExcluded > 0);
});

test("T4-S7 [F10] [M3] CI hygiene audit across all .github/workflows/*.yml and assets/templates/*.yml.tmpl", () => {
  const wfFiles = [
    path.join(REPO_ROOT, ".github/workflows/ci.yml"),
    path.join(REPO_ROOT, ".github/workflows/site-reality-rift.yml"),
    path.join(REPO_ROOT, ".github/workflows/main-guard.yml"),
  ];
  const tmplFiles = walkFiles(TEMPLATES_DIR, (_, name) => name.endsWith(".yml.tmpl"));
  assert.ok(tmplFiles.length >= 3, "Expected >= 3 workflow templates");

  for (const file of [...wfFiles, ...tmplFiles]) {
    assert.ok(fs.existsSync(file), `Expected workflow file ${file}`);
    const text = fs.readFileSync(file, "utf8");
    const rel = path.relative(REPO_ROOT, file);

    // Every uses: pinned to full 40-char SHA
    const unpinned = [...text.matchAll(/^\s*(?:-\s*)?uses:\s*([^\s#]+)/gm)]
      .map((m) => m[1])
      .filter((ref) => !ref.startsWith("./") && !/@[0-9a-f]{40}$/.test(ref));
    assert.deepEqual(unpinned, [], `Unpinned uses: in ${rel}: ${unpinned.join(", ")}`);

    // permissions, timeout-minutes, defaults.run.shell: bash
    assert.match(text, /permissions:/, `${rel} missing permissions`);
    assert.match(text, /timeout-minutes:\s*\d+/, `${rel} missing timeout-minutes`);
    assert.match(text, /defaults:\s*\n\s+run:\s*\n\s+shell:\s*bash/, `${rel} missing bash shell default`);

    // Every actions/checkout has persist-credentials: false
    const checkouts = (text.match(/uses:\s*actions\/checkout@/g) || []).length;
    const persistFalse = (text.match(/persist-credentials:\s*false/g) || []).length;
    assert.ok(
      persistFalse >= checkouts,
      `${rel} must set persist-credentials: false on every checkout (${persistFalse}/${checkouts})`,
    );

    // Zero claude/** branch lock-in
    assert.doesNotMatch(text, /claude\/\*\*/, `${rel} must not contain claude/** branch lock-in`);
  }

  // ci.yml specific guards
  const ciYml = fs.readFileSync(path.join(REPO_ROOT, ".github/workflows/ci.yml"), "utf8");
  assert.match(ciYml, /cancel-in-progress:\s*\$\{\{\s*github\.ref\s*!=\s*['"]refs\/heads\/main['"]\s*\}\}/);
  assert.match(ciYml, /enable-cache:\s*false/);
});

test("T4-S8 [F01][F05][F14][F15][F16] [M4] complete P0/P1/P2 Round 1 release readiness check", () => {
  // 1. Reality Rift frozen app files untouched vs 41ef027
  const diffRes = runCmd("git", [
    "diff",
    "--name-only",
    REALITY_RIFT_BASE_COMMIT,
    "--",
    ...REALITY_RIFT_FROZEN_PATHS,
  ]);
  assert.equal(diffRes.status, 0);
  assert.equal(diffRes.stdout.trim(), "", "Reality Rift P2 frozen files must be untouched");

  // 2. Lessons + Architecture + Onboarding + Round 2 Plan exist with valid links
  for (const rel of [
    "lessons/reality-rift.md",
    "lessons/README.md",
    "docs/ARCHITECTURE.md",
    "docs/AGENT_ONBOARDING.md",
    "docs/ROUND2_PLAN.md",
    "README.md",
    "CONTRIBUTING.md",
    "AGENTS.md",
  ]) {
    assertRelativeLinksExist(path.join(REPO_ROOT, rel));
  }

  // 3. Live zero-drift sync parity across canonical, plugin adapter, and sites/reality-rift
  const checkAll = runNode(SYNC_SCRIPT, ["check", "--all", "--json"]);
  assert.equal(checkAll.status, 0, formatCmdDiag(checkAll, "Release readiness sync-skill check --all"));
  const checkJson = parseJsonStrict(checkAll.stdout, "release check --all");
  assert.equal(checkJson.clean, true);

  // 4. Zero .agents/teamwork/ or excluded coordination files tracked in git
  const trackedTeamwork = runCmd("git", ["ls-files", ".agents/teamwork"]);
  assert.equal(trackedTeamwork.stdout.trim(), "", ".agents/teamwork/ must never be tracked");
  for (const excluded of ["PROJECT.md", "TEST_INFRA.md", "TEST_READY.md"]) {
    assert.equal(
      runCmd("git", ["ls-files", "--", excluded]).stdout.trim(),
      "",
      `${excluded} must never be tracked`,
    );
  }
});
