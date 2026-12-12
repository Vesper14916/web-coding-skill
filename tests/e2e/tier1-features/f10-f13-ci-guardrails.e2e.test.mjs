import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import {
  REPO_ROOT,
  formatCmdDiag,
  makeTempDir,
  parseJsonStrict,
  runCmd,
  runNode,
  runSkillsRefValidate,
} from "../helpers/e2e-env.mjs";
import { mountGuardPushHook, mountPrePushHook } from "../helpers/fixtures.mjs";
import { runMainGuardScript } from "../helpers/main-guard-harness.mjs";

const WORKFLOWS_DIR = path.join(REPO_ROOT, ".github/workflows");
const TEMPLATES_DIR = path.join(REPO_ROOT, "skills/web-coding/assets/templates");
const GUARD_CORE_PATH = path.join(REPO_ROOT, "skills/web-coding/scripts/guard-push-core.mjs");
const TEST_GUARD_SCRIPT = path.join(REPO_ROOT, "skills/web-coding/scripts/test-guard-push.mjs");
const CHECK_STATE_SCRIPT = path.join(REPO_ROOT, "skills/web-coding/scripts/check-state.mjs");
const VERIFY_REPO_SCRIPT = path.join(REPO_ROOT, "scripts/verify-repo.mjs");

// ============================================================================
// F10: CI self-hygiene overhaul (5 tests)
// ============================================================================

test("T1-F10-1 [F10] [M3] all uses: in .github/workflows/{ci,site-reality-rift,main-guard}.yml are pinned to 40-char SHAs", () => {
  for (const wf of ["ci.yml", "site-reality-rift.yml", "main-guard.yml"]) {
    const full = path.join(WORKFLOWS_DIR, wf);
    assert.ok(fs.existsSync(full), `Expected workflow ${wf} to exist`);
    const text = fs.readFileSync(full, "utf8");
    const usesMatches = [...text.matchAll(/^\s*(?:-\s*)?uses:\s*([^\s#]+)/gm)];
    assert.ok(usesMatches.length > 0, `Expected uses: entries in ${wf}`);
    const unpinned = usesMatches
      .map((m) => m[1])
      .filter((ref) => !ref.startsWith("./") && !/@[0-9a-f]{40}$/.test(ref));
    assert.deepEqual(
      unpinned,
      [],
      `Unpinned action uses: in ${wf}:\n  - ${unpinned.join("\n  - ")}`,
    );
  }
});

test("T1-F10-2 [F10] [M3] ci.yml and site-reality-rift.yml enforce permissions, timeout-minutes, bash shell, and persist-credentials: false", () => {
  for (const wf of ["ci.yml", "site-reality-rift.yml"]) {
    const text = fs.readFileSync(path.join(WORKFLOWS_DIR, wf), "utf8");
    assert.match(text, /^permissions:\s*\{\s*\}/m, `${wf} must declare top-level permissions: {}`);
    assert.match(text, /^\s{4}permissions:/m, `${wf} must declare per-job permissions:`);
    assert.match(text, /^\s{4}timeout-minutes:\s*\d+/m, `${wf} must declare job timeout-minutes:`);
    assert.match(
      text,
      /defaults:\s*\n\s+run:\s*\n\s+shell:\s*bash/,
      `${wf} must set defaults.run.shell: bash`,
    );
    const checkoutCount = (text.match(/uses:\s*actions\/checkout@/g) || []).length;
    const persistFalseCount = (text.match(/persist-credentials:\s*false/g) || []).length;
    assert.ok(
      checkoutCount > 0 && persistFalseCount >= checkoutCount,
      `${wf} must set persist-credentials: false on every actions/checkout (checkouts=${checkoutCount}, persist-credentials:false=${persistFalseCount})`,
    );
  }
});

test("T1-F10-3 [F10] [M3] ci.yml guards cancel-in-progress on main, disables setup-uv cache, and pins skills-ref 40-char SHA", () => {
  const text = fs.readFileSync(path.join(WORKFLOWS_DIR, "ci.yml"), "utf8");
  assert.match(
    text,
    /cancel-in-progress:\s*\$\{\{\s*github\.ref\s*!=\s*['"]refs\/heads\/main['"]\s*\}\}/,
    "ci.yml must guard cancel-in-progress with github.ref != 'refs/heads/main'",
  );
  assert.match(
    text,
    /enable-cache:\s*false/,
    "ci.yml must set enable-cache: false on astral-sh/setup-uv",
  );
  assert.match(
    text,
    /agentskills@[0-9a-f]{40}/,
    "ci.yml must pin skills-ref to a full 40-char commit SHA",
  );
});

test("T1-F10-4 [F10] [M3] workflows have zero claude/** branch bias and ci.yml runs sync check, canonical skills-ref, evals syntax, and node --test", () => {
  for (const wf of ["ci.yml", "site-reality-rift.yml"]) {
    const text = fs.readFileSync(path.join(WORKFLOWS_DIR, wf), "utf8");
    assert.doesNotMatch(
      text,
      /claude\/\*\*/,
      `${wf} must not contain claude/** branch bias`,
    );
  }
  const ciText = fs.readFileSync(path.join(WORKFLOWS_DIR, "ci.yml"), "utf8");
  assert.match(ciText, /sync-skill\.mjs\s+check\s+--all/, "ci.yml must run sync-skill.mjs check --all");
  assert.match(ciText, /skills\/web-coding/, "ci.yml must validate canonical skills/web-coding");
  assert.match(ciText, /evals\//, "ci.yml must check evals/*.mjs");
  assert.match(ciText, /node\s+--test/, "ci.yml must run node --test");
});

test("T1-F10-5 [F10] [M3] workflow templates (ci, e2e-ci, main-guard) are SHA-pinned with bash shell, permissions, timeouts, and agent-neutral paths", () => {
  for (const rel of ["ci.yml.tmpl", "e2e/e2e-ci.yml.tmpl", "main-guard.yml.tmpl"]) {
    const text = fs.readFileSync(path.join(TEMPLATES_DIR, rel), "utf8");
    const usesMatches = [...text.matchAll(/^\s*(?:-\s*)?uses:\s*([^\s#]+)/gm)];
    assert.ok(usesMatches.length > 0, `Expected uses: in ${rel}`);
    const unpinned = usesMatches
      .map((m) => m[1])
      .filter((ref) => !ref.startsWith("./") && !/@[0-9a-f]{40}$/.test(ref));
    assert.deepEqual(
      unpinned,
      [],
      `Unpinned uses: in template ${rel}:\n  - ${unpinned.join("\n  - ")}`,
    );
    assert.match(text, /permissions:/, `${rel} must declare permissions`);
    assert.match(text, /timeout-minutes:/, `${rel} must declare timeout-minutes`);
    assert.match(
      text,
      /defaults:\s*\n\s+run:\s*\n\s+shell:\s*bash/,
      `${rel} must set defaults.run.shell: bash`,
    );
  }

  const ciTmpl = fs.readFileSync(path.join(TEMPLATES_DIR, "ci.yml.tmpl"), "utf8");
  assert.match(ciTmpl, /\.agents\/skills\//, "ci.yml.tmpl must validate .agents/skills/");
  assert.match(ciTmpl, /\buvx\b/, "ci.yml.tmpl must use uvx (not legacy pipx)");
});

// ============================================================================
// F11: guard-push 5 bypass fixes & agent-neutral git pre-push hook (5 tests)
// ============================================================================

test("T1-F11-1 [F11] [M3] guard-push-core.mjs exists, passes node --check, has zero external imports, and exports contracted API", async () => {
  assert.ok(fs.existsSync(GUARD_CORE_PATH), `Expected ${GUARD_CORE_PATH} to exist`);
  const syntaxRes = runCmd(process.execPath, ["--check", GUARD_CORE_PATH]);
  assert.equal(syntaxRes.status, 0, formatCmdDiag(syntaxRes, "node --check guard-push-core.mjs"));

  const src = fs.readFileSync(GUARD_CORE_PATH, "utf8");
  const importRe =
    /(?:^\s*import\s+(?:[^'"\n]+\s+from\s+)?|^\s*export\s+[^'"\n]+\s+from\s+|\bimport\s*\(\s*)["']([^"']+)["']/gm;
  for (const m of src.matchAll(importRe)) {
    const spec = m[1];
    assert.ok(
      spec.startsWith("node:") || spec.startsWith("./") || spec.startsWith("../"),
      `guard-push-core.mjs must not import external package "${spec}"`,
    );
  }

  const mod = await import(pathToFileURL(GUARD_CORE_PATH).href);
  assert.equal(
    typeof mod.evaluateGitCommand,
    "function",
    "guard-push-core.mjs must export evaluateGitCommand()",
  );
  assert.equal(
    typeof mod.evaluatePrePushRefs,
    "function",
    "guard-push-core.mjs must export evaluatePrePushRefs()",
  );
});

test("T1-F11-2 [F11] [M3] test-guard-push.mjs exits 0 with > 60 passing regression cases", () => {
  const res = runNode(TEST_GUARD_SCRIPT, []);
  assert.equal(res.status, 0, formatCmdDiag(res, "test-guard-push.mjs"));
  const m = /(\d+)\/(\d+)\s+passed/i.exec(res.stdout);
  assert.ok(m, `Expected "<passed>/<total> passed" summary in stdout:\n${res.stdout.slice(-400)}`);
  const passed = Number(m[1]);
  const total = Number(m[2]);
  assert.equal(passed, total, `All guard-push tests must pass (${passed}/${total})`);
  assert.ok(
    total > 60,
    `Expected expanded guard-push regression suite (> 60 cases after F11), got ${total}`,
  );
});

test("T1-F11-3 [F11] [M3] guard-push.sh.tmpl passes bash -n, blocks main push (exit 2), and allows feat/ok push (exit 0)", (t) => {
  const tmplPath = path.join(TEMPLATES_DIR, "guard-push.sh.tmpl");
  const syntax = runCmd("bash", ["-n", tmplPath]);
  assert.equal(syntax.status, 0, formatCmdDiag(syntax, "bash -n guard-push.sh.tmpl"));

  const { dir, hookPath, gitEnv } = mountGuardPushHook(t, { branch: "feat/ok" });

  const blockRes = runCmd("bash", [hookPath], {
    cwd: dir,
    env: gitEnv,
    input: JSON.stringify({
      tool_name: "Bash",
      cwd: dir,
      tool_input: { command: "git push origin main" },
    }),
  });
  assert.equal(blockRes.status, 2, formatCmdDiag(blockRes, "guard-push must block main push"));
  assert.ok(blockRes.stderr.trim().length > 0, "Blocked push must explain reason on stderr");

  const allowRes = runCmd("bash", [hookPath], {
    cwd: dir,
    env: gitEnv,
    input: JSON.stringify({
      tool_name: "Bash",
      cwd: dir,
      tool_input: { command: "git push origin feat/ok" },
    }),
  });
  assert.equal(allowRes.status, 0, formatCmdDiag(allowRes, "guard-push must allow feat/ok push"));
});

test("T1-F11-4 [F11] [M3] githooks/pre-push.tmpl exists, passes syntax check, blocks refs/heads/main (exit 1), and allows refs/heads/feat/ok (exit 0)", (t) => {
  const tmplPath = path.join(TEMPLATES_DIR, "githooks/pre-push.tmpl");
  assert.ok(fs.existsSync(tmplPath), `Expected ${tmplPath} to exist`);

  const firstLine = fs.readFileSync(tmplPath, "utf8").split("\n")[0] || "";
  if (firstLine.includes("node")) {
    const syn = runCmd(process.execPath, ["--check", tmplPath]);
    assert.equal(syn.status, 0, formatCmdDiag(syn, "node --check pre-push.tmpl"));
  } else {
    const syn = runCmd("bash", ["-n", tmplPath]);
    assert.equal(syn.status, 0, formatCmdDiag(syn, "bash -n pre-push.tmpl"));
  }

  const { dir, hookPath, gitEnv } = mountPrePushHook(t, { initGit: true, branch: "feat/ok" });
  const localSha = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  const zeroSha = "0000000000000000000000000000000000000000";

  const blockRes = runCmd(hookPath, ["origin", "https://example.invalid/repo.git"], {
    cwd: dir,
    env: gitEnv,
    input: `refs/heads/main ${localSha} refs/heads/main ${zeroSha}\n`,
  });
  assert.equal(
    blockRes.status,
    1,
    formatCmdDiag(blockRes, "pre-push hook must block refs/heads/main with exit 1"),
  );
  assert.ok(blockRes.stderr.trim().length > 0, "pre-push block must explain reason on stderr");

  const allowRes = runCmd(hookPath, ["origin", "https://example.invalid/repo.git"], {
    cwd: dir,
    env: gitEnv,
    input: `refs/heads/feat/ok ${localSha} refs/heads/feat/ok ${zeroSha}\n`,
  });
  assert.equal(
    allowRes.status,
    0,
    formatCmdDiag(allowRes, "pre-push hook must allow new feature branch refs/heads/feat/ok"),
  );
});

test("T1-F11-5 [F11] [M3] evaluateGitCommand and evaluatePrePushRefs enforce protected branches and force-push directly", async () => {
  assert.ok(fs.existsSync(GUARD_CORE_PATH), `Expected ${GUARD_CORE_PATH} to exist`);
  const mod = await import(pathToFileURL(GUARD_CORE_PATH).href);

  const cmdBlocked = mod.evaluateGitCommand("git push origin main", {
    cwd: REPO_ROOT,
    protectedBranches: ["main", "master"],
  });
  assert.ok(cmdBlocked && cmdBlocked.blocked === true, `Expected blocked result, got ${JSON.stringify(cmdBlocked)}`);

  const cmdAllowed = mod.evaluateGitCommand("git push origin feat/safe-branch", {
    cwd: REPO_ROOT,
    protectedBranches: ["main", "master"],
  });
  assert.ok(cmdAllowed && cmdAllowed.blocked === false, `Expected allowed result, got ${JSON.stringify(cmdAllowed)}`);

  const refBlocked = mod.evaluatePrePushRefs(
    "refs/heads/main aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa refs/heads/main 0000000000000000000000000000000000000000\n",
    { protectedBranches: ["main", "master"] },
  );
  assert.ok(refBlocked && refBlocked.blocked === true, `Expected blocked pre-push ref, got ${JSON.stringify(refBlocked)}`);

  const refAllowed = mod.evaluatePrePushRefs(
    "refs/heads/feat/ok aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa refs/heads/feat/ok 0000000000000000000000000000000000000000\n",
    { protectedBranches: ["main", "master"] },
  );
  assert.ok(refAllowed && refAllowed.blocked === false, `Expected allowed pre-push ref, got ${JSON.stringify(refAllowed)}`);
});

// ============================================================================
// F12: main-guard.yml fix, unit test harness & live repo installation (5 tests)
// ============================================================================

test("T1-F12-1 [F12] [M3] .github/workflows/main-guard.yml exists with push-to-main trigger, permissions, timeout, SHA pin, and base.ref check", () => {
  const wfPath = path.join(WORKFLOWS_DIR, "main-guard.yml");
  assert.ok(fs.existsSync(wfPath), "Expected .github/workflows/main-guard.yml to exist");
  const text = fs.readFileSync(wfPath, "utf8");
  assert.match(text, /push:/);
  assert.match(text, /branches:\s*\[main\]|-\s*main/);
  assert.match(text, /^permissions:\s*\{\s*\}/m);
  assert.match(text, /contents:\s*read/);
  assert.match(text, /pull-requests:\s*read/);
  assert.match(text, /timeout-minutes:\s*\d+/);
  assert.match(text, /uses:\s*actions\/github-script@[0-9a-f]{40}/);
  assert.match(text, /base\??\.ref/, "main-guard.yml must check PR base.ref against targetBranch");
});

test("T1-F12-2 [F12] [M3] skills/web-coding/assets/templates/main-guard.yml.tmpl matches the hardened base.ref and SHA-pin contract", () => {
  const tmplPath = path.join(TEMPLATES_DIR, "main-guard.yml.tmpl");
  const text = fs.readFileSync(tmplPath, "utf8");
  assert.match(text, /uses:\s*actions\/github-script@[0-9a-f]{40}/);
  assert.match(text, /base\??\.ref/, "main-guard.yml.tmpl must verify PR base.ref === targetBranch");
  assert.match(text, /per_page|paginate/, "main-guard.yml.tmpl must handle >30 PRs via per_page/paginate");
});

test("T1-F12-3 [F12] [M3] live .github/workflows/main-guard.yml script passes merged PR #42 targeting main", async () => {
  const result = await runMainGuardScript(".github/workflows/main-guard.yml", {
    prs: [
      {
        number: 42,
        merged_at: "2026-12-11T12:00:00Z",
        base: { ref: "main" },
      },
    ],
  });
  assert.equal(
    result.failed,
    false,
    `Expected merged PR #42 targeting main to pass, got failures: ${result.failedMessages.join("; ")}`,
  );
  assert.match(
    result.infos.concat(result.notices).join("\n"),
    /#42/,
    "Expected passing run to log merged PR #42",
  );
});

test("T1-F12-4 [F12] [M3] template main-guard.yml.tmpl script passes merged PR #42 targeting main", async () => {
  const result = await runMainGuardScript("skills/web-coding/assets/templates/main-guard.yml.tmpl", {
    prs: [
      {
        number: 42,
        merged_at: "2026-12-11T12:00:00Z",
        base: { ref: "main" },
      },
    ],
  });
  assert.equal(
    result.failed,
    false,
    `Expected template script to pass merged PR #42, got failures: ${result.failedMessages.join("; ")}`,
  );
  assert.match(result.infos.concat(result.notices).join("\n"), /#42/);
});

test("T1-F12-5 [F12] [M3] tests/main-guard.test.mjs exists and passes under node --test", () => {
  const testFile = path.join(REPO_ROOT, "tests/main-guard.test.mjs");
  assert.ok(fs.existsSync(testFile), "Expected tests/main-guard.test.mjs to exist");
  const res = runCmd(process.execPath, ["--test", testFile]);
  assert.equal(res.status, 0, formatCmdDiag(res, "node --test tests/main-guard.test.mjs"));
});

// ============================================================================
// F13: Agent-neutral skill internals, check-state, evals & verify-repo.mjs (5 tests)
// ============================================================================

test("T1-F13-1 [F13] [M3] verify-skill.md.tmpl uses agent-neutral .agents/skills/verify/SKILL.md and passes skills-ref validate", (t) => {
  const tmplPath = path.join(TEMPLATES_DIR, "verify-skill.md.tmpl");
  const text = fs.readFileSync(tmplPath, "utf8");
  assert.match(
    text,
    /\.agents\/skills\/verify\/SKILL\.md/,
    "verify-skill.md.tmpl must target .agents/skills/verify/SKILL.md",
  );
  assert.doesNotMatch(
    text,
    /Claude Code only/i,
    "verify-skill.md.tmpl must not claim Claude Code only",
  );

  const tmp = makeTempDir(t, "wcs-t1-f13-1-");
  const verifyDir = path.join(tmp, "verify");
  fs.mkdirSync(verifyDir, { recursive: true });
  fs.writeFileSync(path.join(verifyDir, "SKILL.md"), text);

  const val = runSkillsRefValidate(verifyDir);
  assert.equal(val.status, 0, formatCmdDiag(val, "skills-ref validate verify-skill.md.tmpl"));
});

test("T1-F13-2 [F13] [M3] p4-launch.md fixes stale P5 note and skill internals frame Claude features as optional adapters", () => {
  const p4 = fs.readFileSync(
    path.join(REPO_ROOT, "skills/web-coding/references/phases/p4-launch.md"),
    "utf8",
  );
  assert.doesNotMatch(p4, /P5 has no file/i, "p4-launch.md must remove stale 'P5 has no file' note");
  assert.match(p4, /p5-operate\.md/, "p4-launch.md must reference p5-operate.md");

  for (const rel of [
    "skills/web-coding/SKILL.md",
    "skills/web-coding/references/profiles/cloud.md",
    "skills/web-coding/references/profiles/local.md",
    "skills/web-coding/references/review-kit.md",
    "skills/web-coding/references/adapters/frontend-design.md",
  ]) {
    const content = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    assert.ok(content.trim().length > 0, `${rel} must be non-empty`);
    assert.doesNotMatch(
      content,
      /\.claude\/skills\/web-coding\//,
      `${rel} must not hardcode legacy .claude/skills/web-coding/ canonical path`,
    );
  }
});

test("T1-F13-3 [F13] [M3] evals/build-plugin-evals.mjs passes node --check and handles traits cleanly", () => {
  const evalScript = path.join(REPO_ROOT, "evals/build-plugin-evals.mjs");
  const syn = runCmd(process.execPath, ["--check", evalScript]);
  assert.equal(syn.status, 0, formatCmdDiag(syn, "node --check evals/build-plugin-evals.mjs"));
  const src = fs.readFileSync(evalScript, "utf8");
  assert.match(
    src,
    /\btraits\b/,
    "evals/build-plugin-evals.mjs must handle 'traits' field from routing-cases.json",
  );
});

test("T1-F13-4 [F13] [M3] check-state.mjs passes on sites/reality-rift and template state.md, and tests/check-state.test.mjs passes", (t) => {
  const rrRes = runNode(CHECK_STATE_SCRIPT, ["sites/reality-rift"]);
  assert.equal(rrRes.status, 0, formatCmdDiag(rrRes, "check-state.mjs sites/reality-rift"));
  const rrJson = parseJsonStrict(rrRes.stdout, "check-state.mjs sites/reality-rift");
  assert.equal(rrJson.ok, true);
  assert.equal(rrJson.category, "showcase");
  assert.equal(rrJson.persistence, "L1");
  assert.equal(rrJson.phase, "P4");

  const tmp = makeTempDir(t, "wcs-t1-f13-4-");
  fs.mkdirSync(path.join(tmp, ".web-coding"), { recursive: true });
  const tmpl = fs
    .readFileSync(path.join(TEMPLATES_DIR, "state.md"), "utf8")
    .replace('plugin-version: "{{plugin-version}}"', 'plugin-version: "0.3.0"')
    .replace('updated: "YYYY-MM-DD"', 'updated: "2026-12-11"');
  fs.writeFileSync(path.join(tmp, ".web-coding/state.md"), tmpl);
  const tmplRes = runNode(CHECK_STATE_SCRIPT, [tmp]);
  assert.equal(tmplRes.status, 0, formatCmdDiag(tmplRes, "check-state.mjs template state.md"));

  const unitTest = path.join(REPO_ROOT, "tests/check-state.test.mjs");
  assert.ok(fs.existsSync(unitTest), "Expected tests/check-state.test.mjs to exist");
  const uRes = runCmd(process.execPath, ["--test", unitTest]);
  assert.equal(uRes.status, 0, formatCmdDiag(uRes, "node --test tests/check-state.test.mjs"));
});

test("T1-F13-5 [F13] [M3] scripts/verify-repo.mjs exists, has zero external deps, passes node --check, and exits 0 with --skip-skills-ref", () => {
  assert.ok(fs.existsSync(VERIFY_REPO_SCRIPT), `Expected ${VERIFY_REPO_SCRIPT} to exist`);
  const syn = runCmd(process.execPath, ["--check", VERIFY_REPO_SCRIPT]);
  assert.equal(syn.status, 0, formatCmdDiag(syn, "node --check scripts/verify-repo.mjs"));

  const src = fs.readFileSync(VERIFY_REPO_SCRIPT, "utf8");
  const importRe =
    /(?:^\s*import\s+(?:[^'"\n]+\s+from\s+)?|^\s*export\s+[^'"\n]+\s+from\s+|\bimport\s*\(\s*)["']([^"']+)["']/gm;
  for (const m of src.matchAll(importRe)) {
    const spec = m[1];
    assert.ok(
      spec.startsWith("node:") || spec.startsWith("./") || spec.startsWith("../"),
      `verify-repo.mjs must not import external package "${spec}"`,
    );
  }

  const runRes = runNode(VERIFY_REPO_SCRIPT, ["--skip-skills-ref"], { timeout: 90_000 });
  assert.equal(
    runRes.status,
    0,
    formatCmdDiag(runRes, "node scripts/verify-repo.mjs --skip-skills-ref"),
  );
});
