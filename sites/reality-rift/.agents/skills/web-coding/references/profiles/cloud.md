# Cloud execution profile

The default profile. The agent runs in a cloud session (for example Antigravity cloud,
Claude Code on the web, or Codex cloud): a fresh virtual machine per session, the
repository cloned from GitHub, work pushed to a branch, the user reviewing on GitHub and on
preview URLs. Nothing on the machine survives for certain; only what is on the remote counts.

Detect it from the runtime environment (no local browser or localhost access for the owner;
e.g. `CLAUDE_CODE_REMOTE=true` in Claude Code). Record `execution: cloud` in
`.web-coding/state.md`. Check current docs for the platform's resources, timeouts and
preinstalled tools; they change.

## Done means pushed, verified, green

1. Commit in small steps. **Push after every task**, not at the end of the session. The VM
   can be paused and reclaimed when idle; background commands and subagents do not resume.
2. After every push, verify the remote has your commit:

   ```
   git ls-remote origin <branch>    # must print the SHA of `git rev-parse HEAD`
   ```

   A push that hung or failed silently looks like success in the transcript.
3. A task is done when the commit is on the remote, CI on the PR is green, and the preview
   shows the change. Say which of the three you verified.
4. Scheduled or automated sessions must push explicitly in their prompt; committing alone
   loses the work.

## Branches and pull requests

- Check at the start which branch this session may push to. Some sessions can push only
  their own session branch: then merge one PR before opening the next from that branch,
  and never run two PRs from it in parallel.
- One branch = one PR = one job. PR title starts with the phase (`P1: …`).
- The session's GitHub proxy may refuse GraphQL, so `gh pr` and `gh issue` can fail with
  403. Use the session's GitHub tools or REST (`gh api repos/<owner>/<repo>/pulls`).
- The proxy may refuse deleting branches and pushing tags. Do not plan on tags (record
  versions in files instead).
- The proxy does not stop pushes to `main`. On a public repository (or GitHub Pro) a ruleset
  is the hard stop; on a private repository with GitHub Free, the git `pre-push` hook
  (`.githooks/pre-push`), the `AGENTS.md` rule, the `main-guard` CI job, and (optionally for
  Claude Code) the `PreToolUse` guard hook take its place. Record which in P0 (G-P0-11).
- Editing workflow files can need extra permission on the GitHub connection. If a push of
  `.github/workflows/` is refused, tell the user which permission is missing.
- A push that fails with 403 mid-session usually means the GitHub App is not installed for
  the repository. Ask the user to install it, then start a **new** session: credentials are
  issued when the session starts. Never paste a personal token into the chat.
- Automatic fixing of CI failures may not notice conflicts caused by `main` moving on.
  Rebase before merge and re-run CI.

## Seeing the site: preview URLs, not localhost

- The user cannot open the VM's `localhost`. The **preview URL** of the PR is their way to
  run the site. Every gate item marked `preview` is checked there.
- The agent may run the dev server locally for its own checks, but never asks the user to
  open it.
- Deploys go through the host's Git integration; the agent does not need to reach the
  host's API or dashboard. Previews may be protected; for automated checks against a
  protected preview, use the host's bypass mechanism with a secret sent as a header.
- Env var changes on the host apply only to new deployments: redeploy, then test.
- Post the preview URL in the PR description with what to click and which fixture states
  to try.

## Network allowlist

- Cloud environments usually allow package registries and GitHub by default and block other
  hosts. Hosting, database and AI provider domains are often not on the list.
- At P0, list every host the work needs (docs sites, provider APIs, database endpoints) in
  `state.md` and ask the user to allow them in the environment settings. A request refused
  by the proxy is the signal; a timeout or a 5xx from the site is not.
- When a docs site is blocked, read the project's source documentation on GitHub (raw files)
  and mark claims you could not open as unverified.

## Secrets

- Only `.env.example` (names, no values) is committed. Never `.env` files.
- Environment variables of a cloud environment are visible to everyone who can use that
  environment: no secrets there.
- API keys go into the environment's **network secrets** (injected by the proxy after the
  request leaves the VM), or into the host's dashboard for deployed code. The key never
  enters the VM, so code and tests must not need it locally.
- Setup scripts run before variables and network secrets are available; do not depend on
  them there.
- After changing environment variables or secrets, start a new session; running sessions
  may keep old values.
- Development environments never hold production database URLs, privileged database keys
  or cloud CLI tokens with delete rights.
- CI builds and tests run without real secrets: AI calls off by default, access gate open
  when no code is set, fixtures instead of live services.

## Plugins, skills and modules in cloud sessions

- **Agent-neutral primary route**: commit the vendored skills under `.agents/skills/`
  (`.agents/skills/web-coding/` and `.agents/skills/verify/SKILL.md`), discovered via root
  `AGENTS.md`. This works across Antigravity, Codex, Cursor, Claude Code and CLI agents with
  no network or marketplace dependency; keep it synced with `scripts/sync-skill.mjs`.
- Skills in the user's home directory on their laptop are not available in cloud sandboxes.
- **Optional Claude Code plugin notes** (verified in `docs/m0-findings.md` of
  `web-coding-skill`): `.claude/settings.json` declarations alone do not auto-install in
  fresh Claude Code cloud sessions (keep them for local use). Instead,
  `assets/templates/session-start.sh.tmpl` runs on `CLAUDE_CODE_REMOTE=true` (requires
  `web-coding-skill` to be public or attached as a second repo), or `claude.ai` plugin sync
  can provide `web-coding@synced`; invoke Claude plugin skills as `plugin:skill`; if
  `CLAUDE.md` exists alongside `AGENTS.md`, `CLAUDE.md` must import `@AGENTS.md`.
- Instruction files are not a security boundary. Hard rules (never read `.env`, never run
  destructive database commands) belong in permission deny rules and hooks.

## Setup script and session startup

- The environment's setup script installs system tools. Keep it short and idempotent; long
  scripts may not be cached and a failing script stops the session from starting. Check
  current docs for the time limit.
- Project dependencies and anything that must run on every start or resume go in the session
  startup hook (e.g. `.claude/hooks/web-coding-session-start.sh` in Claude Code) or setup
  step (`npm ci`, skipped when the lockfile hash is unchanged). Background services also
  start there, not in the setup script.
- `npm ci` with the Node version from `.nvmrc`; the VM's default Node may differ from CI.

## Headless browser checks

- Use the browser preinstalled in the environment (check current docs for the path
  variable) with Playwright or a similar runner in headless mode. Do not download browsers
  at test time if the network blocks it.
- Run smoke e2e at a phone width and a desktop width. Run it in CI too; CI is the referee.
- Screenshots for design review: install CJK and emoji fonts first if the site uses them,
  or text renders as boxes. Compress screenshots before committing, keep them outside the
  build, or attach them to the PR instead.
- For checks against the preview, pass the protection bypass as a header and never print it.

## Parallel sessions

- Parallelise only tasks whose files do not overlap. Lockfile changes, contract changes and
  database migrations go in their own PRs, merged first; others rebase afterwards.
- Shared data files: append-only, or split into several files, to avoid conflicts.
- After merging parallel work, run CI and a preview smoke check on the latest `main`, then
  grep for references to anything removed (files, symbols, docs).

## Pitfalls

Load [../pitfalls/remote-workflow.md](../pitfalls/remote-workflow.md) and
[../pitfalls/deploy.md](../pitfalls/deploy.md) at every phase in this profile:

```
node .agents/skills/web-coding/scripts/pitfalls.mjs query --category <c> --phase <P> --stack <s> .web-coding
```
