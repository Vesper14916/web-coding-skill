# Local execution profile

The agent runs on the user's own computer (e.g. Antigravity, Claude Code, Codex, Cursor, or
another terminal/IDE agent): a persistent working copy, the user's own tools and
credentials, a browser the user can open. The machine survives between sessions, but the
remote is still the only shared truth: CI, previews and any cloud session see only what was
pushed.

Detect it when running on the user's local machine with browser/localhost access (e.g.
`CLAUDE_CODE_REMOTE` unset or not `true`). Record `execution: local` in
`.web-coding/state.md`. The sections below follow the order of [cloud.md](cloud.md) so the
two can be compared; where a rule is the same, it says so.

## Done means pushed, verified, green

Same as cloud. A local commit is not done.

1. Commit in small steps and **push after every task**. The machine is less likely to lose
   work than a cloud VM, but unpushed work is invisible to CI, to the preview, to the user
   reviewing on GitHub and to any cloud session that picks the project up later.
2. After every push, verify the remote has your commit:

   ```
   git ls-remote origin <branch>    # must print the SHA of `git rev-parse HEAD`
   ```

3. A task is done when the commit is on the remote, CI on the PR is green, and the preview
   shows the change. A green local `npm run check` is evidence, not the verdict: CI is the
   referee.
4. Before ending a session, `git status` must be clean or the leftovers named to the user.
   Stashes and untracked files are the local form of "unpushed work".

## Branches and pull requests

- Create a branch per job from an up-to-date `main` (`git fetch` first). One branch = one
  PR = one job. PR title starts with the phase (`P1: …`).
- `gh` works normally locally, including `gh pr create`, `gh pr checks` and `gh issue`.
  Use it, but do not write project scripts that depend on it: the same scripts may run in a
  cloud session where `gh pr` can fail (see [cloud.md](cloud.md)).
- Branch protection on `main` is still the hard stop. Locally the user's own credentials
  may be allowed to push to `main` or force-push; never do either, even when it would work.
- Never push the same branch from a local and a cloud session. Pick one owner per branch;
  hand over only after the other side has pushed and stopped.
- Rebase on `main` before merge and let CI run again.

## Seeing the site: localhost first, then the preview

- Run the dev server and check the change on `localhost` first; the user may open it too.
  This is the fast loop: layout, states, fixtures, keyboard use.
- `localhost` is not the gate. Every gate item marked `preview` is still checked on the
  PR's preview URL before merge: the preview runs the real build, the host's env vars and
  the host's runtime, which `localhost` does not.
- Typical gaps between the two: env vars set only in `.env.local`, a dev-only fallback,
  cookie rules that differ on `http://localhost` (a `__Host-` cookie needs `Secure`; see
  WC-SEC-015 in [../pitfalls/auth-security.md](../pitfalls/auth-security.md)), case-sensitive
  paths, and build-time variables frozen at build.
- Env var changes on the host apply only to new deployments: redeploy, then test (same as
  cloud).
- Post the preview URL in the PR description with what to click and which fixture states
  to try.

## Network

- Usually open: provider docs, hosting dashboards and APIs are reachable. That makes it
  easy to depend on a host that CI or a cloud session cannot reach; if the project may run
  in the cloud later, still list the hosts it needs in `state.md` at P0.
- Deploys still go through the host's Git integration. Do not deploy from the laptop with
  a CLI unless the user asks; a local deploy skips CI.

## Secrets

- Local values live in `.env.local` (or the framework's equivalent), which is git-ignored.
  Confirm with `git check-ignore .env.local` before creating it.
- `.env.example` is the same file as in the cloud profile: every name, no values,
  committed. When you add a variable to `.env.local`, add its name to `.env.example` in the
  same commit and tell the user to set it in the host's dashboard for Preview (and later
  Production).
- Never read, print or paste `.env.local` values into the chat, logs, tests or commits.
  Put a deny rule for `.env*` reads in the project settings; instruction files are not a
  security boundary.
- The user's shell may hold tokens (cloud CLIs, database URLs) the agent can use. Treat
  them as out of bounds unless the user names one for a task. Development machines never
  hold production database URLs or keys with delete rights in project env files.
- CI builds and tests run without real secrets, exactly as in cloud. A test that passes
  only because `.env.local` exists is a broken test.

## Plugins, skills and modules in local sessions

- **Agent-neutral primary route**: commit skills under `.agents/skills/` (`web-coding/`,
  `verify/SKILL.md`) and instructions in `AGENTS.md` so Antigravity, Codex, Cursor, Claude
  Code and CLI tools all work out of the box.
- Personal skills in home directories (`~/.agents/skills/`, `~/.claude/skills/`,
  `~/.codex/skills/`) work locally but are not in the repository, so cloud sessions and
  other contributors lack them. Commit project-required skills in `.agents/skills/`.
- **Optional Claude Code plugin notes**: `.claude/settings.json` (from
  `assets/templates/claude-settings.json.tmpl`) enables local plugin install after workspace
  trust; `assets/templates/session-start.sh.tmpl` exits at once when `CLAUDE_CODE_REMOTE` is
  not `true` (keep it committed for cloud sessions); invoke Claude plugin helpers by
  `plugin:skill`; if `CLAUDE.md` exists alongside `AGENTS.md`, `CLAUDE.md` imports
  `@AGENTS.md`.

## Setup: `npm ci` with `.nvmrc`

- There is no setup script. After cloning, after pulling a lockfile change and when
  switching branches that differ in dependencies, run `npm ci` with the Node version from
  `.nvmrc` (`nvm use`, or the user's version manager).
- Check `node -v` against `.nvmrc` at the start of the session; a global Node of another
  major version is the most common local-only failure.
- Use `npm install <pkg>` only to add or change a dependency on purpose, in its own PR,
  with the lockfile committed. Never `npm install` to "fix" a failing build.
- Background services (database, emulators) are started by the user or by a documented
  script, not left running from an earlier session without saying so.

## Browser checks

- Locally there is a real browser: use it (or a browser tool connected to the session) for
  the visual and interactive checks a person would do, at phone and desktop widths.
- Headless smoke e2e still runs in CI on every PR, with the same command as locally. CI is
  the referee; a check that only someone clicked through is not a gate.
- Installing the e2e browser locally is fine; do not commit downloaded browsers or make CI
  depend on what is installed on this machine.
- Screenshots for design review: compress them before committing, keep them outside the
  build, or attach them to the PR instead.

## Parallel sessions

- Use one `git worktree` per parallel job, never two agents in one working copy.
- Same split rules as cloud: parallelise only tasks whose files do not overlap; lockfile
  changes, contract changes and migrations go in their own PRs, merged first.
- After merging parallel work, run CI and a preview smoke check on the latest `main`, then
  grep for references to anything removed.

## Moving a project between local and cloud

The same repository often runs in both profiles. These differences bite at the hand-over:

| Difference | What goes wrong | Do this |
|---|---|---|
| Unpushed work | Commits, stashes or untracked files exist only on the laptop; the cloud session starts from the remote | Push and check `git status` before switching; never let both sides push one branch |
| Env vars on one machine | `.env.local` holds a value nobody added to `.env.example` or the host; cloud and CI fail | Every name in `.env.example`; values in the host dashboard or cloud network secrets |
| Global tools | A globally installed CLI or binary makes scripts work locally but not in CI or the cloud | Dev dependencies in `package.json`, invoked through `npm run`; system tools in CI and the cloud setup script |
| Node version | Local Node differs from `.nvmrc`, CI and the host | `.nvmrc` is the single source; `engines` matches |
| Path case | macOS and Windows file systems are often case-insensitive; Linux CI and hosts are not, so `import "./Header"` for `header.tsx` breaks only there | Match import paths to file names exactly; rename with `git mv` in two steps when only the case changes |
| Path separators | Backslash paths and drive letters from Windows tools break on Linux | Build paths with the platform's path functions; forward slashes in config |
| Line endings | CRLF from Windows editors breaks shell scripts and makes diffs noisy; hash or snapshot checks fail | Commit a `.gitattributes` (`* text=auto eol=lf`), keep scripts LF |
| File modes | The executable bit on a hook script is lost | `git update-index --chmod=+x .githooks/pre-push` (and `.claude/hooks/guard-push.sh`, `.claude/hooks/web-coding-session-start.sh` if used) |
| Personal settings | Personal tool config (`.claude/settings.local.json`, home-directory skills) is absent in the cloud | Project rules belong in `AGENTS.md`, `.agents/skills/`, `.githooks/`, and committed tool config (`.claude/settings.json`) |

For moving a cloud session to the local machine and back, check current docs for the
hand-over commands; they expect a clean working tree and a pushed branch.

## Pitfalls

Load [../pitfalls/remote-workflow.md](../pitfalls/remote-workflow.md) and
[../pitfalls/ci-testing.md](../pitfalls/ci-testing.md) at every phase in this profile; most
remote-workflow entries about pushing, branches and parallel work apply locally too:

```
node .agents/skills/web-coding/scripts/pitfalls.mjs query --category <c> --phase <P> --stack <s> .web-coding
```
