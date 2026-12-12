#!/usr/bin/env node
// test-guard-push.mjs: tests for guard-push-core.mjs, guard-push.sh.tmpl (Claude PreToolUse),
// and githooks/pre-push.tmpl (agent-neutral Git pre-push hook).
// Node >= 20, standard library only; needs bash and git. Usage: node scripts/test-guard-push.mjs
// Builds throwaway git repositories in the OS temp directory, tests block/allow cases,
// bypass regressions, fail-closed modes, real git push with core.hooksPath, and ESM exports.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_PROTECTED_BRANCHES,
  evaluateClaudeHookPayload,
  evaluateGitCommand,
  evaluatePrePushRefs,
  formatPrePushBlockMessage,
  lexShellCommand,
  parseProtectedBranches,
} from "./guard-push-core.mjs";

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(
    "Usage: node scripts/test-guard-push.mjs\nRuns guard-push-core, Claude PreToolUse hook, and Git pre-push hook tests; exit 1 on any failure.",
  );
  process.exit(0);
}

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const HOOK = path.resolve(SCRIPT_DIR, "..", "assets", "templates", "guard-push.sh.tmpl");
const PRE_PUSH_TMPL = path.resolve(SCRIPT_DIR, "..", "assets", "templates", "githooks", "pre-push.tmpl");
const CORE_SCRIPT = path.resolve(SCRIPT_DIR, "guard-push-core.mjs");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wc-guard-"));
let fail = 0;
let total = 0;

function check(ok, label, detail = "") {
  total++;
  if (!ok) fail++;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${ok || !detail ? "" : `\n     ${detail}`}`);
}

try {
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: path.join(tmp, "gitconfig"),
    GIT_CONFIG_NOSYSTEM: "1",
    HOME: tmp,
  };
  delete env.GIT_DIR;
  delete env.GIT_WORK_TREE;
  delete env.CLAUDE_PROJECT_DIR;
  delete env.WC_GUARD_CORE;
  delete env.WC_PROTECTED_BRANCHES;
  delete env.WC_GUARD_PROTECTED;

  fs.writeFileSync(env.GIT_CONFIG_GLOBAL, "[user]\n\tname = t\n\temail = t@example.com\n[init]\n\tdefaultBranch = main\n");
  const git = (cwd, ...args) => execFileSync("git", args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] }).toString();

  // origin.git (bare) with main; "onmain" checked out on main; "onfeat" on feature tracking
  // origin/feature; "upstream" on branch work whose upstream is origin/main (push.default=upstream).
  const bare = path.join(tmp, "origin.git");
  git(tmp, "init", "-q", "--bare", bare);
  const onmain = path.join(tmp, "onmain");
  git(tmp, "clone", "-q", bare, onmain);
  fs.writeFileSync(path.join(onmain, "a.txt"), "a\n");
  git(onmain, "add", ".");
  git(onmain, "commit", "-q", "-m", "init");
  git(onmain, "push", "-q", "origin", "main");
  const onfeat = path.join(tmp, "onfeat");
  git(tmp, "clone", "-q", bare, onfeat);
  git(onfeat, "checkout", "-q", "-b", "feature");
  git(onfeat, "push", "-q", "-u", "origin", "feature");
  // Add a custom remote with remote.custom.push = HEAD:main for --repo=custom regression
  git(onfeat, "remote", "add", "custom", bare);
  git(onfeat, "config", "remote.custom.push", "HEAD:main");
  const upstream = path.join(tmp, "upstream");
  git(tmp, "clone", "-q", bare, upstream);
  git(upstream, "checkout", "-q", "-b", "work", "--track", "origin/main");
  git(upstream, "config", "push.default", "upstream");
  const matching = path.join(tmp, "matching");
  git(tmp, "clone", "-q", bare, matching);
  git(matching, "checkout", "-q", "-b", "feature2");
  git(matching, "config", "push.default", "matching");
  const sub = path.join(onfeat, "sub");
  fs.mkdirSync(sub);
  const plain = path.join(tmp, "plain");
  fs.mkdirSync(plain);

  const B = "block";
  const A = "allow";

  // Section 1: All 57 original command cases (preserved verbatim)
  const cases = [
    // [expected, cwd, command, note]
    [B, onmain, "git push", "bare push on main"],
    [B, onmain, "git push origin", "remote only, on main"],
    [B, onmain, "git push -u origin HEAD", "HEAD while on main"],
    [B, onfeat, "git push origin main", "explicit main"],
    [B, onfeat, "git push origin master", "explicit master"],
    [B, onfeat, "git push origin HEAD:main", "HEAD:main"],
    [B, onfeat, "git push origin feature:refs/heads/main", "refs/heads/main"],
    [B, onfeat, "git push origin +feature", "+refspec"],
    [B, onfeat, "git push --force origin feature", "--force"],
    [B, onfeat, "git push -f", "-f"],
    [B, onfeat, "git push -uf origin feature", "combined short flags with f"],
    [B, onfeat, "git push --force-with-lease origin feature", "--force-with-lease"],
    [B, onfeat, "git push --force-with-lease=feature:abc123 origin feature", "--force-with-lease=..."],
    [B, onfeat, "git push --force-if-includes origin feature", "--force-if-includes"],
    [B, onfeat, "git push --mirror origin", "--mirror"],
    [B, onfeat, "git push --all origin", "--all"],
    [B, onfeat, "git push origin --delete main", "--delete main"],
    [B, onfeat, "git push origin :main", ":main"],
    [B, onfeat, "git push origin 'refs/heads/*:refs/heads/*'", "glob refspec"],
    [B, onfeat, "npm run check && git push origin main", "after &&"],
    [B, onfeat, "echo ok; git push origin main", "after ;"],
    [B, onfeat, "true || git push origin HEAD:main", "after ||"],
    [B, onfeat, "(git push origin main)", "subshell"],
    [B, onfeat, "echo $(git push origin main)", "command substitution"],
    [B, onfeat, "echo `git push origin main`", "backticks"],
    [B, onfeat, "bash -c 'git push origin main'", "bash -c"],
    [B, onfeat, 'sh -c "git fetch && git push -f"', "sh -c with force"],
    [B, onfeat, `git -C ${onmain} push`, "git -C into a repo on main"],
    [B, onfeat, `cd ${onmain} && git push`, "cd into a repo on main"],
    [B, onfeat, "GIT_TRACE=1 git push origin main", "env assignment prefix"],
    [B, onfeat, "env FOO=1 git push origin main", "env wrapper"],
    [B, onfeat, "/usr/bin/git push origin main", "absolute git path"],
    [B, onfeat, "git -c color.ui=never push origin main", "git -c option"],
    [B, onfeat, "git push origin $BRANCH", "variable target"],
    [B, upstream, "git push", "branch whose push destination is origin/main"],
    [B, matching, "git push", "push.default=matching"],
    [B, plain, "git push", "bare push outside a repository (branch unknown)"],
    [B, onfeat, "git push origin feature\ngit push origin main", "second line"],
    [B, onfeat, "git push origin feature | cat; git push --force", "pipe then force"],
    [A, onfeat, "git push", "bare push on feature"],
    [A, onfeat, "git push -u origin feature", "explicit feature"],
    [A, onfeat, "git push origin HEAD", "HEAD on feature"],
    [A, onfeat, "git push origin feature:feature", "src:dst feature"],
    [A, onfeat, "git push origin --delete old-branch", "delete another branch"],
    [A, onfeat, "git push origin v1.0.0", "tag"],
    [A, onfeat, "git push origin tag v1.0.0", "tag keyword"],
    [A, onfeat, "git push --tags origin", "--tags"],
    [A, onfeat, `cd ${sub} && git push`, "cd into a subdirectory of a feature repo"],
    [A, onmain, "git status && git log --oneline -3", "unrelated git commands on main"],
    [A, onmain, "git checkout -b fix && git push -u origin fix", "new branch then push (branch read before checkout is main, but target is explicit)"],
    [A, onfeat, "echo 'git push origin main'", "quoted text, not a command"],
    [A, onfeat, "grep -r 'push --force' docs || true", "grep for the words"],
    [A, onfeat, "cat <<'EOF' > notes.md\ngit push origin main\nEOF", "heredoc body"],
    [A, onfeat, "npm test # git push origin main", "comment"],
    [A, onfeat, "git pull --rebase origin main", "pull from main"],
    [A, onfeat, "git fetch origin main && git merge origin/main", "fetch and merge main"],
    [A, onfeat, "ls -la", "unrelated"],

    // Section 2: Bypass regressions (B1-B10)
    // B1: --repo=...
    [B, onfeat, "git push --repo=origin main", "B1: --repo=origin main"],
    [B, onfeat, "git push --repo=https://example.com/r.git main", "B1: --repo=<url> main"],
    [B, onfeat, "git push --repo=origin HEAD:main", "B1: --repo=origin HEAD:main"],
    [B, onfeat, "git push --repo=origin +feature", "B1: --repo=origin +feature"],
    [B, onmain, "git push --repo=origin", "B1: --repo=origin bare on main"],
    [B, onmain, "git push --repo=origin origin", "B1: --repo=origin origin on main"],
    [B, onfeat, "git push --repo=custom", "B1: --repo=custom with remote.custom.push=HEAD:main"],
    [B, onfeat, "git push --repo=$R", "B1: --repo=$R dynamic"],
    [A, onfeat, "git push --repo=origin feature", "B1 allow: --repo=origin feature"],
    [A, onfeat, "git push --repo=origin", "B1 allow: --repo=origin bare on feature"],

    // B2: --repo <val>
    [B, onfeat, "git push --repo origin main", "B2: --repo origin main"],
    [B, onfeat, "git push --repo origin master", "B2: --repo origin master"],
    [B, onfeat, "git push --repo origin HEAD:refs/heads/main", "B2: --repo origin HEAD:refs/heads/main"],
    [B, onmain, "git push --repo origin", "B2: --repo origin bare on main"],
    [A, onfeat, "git push --repo origin feature", "B2 allow: --repo origin feature"],

    // B3: attached -C<dir>
    [B, onfeat, `git -C${onmain} push`, "B3: attached -C<onmain> push"],
    [B, onfeat, `git -C${onmain} push origin`, "B3: attached -C<onmain> push origin"],
    [B, onfeat, `git -C${onmain} push origin HEAD`, "B3: attached -C<onmain> push origin HEAD"],
    [A, onmain, `git -C${onfeat} push`, "B3 allow: attached -C<onfeat> push"],

    // B4: attached -c<k=v> and config overrides
    [B, onfeat, "git -cpush.default=matching push", "B4: attached -cpush.default=matching"],
    [B, onfeat, "git -cremote.origin.push=HEAD:main push", "B4: attached -cremote.origin.push=HEAD:main"],
    [B, onfeat, "git -c remote.origin.push=HEAD:main push", "B4: separate -c remote.origin.push=HEAD:main"],
    [B, onfeat, "git -c Push.Default=matching push", "B4: case-insensitive Push.Default=matching"],
    [B, onfeat, "git -c push.default=simple -c push.default=matching push", "B4: last-wins -c push.default=matching"],
    [A, onfeat, "git -ccolor.ui=never push origin feature", "B4 allow: attached -ccolor.ui=never"],

    // B5: --git-dir & GIT_DIR
    [B, onfeat, `git --git-dir ${onmain}/.git push`, "B5: --git-dir <onmain/.git> push"],
    [B, onfeat, `git --git-dir=${onmain}/.git push`, "B5: --git-dir=<onmain/.git> push"],
    [B, onfeat, `git --git-dir=${onmain}/.git push origin HEAD`, "B5: --git-dir=<onmain/.git> push origin HEAD"],
    [B, onfeat, "git --git-dir=$D push", "B5: dynamic --git-dir=$D push"],
    [A, onmain, `git --git-dir=${onfeat}/.git push`, "B5 allow: --git-dir=<onfeat/.git> push"],

    // B6: matching colon refspec
    [B, onfeat, "git push origin :", "B6: matching colon refspec"],

    // B7: abbreviated long git push options
    [B, onfeat, "git push --mir origin", "B7: --mir (mirror)"],
    [B, onfeat, "git push --al origin", "B7: --al (all)"],
    [B, onfeat, "git push --br origin", "B7: --br (branches)"],
    [B, onfeat, "git push --pru origin", "B7: --pru (prune)"],
    [B, onfeat, "git push --del origin main", "B7: --del main"],
    [B, onfeat, "git push --force-w origin feature", "B7: --force-w (force-with-lease)"],
    [B, onfeat, "git push --rep=origin main", "B7: --rep=origin main"],
    [B, onfeat, "git push --delete origin main", "B7: --delete origin main"],
    [B, onfeat, "git push -d origin main", "B7: -d origin main"],

    // B8: GIT_DIR / env / export / env -C
    [B, onfeat, `GIT_DIR=${onmain}/.git git push`, "B8: GIT_DIR prefix"],
    [B, onfeat, `env GIT_DIR=${onmain}/.git git push`, "B8: env GIT_DIR"],
    [B, onfeat, `export GIT_DIR=${onmain}/.git && git push`, "B8: export GIT_DIR"],
    [B, onfeat, `env -C ${onmain} git push`, "B8: env -C <onmain>"],

    // B9: dynamic var in double-quoted sh -c
    [B, onfeat, 'sh -c "git push origin $BRANCH"', "B9: sh -c with $BRANCH"],
    [A, onfeat, 'sh -c "echo $HOME"', "B9 allow: non-push sh -c with $HOME"],

    // B10: slash normalization
    [B, onfeat, "git push origin HEAD:refs/heads//main", "B10: duplicate slashes refs/heads//main"],
  ];

  function runHook(cwd, command, extraEnv = {}, hookPath = HOOK) {
    const input = JSON.stringify({
      session_id: "t",
      cwd,
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
      tool_input: { command, description: "test" },
    });
    return spawnSync("bash", [hookPath], {
      input,
      env: { ...env, ...extraEnv },
      encoding: "utf8",
      cwd: tmp,
    });
  }

  for (const [want, cwd, command, note] of cases) {
    const r = runHook(cwd, command);
    const got = r.status === 2 ? B : r.status === 0 ? A : `exit ${r.status}`;
    check(got === want, `${want.padEnd(5)} ${note}`, `got ${got}; command: ${JSON.stringify(command)}\n     stderr: ${r.stderr.trim()}`);
  }

  // Non-Bash tools and malformed input are never blocked.
  const extra = [
    ["allow", JSON.stringify({ tool_name: "Read", tool_input: { file_path: "x" } })],
    ["allow", "not json"],
  ];
  for (const [want, input] of extra) {
    const r = spawnSync("bash", [HOOK], { input, env, encoding: "utf8", cwd: tmp });
    check(r.status === 0, `${want.padEnd(5)} input ${input.slice(0, 30)}`, `got exit ${r.status}; stderr: ${r.stderr.trim()}`);
  }

  // The block reason reaches stderr.
  {
    const r = runHook(onfeat, "git push origin main");
    check(
      r.status === 2 && /web-coding guard: blocked/.test(r.stderr) && /pull request/.test(r.stderr),
      "block reason is printed on stderr",
      `status=${r.status}, stderr=${r.stderr.trim()}`,
    );
  }

  // Section 3: Installed-project Claude PreToolUse layout & fail-closed tests
  {
    const proj = path.join(tmp, "installed-proj");
    fs.mkdirSync(path.join(proj, ".claude", "hooks"), { recursive: true });
    fs.mkdirSync(path.join(proj, ".agents", "skills", "web-coding", "scripts"), { recursive: true });
    const installedHook = path.join(proj, ".claude", "hooks", "guard-push.sh");
    const installedCore = path.join(proj, ".agents", "skills", "web-coding", "scripts", "guard-push-core.mjs");
    fs.copyFileSync(HOOK, installedHook);
    fs.chmodSync(installedHook, 0o755);
    fs.copyFileSync(CORE_SCRIPT, installedCore);
    fs.chmodSync(installedCore, 0o755);

    const rBlockWithEnv = runHook(onfeat, "git push --repo=origin main", { CLAUDE_PROJECT_DIR: proj }, installedHook);
    check(
      rBlockWithEnv.status === 2 && rBlockWithEnv.stderr.includes("web-coding guard: blocked"),
      "installed Claude hook blocks with CLAUDE_PROJECT_DIR",
      `status=${rBlockWithEnv.status}, stderr=${rBlockWithEnv.stderr.trim()}`,
    );

    const rAllowWithEnv = runHook(onfeat, "git push origin feature", { CLAUDE_PROJECT_DIR: proj }, installedHook);
    check(
      rAllowWithEnv.status === 0 && rAllowWithEnv.stderr === "",
      "installed Claude hook allows feature push with CLAUDE_PROJECT_DIR",
      `status=${rAllowWithEnv.status}, stderr=${rAllowWithEnv.stderr.trim()}`,
    );

    const rBlockNoEnv = runHook(onfeat, "git push origin main", {}, installedHook);
    check(
      rBlockNoEnv.status === 2 && rBlockNoEnv.stderr.includes("web-coding guard: blocked"),
      "installed Claude hook resolves core without CLAUDE_PROJECT_DIR",
      `status=${rBlockNoEnv.status}, stderr=${rBlockNoEnv.stderr.trim()}`,
    );

    const rFailClosedPush = runHook(onfeat, "git push origin feature", { WC_GUARD_CORE: "/nonexistent/core.mjs" }, installedHook);
    check(
      rFailClosedPush.status === 2 && rFailClosedPush.stderr.includes("guard-push-core.mjs not found"),
      "fail-closed blocks git push when WC_GUARD_CORE is missing",
      `status=${rFailClosedPush.status}, stderr=${rFailClosedPush.stderr.trim()}`,
    );

    const rFailClosedOther = runHook(onfeat, "ls -la", { WC_GUARD_CORE: "/nonexistent/core.mjs" }, installedHook);
    check(
      rFailClosedOther.status === 0,
      "fail-closed allows non-push command when WC_GUARD_CORE is missing",
      `status=${rFailClosedOther.status}, stderr=${rFailClosedOther.stderr.trim()}`,
    );

    const rCustomProt = runHook(onfeat, "git push origin release", { WC_PROTECTED_BRANCHES: "main release" }, installedHook);
    check(
      rCustomProt.status === 2 && rCustomProt.stderr.includes("release"),
      "custom WC_PROTECTED_BRANCHES blocks protected release branch",
      `status=${rCustomProt.status}, stderr=${rCustomProt.stderr.trim()}`,
    );
  }

  // Section 4: Git pre-push hook protocol tests (githooks/pre-push.tmpl) + real end-to-end git push
  {
    const ZERO = "0".repeat(40);
    const mainSha = git(onfeat, "rev-parse", "origin/main").trim();
    const featOldSha = git(onfeat, "rev-parse", "origin/feature").trim();
    fs.writeFileSync(path.join(onfeat, "b.txt"), "b\n");
    git(onfeat, "add", ".");
    git(onfeat, "commit", "-q", "-m", "feat commit");
    const featNewSha = git(onfeat, "rev-parse", "HEAD").trim();
    // Create an unrelated orphan/diverged commit SHA for non-fast-forward test
    git(onfeat, "checkout", "-q", "-b", "diverged", "origin/main");
    fs.writeFileSync(path.join(onfeat, "div.txt"), "d\n");
    git(onfeat, "add", ".");
    git(onfeat, "commit", "-q", "-m", "diverged");
    const divergedSha = git(onfeat, "rev-parse", "HEAD").trim();
    git(onfeat, "checkout", "-q", "feature");
    const missingSha = "deadbeef".repeat(5);

    const runPrePush = (stdinText, extraEnv = {}, hookPath = PRE_PUSH_TMPL, cwd = onfeat) =>
      spawnSync("bash", [hookPath, "origin", bare], {
        input: stdinText,
        env: { ...env, ...extraEnv },
        encoding: "utf8",
        cwd,
      });

    const prePushCases = [
      [0, "", "pre-push: empty stdin allows"],
      [1, `refs/heads/main ${featNewSha} refs/heads/main ${mainSha}\n`, "pre-push: blocks push to refs/heads/main"],
      [1, `refs/heads/master ${featNewSha} refs/heads/master ${ZERO}\n`, "pre-push: blocks push to refs/heads/master"],
      [1, `(delete) ${ZERO} refs/heads/main ${mainSha}\n`, "pre-push: blocks deleting refs/heads/main"],
      [0, `refs/heads/feature ${featNewSha} refs/heads/feature ${featOldSha}\n`, "pre-push: allows fast-forward feature push"],
      [0, `refs/heads/new-br ${featNewSha} refs/heads/new-br ${ZERO}\n`, "pre-push: allows creating new branch"],
      [0, `(delete) ${ZERO} refs/heads/old-br ${featOldSha}\n`, "pre-push: allows deleting non-protected branch"],
      [1, `refs/heads/feature ${divergedSha} refs/heads/feature ${featNewSha}\n`, "pre-push: blocks non-fast-forward force push to feature"],
      [1, `refs/heads/feature ${featNewSha} refs/heads/feature ${missingSha}\n`, "pre-push: blocks when remote_sha is missing locally"],
      [0, `refs/tags/v1.0.0 ${featNewSha} refs/tags/v1.0.0 ${ZERO}\n`, "pre-push: allows creating new tag"],
      [1, `refs/tags/v1.0.0 ${featNewSha} refs/tags/v1.0.0 ${mainSha}\n`, "pre-push: blocks overwriting existing tag"],
    ];

    for (const [wantCode, stdinText, note] of prePushCases) {
      const r = runPrePush(stdinText);
      check(r.status === wantCode, note, `want exit ${wantCode}, got ${r.status}; stderr: ${r.stderr.trim()}`);
    }

    // Pure-bash fallback (WC_GUARD_CORE missing)
    const fbEnv = { WC_GUARD_CORE: "/nonexistent/guard-push-core.mjs" };
    check(
      runPrePush(`refs/heads/main ${featNewSha} refs/heads/main ${mainSha}\n`, fbEnv).status === 1,
      "pre-push pure-bash fallback blocks main",
    );
    check(
      runPrePush(`refs/heads/feature ${divergedSha} refs/heads/feature ${featNewSha}\n`, fbEnv).status === 1,
      "pre-push pure-bash fallback blocks force push",
    );
    check(
      runPrePush(`refs/tags/v1.0.0 ${featNewSha} refs/tags/v1.0.0 ${mainSha}\n`, fbEnv).status === 1,
      "pre-push pure-bash fallback blocks tag overwrite",
    );
    check(
      runPrePush(`refs/heads/feature ${featNewSha} refs/heads/feature ${featOldSha}\n`, fbEnv).status === 0,
      "pre-push pure-bash fallback allows fast-forward feature push",
    );

    // Real end-to-end git push with core.hooksPath=.githooks
    const e2eBare = path.join(tmp, "e2e-origin.git");
    git(tmp, "init", "-q", "--bare", e2eBare);
    const e2eWork = path.join(tmp, "e2e-work");
    git(tmp, "clone", "-q", e2eBare, e2eWork);
    fs.writeFileSync(path.join(e2eWork, "README.md"), "init\n");
    git(e2eWork, "add", ".");
    git(e2eWork, "commit", "-q", "-m", "root");
    git(e2eWork, "push", "-q", "origin", "main");
    const remoteMainBefore = git(e2eBare, "rev-parse", "refs/heads/main").trim();

    // Install .githooks/pre-push and vendored core script in e2eWork
    fs.mkdirSync(path.join(e2eWork, ".githooks"), { recursive: true });
    fs.mkdirSync(path.join(e2eWork, ".agents", "skills", "web-coding", "scripts"), { recursive: true });
    fs.copyFileSync(PRE_PUSH_TMPL, path.join(e2eWork, ".githooks", "pre-push"));
    fs.chmodSync(path.join(e2eWork, ".githooks", "pre-push"), 0o755);
    fs.copyFileSync(CORE_SCRIPT, path.join(e2eWork, ".agents", "skills", "web-coding", "scripts", "guard-push-core.mjs"));
    fs.chmodSync(path.join(e2eWork, ".agents", "skills", "web-coding", "scripts", "guard-push-core.mjs"), 0o755);
    git(e2eWork, "config", "core.hooksPath", ".githooks");

    // 1. Real git push origin main -> rejected, remote main SHA unchanged
    fs.writeFileSync(path.join(e2eWork, "direct.txt"), "direct\n");
    git(e2eWork, "add", ".");
    git(e2eWork, "commit", "-q", "-m", "direct to main");
    const pushMain = spawnSync("git", ["push", "origin", "main"], { cwd: e2eWork, env, encoding: "utf8" });
    const remoteMainAfter = git(e2eBare, "rev-parse", "refs/heads/main").trim();
    check(
      pushMain.status !== 0 && remoteMainAfter === remoteMainBefore && pushMain.stderr.includes("web-coding pre-push guard"),
      "real git push origin main rejected with core.hooksPath=.githooks",
      `status=${pushMain.status}, before=${remoteMainBefore}, after=${remoteMainAfter}, stderr=${pushMain.stderr.trim()}`,
    );

    // 2. Real git push origin feature (fast-forward) -> succeeds
    git(e2eWork, "checkout", "-q", "-b", "feature");
    const pushFeat1 = spawnSync("git", ["push", "-u", "origin", "feature"], { cwd: e2eWork, env, encoding: "utf8" });
    check(pushFeat1.status === 0, "real git push -u origin feature (new branch) succeeds", pushFeat1.stderr.trim());
    fs.writeFileSync(path.join(e2eWork, "feat2.txt"), "2\n");
    git(e2eWork, "add", ".");
    git(e2eWork, "commit", "-q", "-m", "feat 2");
    const pushFeat2 = spawnSync("git", ["push", "origin", "feature"], { cwd: e2eWork, env, encoding: "utf8" });
    const remoteFeatBefore = git(e2eBare, "rev-parse", "refs/heads/feature").trim();
    check(pushFeat2.status === 0, "real git push origin feature (fast-forward) succeeds", pushFeat2.stderr.trim());

    // 3. Amend feature + real git push --force origin feature -> rejected, remote SHA unchanged
    fs.writeFileSync(path.join(e2eWork, "feat2.txt"), "2-amended\n");
    git(e2eWork, "add", ".");
    git(e2eWork, "commit", "-q", "--amend", "-m", "feat 2 amended");
    const pushForce = spawnSync("git", ["push", "--force", "origin", "feature"], { cwd: e2eWork, env, encoding: "utf8" });
    const remoteFeatAfter = git(e2eBare, "rev-parse", "refs/heads/feature").trim();
    check(
      pushForce.status !== 0 && remoteFeatAfter === remoteFeatBefore && pushForce.stderr.includes("force-push"),
      "real git push --force origin feature rejected with remote SHA unchanged",
      `status=${pushForce.status}, before=${remoteFeatBefore}, after=${remoteFeatAfter}, stderr=${pushForce.stderr.trim()}`,
    );

    // 4. Real git push origin --delete main -> rejected, remote main intact
    const pushDelMain = spawnSync("git", ["push", "origin", "--delete", "main"], { cwd: e2eWork, env, encoding: "utf8" });
    const remoteMainAfterDel = git(e2eBare, "rev-parse", "refs/heads/main").trim();
    check(
      pushDelMain.status !== 0 && remoteMainAfterDel === remoteMainBefore,
      "real git push origin --delete main rejected",
      `status=${pushDelMain.status}, stderr=${pushDelMain.stderr.trim()}`,
    );
  }

  // Section 5: Direct guard-push-core.mjs ESM unit tests
  {
    check(
      DEFAULT_PROTECTED_BRANCHES.includes("main") && DEFAULT_PROTECTED_BRANCHES.includes("master"),
      "ESM export DEFAULT_PROTECTED_BRANCHES includes main and master",
    );
    const customSet = parseProtectedBranches("main production");
    check(customSet.has("production") && !customSet.has("master"), "ESM parseProtectedBranches parses custom string");

    const lexed = lexShellCommand("git push origin $(echo main)");
    check(lexed.nested.length === 1 && lexed.nested[0] === "echo main", "ESM lexShellCommand extracts nested command substitution");

    const cmdRes = evaluateGitCommand("git push origin production", {
      cwd: onfeat,
      env,
      protectedBranches: ["main", "production"],
    });
    check(cmdRes.blocked && cmdRes.reasons.length > 0, "ESM evaluateGitCommand respects custom protectedBranches");

    const payloadRes = evaluateClaudeHookPayload(
      JSON.stringify({ tool_name: "Bash", cwd: onfeat, tool_input: { command: "git push origin main" } }),
      { env },
    );
    check(payloadRes.exitCode === 2 && payloadRes.blocked && payloadRes.stderr.includes("web-coding guard"), "ESM evaluateClaudeHookPayload returns exitCode 2");

    const sha256Zero = "0".repeat(64);
    const sha256A = "a".repeat(64);
    const sha256B = "b".repeat(64);

    const rSha256Create = evaluatePrePushRefs(`refs/heads/feat ${sha256A} refs/heads/feat ${sha256Zero}\n`, {
      isAncestor: () => "no",
    });
    check(!rSha256Create.blocked, "ESM evaluatePrePushRefs handles 64-zero SHA-256 new branch creation");

    const rSha256DelMain = evaluatePrePushRefs(`(delete) ${sha256Zero} refs/heads/main ${sha256A}\n`);
    check(rSha256DelMain.blocked && rSha256DelMain.reasons[0].includes("deleting protected branch"), "ESM evaluatePrePushRefs blocks 64-zero SHA-256 main delete");

    const rAncYes = evaluatePrePushRefs(`refs/heads/feat ${sha256B} refs/heads/feat ${sha256A}\n`, {
      isAncestor: () => "yes",
    });
    check(!rAncYes.blocked, "ESM evaluatePrePushRefs allows when injected isAncestor returns 'yes'");

    const rAncNo = evaluatePrePushRefs(`refs/heads/feat ${sha256B} refs/heads/feat ${sha256A}\n`, {
      isAncestor: () => "no",
    });
    check(rAncNo.blocked && rAncNo.reasons[0].includes("non-fast-forward"), "ESM evaluatePrePushRefs blocks when injected isAncestor returns 'no'");

    const rAncMissing = evaluatePrePushRefs(`refs/heads/feat ${sha256B} refs/heads/feat ${sha256A}\n`, {
      isAncestor: () => "missing",
    });
    check(rAncMissing.blocked && rAncMissing.reasons[0].includes("not in local history"), "ESM evaluatePrePushRefs blocks when injected isAncestor returns 'missing'");

    const msg = formatPrePushBlockMessage(rAncNo.reasons);
    check(msg.includes("web-coding pre-push guard: push blocked.") && msg.includes("pull request"), "ESM formatPrePushBlockMessage formats clear stderr guidance");
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(`${total - fail}/${total} passed`);
process.exitCode = fail ? 1 : 0;
