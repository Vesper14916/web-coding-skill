import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  REPO_ROOT,
  formatCmdDiag,
  makeTempDir,
  parseJsonStrict,
  runCmd,
  runNode,
} from "../helpers/e2e-env.mjs";
import { copyRepoToTemp, mountGuardPushHook, mountPrePushHook } from "../helpers/fixtures.mjs";
import { runMainGuardScript } from "../helpers/main-guard-harness.mjs";

const WORKFLOWS_DIR = path.join(REPO_ROOT, ".github/workflows");
const TEMPLATES_DIR = path.join(REPO_ROOT, "skills/web-coding/assets/templates");
const WC_CHECK_SCRIPT = path.join(REPO_ROOT, "skills/web-coding/scripts/wc-check.mjs");
const CHECK_STATE_SCRIPT = path.join(REPO_ROOT, "skills/web-coding/scripts/check-state.mjs");
const VERIFY_REPO_SCRIPT = path.join(REPO_ROOT, "scripts/verify-repo.mjs");
const EVAL_BUILDER_SCRIPT = path.join(REPO_ROOT, "evals/build-plugin-evals.mjs");

// ============================================================================
// F10 Boundaries (5 tests)
// ============================================================================

test("T2-F10-1 [F10] [M3] zero mutable @vN/@main/@master action tags exist anywhere in .github/workflows/*.yml", () => {
  const wfFiles = fs
    .readdirSync(WORKFLOWS_DIR)
    .filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"));
  assert.ok(wfFiles.length >= 2, "Expected workflow files in .github/workflows/");
  const offenders = [];
  for (const wf of wfFiles) {
    const text = fs.readFileSync(path.join(WORKFLOWS_DIR, wf), "utf8");
    for (const m of text.matchAll(/^\s*(?:-\s*)?uses:\s*([^\s#]+)/gm)) {
      const ref = m[1];
      if (/@(?:v\d[^\s]*|main|master|latest)$/.test(ref)) {
        offenders.push(`${wf}: ${ref}`);
      }
    }
  }
  assert.deepEqual(offenders, [], `Mutable workflow tags found:\n  - ${offenders.join("\n  - ")}`);
});

test("T2-F10-2 [F10] [M3] zero pull_request_target or untrusted github.event.* shell interpolations in .github/workflows/", () => {
  const wfFiles = fs
    .readdirSync(WORKFLOWS_DIR)
    .filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"));
  for (const wf of wfFiles) {
    const text = fs.readFileSync(path.join(WORKFLOWS_DIR, wf), "utf8");
    assert.doesNotMatch(text, /\bpull_request_target\b/, `${wf} must not use pull_request_target`);
    assert.doesNotMatch(
      text,
      /\$\{\{\s*github\.event\.(?:issue|pull_request|comment|head_commit)\.(?:title|body|message)/,
      `${wf} must not interpolate untrusted github.event.* strings in run blocks`,
    );
  }
});

test("T2-F10-3 [F10] [M3] wc-check.mjs workflow security rules pass on repo .github/workflows/", () => {
  const res = runNode(WC_CHECK_SCRIPT, [
    "--root",
    REPO_ROOT,
    "--only",
    "no-pull-request-target,workflow-run-injection,workflow-permissions,workflow-timeouts,ci-npm-ci",
    "--json",
  ]);
  assert.equal(res.status, 0, formatCmdDiag(res, "wc-check workflow security checks on repo"));
  const data = parseJsonStrict(res.stdout, "wc-check repo workflows");
  assert.equal(data.ok, true);
});

test("T2-F10-4 [F10] [M3] ci.yml.tmpl contains zero legacy .claude/skills/ or pipx references", () => {
  const text = fs.readFileSync(path.join(TEMPLATES_DIR, "ci.yml.tmpl"), "utf8");
  assert.doesNotMatch(text, /\.claude\/skills\//, "ci.yml.tmpl must not reference legacy .claude/skills/");
  assert.doesNotMatch(text, /\bpipx\b/, "ci.yml.tmpl must not reference legacy pipx");
});

test("T2-F10-5 [F10] [M3] e2e/e2e-ci.yml.tmpl sets defaults.run.shell: bash and pins every uses: action to a 40-char SHA", () => {
  const text = fs.readFileSync(path.join(TEMPLATES_DIR, "e2e/e2e-ci.yml.tmpl"), "utf8");
  assert.match(text, /defaults:\s*\n\s+run:\s*\n\s+shell:\s*bash/);
  const unpinned = [...text.matchAll(/^\s*(?:-\s*)?uses:\s*([^\s#]+)/gm)]
    .map((m) => m[1])
    .filter((ref) => !ref.startsWith("./") && !/@[0-9a-f]{40}$/.test(ref));
  assert.deepEqual(unpinned, [], `Unpinned actions in e2e-ci.yml.tmpl: ${unpinned.join(", ")}`);
});

// ============================================================================
// F11 Boundaries (5 tests)
// ============================================================================

test("T2-F11-1 [F11] [M3] guard-push bypasses #1 and #2 (--repo=origin and --repo origin) are blocked with exit 2", (t) => {
  const { dir, hookPath, gitEnv } = mountGuardPushHook(t, { branch: "feat/demo" });
  for (const cmd of [
    "git push --repo=origin main",
    "git push --repo origin main",
    "git push --repo=upstream HEAD:main",
  ]) {
    const res = runCmd("bash", [hookPath], {
      cwd: dir,
      env: gitEnv,
      input: JSON.stringify({ tool_name: "Bash", cwd: dir, tool_input: { command: cmd } }),
    });
    assert.equal(res.status, 2, formatCmdDiag(res, `Bypass command must be blocked (exit 2): ${cmd}`));
  }
});

test("T2-F11-2 [F11] [M3] guard-push bypass #3 (attached -C<dir> without space) is blocked with exit 2", (t) => {
  const { dir, hookPath, gitEnv } = mountGuardPushHook(t, { branch: "feat/demo" });
  for (const cmd of [
    `git -C${dir} push origin main`,
    "git -C. push --force origin feat/demo",
  ]) {
    const res = runCmd("bash", [hookPath], {
      cwd: dir,
      env: gitEnv,
      input: JSON.stringify({ tool_name: "Bash", cwd: dir, tool_input: { command: cmd } }),
    });
    assert.equal(res.status, 2, formatCmdDiag(res, `Attached -C bypass must be blocked (exit 2): ${cmd}`));
  }
});

test("T2-F11-3 [F11] [M3] guard-push bypass #4 (attached -c<k=v> without space) is blocked with exit 2", (t) => {
  const { dir, hookPath, gitEnv } = mountGuardPushHook(t, { branch: "feat/demo" });
  for (const cmd of [
    "git -cpush.default=matching push origin main",
    "git -cuser.name=x push origin HEAD:refs/heads/main",
  ]) {
    const res = runCmd("bash", [hookPath], {
      cwd: dir,
      env: gitEnv,
      input: JSON.stringify({ tool_name: "Bash", cwd: dir, tool_input: { command: cmd } }),
    });
    assert.equal(res.status, 2, formatCmdDiag(res, `Attached -c bypass must be blocked (exit 2): ${cmd}`));
  }
});

test("T2-F11-4 [F11] [M3] guard-push bypass #5 (--git-dir and --work-tree) is blocked with exit 2", (t) => {
  const { dir, hookPath, gitEnv } = mountGuardPushHook(t, { branch: "feat/demo" });
  for (const cmd of [
    `git --git-dir=${dir}/.git push origin main`,
    `git --git-dir ${dir}/.git push origin main`,
    `git --work-tree=${dir} --git-dir=${dir}/.git push origin main`,
  ]) {
    const res = runCmd("bash", [hookPath], {
      cwd: dir,
      env: gitEnv,
      input: JSON.stringify({ tool_name: "Bash", cwd: dir, tool_input: { command: cmd } }),
    });
    assert.equal(res.status, 2, formatCmdDiag(res, `--git-dir/--work-tree bypass must be blocked (exit 2): ${cmd}`));
  }
});

test("T2-F11-5 [F11] [M3] protocol edge cases (malformed JSON, Read tool, safe pushes) and githooks/pre-push.tmpl ref edge cases", (t) => {
  const { dir, hookPath, gitEnv } = mountGuardPushHook(t, { branch: "feat/safe" });

  // Non-Bash tool must pass (exit 0)
  const readRes = runCmd("bash", [hookPath], {
    cwd: dir,
    env: gitEnv,
    input: JSON.stringify({ tool_name: "Read", tool_input: { file_path: "git push origin main" } }),
  });
  assert.equal(readRes.status, 0, formatCmdDiag(readRes, "Read tool must exit 0"));

  // Malformed/empty JSON must not crash with bash/node stack trace
  for (const raw of ["", "not-json", "{}"]) {
    const res = runCmd("bash", [hookPath], { cwd: dir, env: gitEnv, input: raw });
    assert.ok(
      res.status === 0 || res.status === 2,
      formatCmdDiag(res, `Malformed/empty input "${raw}" must exit cleanly (0 or 2)`),
    );
    assert.doesNotMatch(res.stderr, /SyntaxError|ReferenceError|TypeError/);
  }

  // Safe feature/tag pushes allowed
  for (const safeCmd of [
    "git push origin feat/safe",
    "git push -u origin fix/bug-123",
    "git push origin v1.0.0",
  ]) {
    const res = runCmd("bash", [hookPath], {
      cwd: dir,
      env: gitEnv,
      input: JSON.stringify({ tool_name: "Bash", cwd: dir, tool_input: { command: safeCmd } }),
    });
    assert.equal(res.status, 0, formatCmdDiag(res, `Safe command must exit 0: ${safeCmd}`));
  }

  // Agent-neutral pre-push.tmpl edge cases
  const pp = mountPrePushHook(t, { initGit: true, branch: "feat/safe" });
  const a = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  const z = "0000000000000000000000000000000000000000";

  // Seed two divergent commits so non-ff check can use real commits
  fs.writeFileSync(path.join(pp.dir, "a.txt"), "1\n");
  runCmd("git", ["add", "a.txt"], { cwd: pp.dir, env: pp.gitEnv });
  runCmd("git", ["commit", "-m", "c1"], { cwd: pp.dir, env: pp.gitEnv });
  const c1 = runCmd("git", ["rev-parse", "HEAD"], { cwd: pp.dir, env: pp.gitEnv }).stdout.trim();
  fs.writeFileSync(path.join(pp.dir, "a.txt"), "2\n");
  runCmd("git", ["add", "a.txt"], { cwd: pp.dir, env: pp.gitEnv });
  runCmd("git", ["commit", "-m", "c2"], { cwd: pp.dir, env: pp.gitEnv });
  const c2 = runCmd("git", ["rev-parse", "HEAD"], { cwd: pp.dir, env: pp.gitEnv }).stdout.trim();

  // Blocked: main, master, delete main, non-ff rollback (c1 pushing over descendant c2)
  for (const [label, line] of [
    ["push main", `refs/heads/main ${c2} refs/heads/main ${c1}\n`],
    ["push master", `refs/heads/master ${c2} refs/heads/master ${c1}\n`],
    ["delete main", `(delete) ${z} refs/heads/main ${c2}\n`],
    ["non-ff force push", `refs/heads/feat/safe ${c1} refs/heads/feat/safe ${c2}\n`],
  ]) {
    const r = runCmd(pp.hookPath, ["origin", "https://example.invalid/repo.git"], {
      cwd: pp.dir,
      env: pp.gitEnv,
      input: line,
    });
    assert.notEqual(r.status, 0, formatCmdDiag(r, `pre-push.tmpl must block ${label}`));
  }

  // Allowed: fast-forward feature branch push (c2 pushing over ancestor c1)
  const okFf = runCmd(pp.hookPath, ["origin", "https://example.invalid/repo.git"], {
    cwd: pp.dir,
    env: pp.gitEnv,
    input: `refs/heads/feat/safe ${c2} refs/heads/feat/safe ${c1}\n`,
  });
  assert.equal(okFf.status, 0, formatCmdDiag(okFf, `pre-push.tmpl must allow ff feature push (${a.slice(0, 7)})`));
});

// ============================================================================
// F12 Boundaries (5 tests)
// ============================================================================

const MAIN_GUARD_FILES = [
  ".github/workflows/main-guard.yml",
  "skills/web-coding/assets/templates/main-guard.yml.tmpl",
];

test("T2-F12-1 [F12] [M3] PR merged to dev (not main) MUST FAIL on both main-guard.yml and main-guard.yml.tmpl", async () => {
  for (const wf of MAIN_GUARD_FILES) {
    const res = await runMainGuardScript(wf, {
      context: { ref: "refs/heads/main" },
      prs: [
        {
          number: 55,
          merged_at: "2026-12-11T10:00:00Z",
          base: { ref: "dev" },
        },
      ],
    });
    assert.equal(
      res.failed,
      true,
      `${wf}: PR merged to 'dev' (not 'main') MUST fail main-guard (base.ref check)`,
    );
  }
});

test("T2-F12-2 [F12] [M3] force-push (forced: true) MUST FAIL even when commit has a merged PR to main", async () => {
  for (const wf of MAIN_GUARD_FILES) {
    const res = await runMainGuardScript(wf, {
      context: { payload: { forced: true } },
      prs: [
        {
          number: 42,
          merged_at: "2026-12-11T10:00:00Z",
          base: { ref: "main" },
        },
      ],
    });
    assert.equal(res.failed, true, `${wf}: forced push must fail`);
    assert.match(res.failedMessages.join("\n"), /force/i);
  }
});

test("T2-F12-3 [F12] [M3] initial root commit (parents: []) MUST PASS with notice", async () => {
  for (const wf of MAIN_GUARD_FILES) {
    const res = await runMainGuardScript(wf, {
      commit: { parents: [] },
      prs: [],
    });
    assert.equal(
      res.failed,
      false,
      `${wf}: root commit must be exempt, got: ${res.failedMessages.join("; ")}`,
    );
    assert.ok(res.notices.length > 0, `${wf}: root commit should emit core.notice`);
  }
});

test("T2-F12-4 [F12] [M3] ALLOW_DATA_PUSH=1 passes data/-only push and FAILS mixed files, previous_filename outside data/, and zero before SHA", async () => {
  for (const wf of MAIN_GUARD_FILES) {
    const okData = await runMainGuardScript(wf, {
      env: { ALLOW_DATA_PUSH: "1" },
      prs: [],
      compareFiles: [{ filename: "data/content.json" }],
    });
    assert.equal(okData.failed, false, `${wf}: data/-only push with ALLOW_DATA_PUSH=1 must pass`);

    const badMixed = await runMainGuardScript(wf, {
      env: { ALLOW_DATA_PUSH: "1" },
      prs: [],
      compareFiles: [{ filename: "data/content.json" }, { filename: "src/app/page.tsx" }],
    });
    assert.equal(badMixed.failed, true, `${wf}: mixed files must fail ALLOW_DATA_PUSH`);

    const badRename = await runMainGuardScript(wf, {
      env: { ALLOW_DATA_PUSH: "1" },
      prs: [],
      compareFiles: [{ filename: "data/a.json", previous_filename: "src/a.json" }],
    });
    assert.equal(badRename.failed, true, `${wf}: rename from outside data/ must fail ALLOW_DATA_PUSH`);

    const badZero = await runMainGuardScript(wf, {
      env: { ALLOW_DATA_PUSH: "1" },
      context: { payload: { before: "0000000000000000000000000000000000000000" } },
      prs: [],
      compareFiles: [{ filename: "data/content.json" }],
    });
    assert.equal(badZero.failed, true, `${wf}: zero before SHA must fail ALLOW_DATA_PUSH`);
  }
});

test("T2-F12-5 [F12] [M3] >30 PRs pagination passes, retry on attempt 2 passes, and unmerged PR fails mentioning #number", async () => {
  const manyPrs = Array.from({ length: 35 }, (_, idx) => ({
    number: idx + 1,
    merged_at: null,
    base: { ref: "main" },
  }));
  manyPrs.push({
    number: 99,
    merged_at: "2026-12-11T12:00:00Z",
    base: { ref: "main" },
  });

  for (const wf of MAIN_GUARD_FILES) {
    const pageRes = await runMainGuardScript(wf, { prs: manyPrs });
    assert.equal(
      pageRes.failed,
      false,
      `${wf}: merged PR #99 at index 35 (>30 PRs) MUST pass via per_page: 100 or pagination`,
    );

    const retryRes = await runMainGuardScript(wf, {
      prAttempts: [
        [],
        [{ number: 77, merged_at: "2026-12-11T12:00:00Z", base: { ref: "main" } }],
      ],
    });
    assert.equal(retryRes.failed, false, `${wf}: retry on attempt 2 must recover and pass`);

    const openRes = await runMainGuardScript(wf, {
      prs: [{ number: 88, merged_at: null, base: { ref: "main" } }],
    });
    assert.equal(openRes.failed, true, `${wf}: unmerged open PR must fail`);
    assert.match(openRes.failedMessages.join("\n"), /#88/, `${wf}: failure message must cite unmerged #88`);
  }
});

// ============================================================================
// F13 Boundaries (5 tests)
// ============================================================================

test("T2-F13-1 [F13] [M3] check-state.mjs on nonexistent path exits 1 with ok: false and non-empty problems", () => {
  const res = runNode(CHECK_STATE_SCRIPT, ["/nonexistent/wcs-e2e-missing-dir"]);
  assert.equal(res.status, 1, formatCmdDiag(res, "check-state.mjs on missing dir must exit 1"));
  const data = parseJsonStrict(res.stdout, "check-state.mjs missing dir");
  assert.equal(data.ok, false);
  assert.ok(Array.isArray(data.problems) && data.problems.length > 0);
});

test("T2-F13-2 [F13] [M3] check-state.mjs on malformed/missing-frontmatter state.md exits 1", (t) => {
  const tmp = makeTempDir(t, "wcs-t2-f13-2-");
  fs.mkdirSync(path.join(tmp, ".web-coding"), { recursive: true });
  fs.writeFileSync(path.join(tmp, ".web-coding/state.md"), "# No frontmatter here\n");

  const res = runNode(CHECK_STATE_SCRIPT, [tmp]);
  assert.equal(res.status, 1, formatCmdDiag(res, "malformed state.md must exit 1"));
  const data = parseJsonStrict(res.stdout, "malformed state.md");
  assert.equal(data.ok, false);
  assert.ok(data.problems.length > 0);
});

test("T2-F13-3 [F13] [M3] check-state.mjs with unknown CLI flag exits 2", () => {
  const res = runNode(CHECK_STATE_SCRIPT, ["--totally-unknown-flag"]);
  assert.equal(res.status, 2, formatCmdDiag(res, "unknown flag on check-state.mjs must exit 2"));
});

test("T2-F13-4 [F13] [M3] verify-repo.mjs fails (non-zero) on temp repo with drifted reviewer.md", (t) => {
  assert.ok(fs.existsSync(VERIFY_REPO_SCRIPT), "Expected scripts/verify-repo.mjs to exist");
  const tmpRepo = copyRepoToTemp(t, { prefix: "wcs-t2-f13-4-" });

  // Drift reviewer.md in temp repo copy
  fs.appendFileSync(
    path.join(tmpRepo, "plugins/web-coding/agents/reviewer.md"),
    "\n<!-- planted drift -->\n",
  );

  const res = runCmd(
    process.execPath,
    [path.join(tmpRepo, "scripts/verify-repo.mjs"), "--skip-skills-ref"],
    { cwd: tmpRepo, timeout: 90_000 },
  );
  assert.notEqual(
    res.status,
    0,
    formatCmdDiag(res, "verify-repo.mjs must fail when plugins/web-coding/agents/reviewer.md is drifted"),
  );
});

test("T2-F13-5 [F13] [M3] evals/build-plugin-evals.mjs handles empty and multi-item traits without dropping them", (t) => {
  const tmpRepo = copyRepoToTemp(t, { prefix: "wcs-t2-f13-5-" });
  const casesPath = path.join(tmpRepo, "evals/routing-cases.json");
  const sampleCases = {
    cases: [
      {
        id: "rc-empty-traits",
        prompt: "Build a personal portfolio site",
        expect: { category: "showcase", persistence: "L1", traits: [] },
      },
      {
        id: "rc-multi-traits",
        prompt: "Build a paid multi-user SaaS with AI",
        expect: { category: "ai-app", persistence: "L3", traits: ["auth", "payments", "ai"] },
      },
    ],
  };
  fs.writeFileSync(casesPath, JSON.stringify(sampleCases, null, 2));

  const res = runCmd(process.execPath, [path.join(tmpRepo, "evals/build-plugin-evals.mjs")], {
    cwd: tmpRepo,
  });
  assert.equal(res.status, 0, formatCmdDiag(res, "evals/build-plugin-evals.mjs with traits cases"));

  const outPath = path.join(tmpRepo, "plugins/web-coding/evals/evals.json");
  assert.ok(fs.existsSync(outPath), "Expected generated plugins/web-coding/evals/evals.json");
  const outText = fs.readFileSync(outPath, "utf8");
  assert.match(outText, /auth/, "Generated evals must retain 'auth' trait");
  assert.match(outText, /payments/, "Generated evals must retain 'payments' trait");
  assert.match(outText, /ai/, "Generated evals must retain 'ai' trait");
  assert.ok(fs.existsSync(EVAL_BUILDER_SCRIPT));
});
