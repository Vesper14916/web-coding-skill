#!/usr/bin/env node
// test-guard-push.mjs: tests for assets/templates/guard-push.sh.tmpl (the PreToolUse guard).
// Node >= 20, standard library only; needs bash and git. Usage: node scripts/test-guard-push.mjs
// Builds throwaway git repositories in the OS temp directory, feeds the hook PreToolUse JSON
// on stdin, and checks the exit status: 2 = blocked, 0 = allowed.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log("Usage: node scripts/test-guard-push.mjs\nRuns the guard-push hook template against block and allow cases; exit 1 on any failure.");
  process.exit(0);
}

const HOOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "assets", "templates", "guard-push.sh.tmpl");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wc-guard-"));
const env = { ...process.env, GIT_CONFIG_GLOBAL: path.join(tmp, "gitconfig"), GIT_CONFIG_NOSYSTEM: "1", HOME: tmp };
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
  [B, onfeat, "sh -c \"git fetch && git push -f\"", "sh -c with force"],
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
];

function run(cwd, command) {
  const input = JSON.stringify({ session_id: "t", cwd, hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command, description: "test" } });
  return spawnSync("bash", [HOOK], { input, env, encoding: "utf8", cwd: tmp });
}

let fail = 0;
for (const [want, cwd, command, note] of cases) {
  const r = run(cwd, command);
  const got = r.status === 2 ? B : r.status === 0 ? A : `exit ${r.status}`;
  const ok = got === want;
  if (!ok) fail++;
  console.log(`${ok ? "ok  " : "FAIL"} ${want.padEnd(5)} ${note}${ok ? "" : `\n     got ${got}; command: ${JSON.stringify(command)}\n     stderr: ${r.stderr.trim()}`}`);
}

// Non-Bash tools and malformed input are never blocked.
const extra = [
  ["allow", JSON.stringify({ tool_name: "Read", tool_input: { file_path: "x" } })],
  ["allow", "not json"],
];
for (const [want, input] of extra) {
  const r = spawnSync("bash", [HOOK], { input, env, encoding: "utf8", cwd: tmp });
  const ok = r.status === 0;
  if (!ok) fail++;
  console.log(`${ok ? "ok  " : "FAIL"} ${want.padEnd(5)} input ${input.slice(0, 30)}`);
}

// The block reason reaches stderr.
const r = run(onfeat, "git push origin main");
const reasonOk = /web-coding guard: blocked/.test(r.stderr) && /pull request/.test(r.stderr);
if (!reasonOk) fail++;
console.log(`${reasonOk ? "ok  " : "FAIL"} block reason is printed on stderr`);

fs.rmSync(tmp, { recursive: true, force: true });
const total = cases.length + extra.length + 1;
console.log(`${total - fail}/${total} passed`);
process.exitCode = fail ? 1 : 0;
