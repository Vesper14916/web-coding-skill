# Remote workflow pitfalls

Agent work on GitHub, in cloud sessions and in parallel: pushing, branches, permissions,
environments, instruction files and plugins. Session limits and tool behaviour change: check
current Claude Code and GitHub docs. Entry format: see `CONTRIBUTING.md`.

### WC-REM-001 · Unpushed work lost when the container goes away
- applies: any · phase: any · stack: any · severity: P0
- symptom: a session is reclaimed, a push hangs, or a scheduled task commits without pushing, and the work is gone
- cause: work considered done when committed locally; idle cloud machines and codespaces can be reclaimed or deleted with unpushed changes
- rule: Commit in small steps, push after every task, and verify the remote has the commit; put the push explicitly into prompts for scheduled tasks.
- check: `git ls-remote origin <branch>` prints the same SHA as `git rev-parse HEAD`
- source: research 02 C7#1 · research 02 C7#16

### WC-REM-002 · Push refused because the GitHub App is missing
- applies: any · phase: P0 · stack: any · severity: P1
- symptom: the push fails with 403 part way through a task
- cause: the repository was authorised through OAuth only, without the GitHub App installation
- rule: Confirm the GitHub App is installed for the repository before starting; after fixing access start a new session (credentials are issued at start), and never paste a personal token into chat.
- check: a trivial push from a fresh session succeeds before real work begins
- source: research 02 C7#2

### WC-REM-003 · Session can push only one branch
- applies: any · phase: any · stack: any · severity: P1
- symptom: the agent creates new branches it cannot push, or opens several PRs from one branch
- cause: cloud sessions may be restricted to a designated branch
- rule: At the start, find out which branch the session may push; keep one branch = one PR = one job, merge it, then start the next.
- check: `git push --dry-run origin HEAD:<branch>` succeeds at session start
- source: Atlas lesson 69 · research 02 C8

### WC-REM-004 · Default branch not protected
- applies: any · phase: P0 · stack: github-actions · severity: P0
- symptom: an agent pushes directly to `main`, or force-pushes over history
- cause: the session's Git proxy does not restrict which branch is pushed; only branch protection does
- rule: Protect the default branch: require the CI status check, forbid force pushes and deletion; give data-only writers a documented bypass or an auto-merging PR instead of turning protection off.
- check: `gh api repos/{owner}/{repo}/branches/main/protection` shows required status checks and `allow_force_pushes: false`
- source: research 02 C5 · WCS-03 §D.1

### WC-REM-005 · Secrets stored as cloud environment variables
- applies: any · phase: P0 · stack: any · severity: P0
- symptom: API keys are readable by anyone who can use the environment
- cause: keys added as plain environment variables of the cloud environment
- rule: Put API keys in the environment's network secrets (injected by the proxy outside the machine), keep environment variables for non-secret configuration only, and note that setup scripts cannot read network secrets.
- check: review the environment's variable list: no value looks like a key or token
- source: research 02 C1 · research 02 C7#4 · WCS-03 §C.1

### WC-REM-006 · Environment change not seen by a running session
- applies: any · phase: any · stack: any · severity: P2
- symptom: a newly added variable or allowed host is still missing in the session
- cause: existing sessions keep the configuration they started with until the machine is rebuilt
- rule: After changing the cloud environment, start a new session (or wait for a rebuild) before testing the change.
- check: in the new session, `printenv <NAME>` or a request to the newly allowed host succeeds
- source: research 02 C7#4

### WC-REM-007 · Network allowlist blocks deploy or data services
- applies: any · phase: P0 · stack: vercel, supabase · severity: P2
- symptom: requests to the hosting or database provider fail from the session
- cause: the default network level allows package registries but not every service host
- rule: At P0 list the hosts the project needs and get them allowed; let the host's Git integration deploy, so the agent does not need the deploy API.
- check: `curl -sI https://<host>` from the session for each listed host
- source: research 02 C7#5

### WC-REM-008 · Lockfile conflicts between parallel sessions
- applies: any · phase: any · stack: any · severity: P2
- symptom: every parallel PR conflicts on the lockfile
- cause: several sessions installed dependencies independently
- rule: Put dependency changes in their own PR and merge it first; resolve lockfile conflicts by taking the base lockfile and re-running the install from `package.json`.
- check: `git diff --name-only origin/main...HEAD` includes the lockfile only in dependency PRs
- source: research 02 C7#7 · WCS-03 §D.4

### WC-REM-009 · Parallel sessions collide or break each other after merge
- applies: any · phase: any · stack: any · severity: P1
- symptom: PRs that were each green break the contract together, or conflict once the base moves (auto-fix does not notice base changes)
- cause: parallel tasks touched overlapping files; nobody re-ran CI on the merged result
- rule: Run tasks in parallel only when their file sets do not overlap; merge foundations first, rebase the rest and re-run CI, run CI on `main` after each merge, and require branches to be up to date before merging.
- check: compare the changed-file lists of open PRs (`gh api repos/{owner}/{repo}/pulls/<n>/files`); intersections are empty
- source: research 02 C7#8 · Atlas lesson 3.7 worktree pattern · WCS-03 §D.4

### WC-REM-010 · Same branch pushed from cloud and local
- applies: any · phase: any · stack: any · severity: P1
- symptom: history diverges; someone force-pushes to fix it and loses commits
- cause: a cloud session and a local checkout both pushing the same branch
- rule: Hand a branch over explicitly (push, then pull on the other side with a clean tree) and keep one writer per branch at a time.
- check: `git status` clean and `git log origin/<branch>..HEAD` empty before handing over
- source: WCS-03 §D.4

### WC-REM-011 · `gh pr` and `gh issue` fail in cloud sessions
- applies: any · phase: any · stack: github-actions · severity: P2
- symptom: GitHub CLI commands return 403
- cause: the session proxy rejects GraphQL, which those commands use
- rule: Use the built-in GitHub tools or REST calls (`gh api repos/{owner}/{repo}/...`) in cloud sessions.
- check: `gh api repos/{owner}/{repo}/pulls` succeeds from the session
- source: research 02 C7#10 · WCS-03 §C.1

### WC-REM-012 · Workflow file changes refused
- applies: any · phase: P0 · stack: github-actions · severity: P2
- symptom: a push that edits `.github/workflows/` is rejected
- cause: the connected token lacks the workflow scope
- rule: Connect through the GitHub App, or refresh the token with the workflow scope, before tasks that edit CI.
- check: a trial push of a whitespace change to a workflow file on a scratch branch succeeds
- source: research 02 C7#11

### WC-REM-013 · Setup script too slow or starting daemons
- applies: any · phase: P0 · stack: any · severity: P1
- symptom: sessions fail to start, or a database started in setup is gone
- cause: setup script exceeded the caching window or failed; background processes do not survive the snapshot (check current docs)
- rule: Keep the environment setup script short, idempotent and exiting zero; start services and project installs from a SessionStart hook (skipping work when a hash is unchanged).
- check: time the setup script; no background processes in it; the hook starts services in a fresh session
- source: research 02 C7#12 · WCS-03 §C.1

### WC-REM-014 · "Done" without evidence
- applies: any · phase: any · stack: any · severity: P1
- symptom: the agent reports success but tests were not run, the preview was not checked, or the push did not land
- cause: completion judged from the agent's summary
- rule: Count work as done only when pushed and CI is green; the PR description lists commands run with their results, the preview URL and screenshots for UI changes.
- check: PR template fields are filled; required status checks green on the head commit
- source: research 02 C7#15 · WCS-03 §A.3 · WCS-03 §D.2

### WC-REM-015 · Code changes mixed with data edits
- applies: content, data-app · phase: any · stack: json-in-git · severity: P1
- symptom: a code PR also rewrites records; data changes slip in without the user's approval
- cause: one commit or batch touched both
- rule: Keep data changes out of code commits and batches; make data changes separate commits with a `data:` prefix, approved by the user.
- check: `git diff --stat origin/main...HEAD -- data/` is empty in code PRs
- source: Atlas lesson 70

### WC-REM-016 · Data writer force-pushes after a rejected push
- applies: content, data-app · phase: any · stack: json-in-git · severity: P0
- symptom: another writer's records disappear from history
- cause: push rejected because the remote moved, then overwritten
- rule: On a rejected push, pull, replay your append on top of the latest version, validate, and push again; never force-push.
- check: the writer protocol in `AGENTS.md` states this; branch protection forbids force pushes
- source: Atlas lesson 73

### WC-REM-017 · New writer starts by committing to main
- applies: content, data-app · phase: any · stack: json-in-git · severity: P1
- symptom: the first automated data write breaks validation or conventions on `main`
- cause: a new non-code writer (assistant, script) given direct push from day one
- rule: Route a new writer's first writes through PRs reviewed against written criteria; allow direct pushes only after they pass, and archive the test prompts.
- check: the writer's first commits are merged PRs, not direct pushes
- source: Atlas lesson 76

### WC-REM-018 · Several AI tools follow different conventions
- applies: any · phase: any · stack: any · severity: P2
- symptom: commits from another agent skip attribution, docs sync or the gate
- cause: each tool reads its own instruction file
- rule: Make `AGENTS.md` the single conventions entry point that every tool reads, point other instruction files to it, and rely on CI as the last line of defence.
- check: every tool-specific instruction file in the repo references `AGENTS.md`
- source: Atlas lesson 74

### WC-REM-019 · `CLAUDE.md` hides `AGENTS.md`
- applies: any · phase: P0 · stack: any · severity: P1
- symptom: the agent ignores rules that live in `AGENTS.md`
- cause: when both files exist, Claude Code may read only `CLAUDE.md` (check current docs)
- rule: When both exist, import `AGENTS.md` from `CLAUDE.md` (`@AGENTS.md`), and keep both short: commands and facts the code does not show.
- check: `test ! -f CLAUDE.md || ! test -f AGENTS.md || grep -q "@AGENTS.md" CLAUDE.md`
- source: research 02 C6 · WCS-03 §C.1

### WC-REM-020 · Hard rules written only as prose
- applies: any · phase: P0 · stack: any · severity: P0
- symptom: the agent reads `.env`, runs `rm -rf` or a database reset despite "never do this" in the instructions
- cause: natural-language rules compete with other context and are not enforced
- rule: Enforce must-never rules with permission deny lists, hooks and CI gates; keep instruction files for guidance.
- check: grep: guard-hook; `.claude/settings.json` wires the PreToolUse guard that blocks pushes to `main` and force pushes, and the hook file exists
- source: WCS-03 §A.4 · WCS-03 §A.8 · research 02 C6

### WC-REM-021 · Agent can reach production with destructive rights
- applies: data-app, ai-app · phase: P0, P3, P4 · stack: any · severity: P0
- symptom: an agent deletes a production database or volume while doing an unrelated task
- cause: production URLs, service-role keys or broad CLI tokens present in the dev environment or the repository
- rule: Keep production database URLs, service-role keys and destructive cloud tokens out of every environment an agent can read; production changes go through reviewed CI jobs; keep backups the agent cannot touch.
- check: scan `.env*`, CI variables and the cloud environment for production identifiers; none present
- source: WCS-03 §A.1 · WCS-03 §D.3

### WC-REM-022 · Headless agent in CI loads untrusted settings
- applies: any · phase: P0 · stack: github-actions · severity: P0
- symptom: a PR's `.claude/settings.json` or MCP config runs hooks inside CI; a headless run loops and burns budget
- cause: headless mode may skip the workspace trust prompt (check current docs)
- rule: When running an agent headless in CI, restrict which setting sources load and set turn and budget limits (check current CLI flags).
- check: `rg -n "claude -p" .github/workflows` lines each carry the setting-source and limit flags
- source: WCS-03 §A.8

### WC-REM-023 · Instruction and config files changed without review
- applies: any · phase: P0 · stack: github-actions · severity: P1
- symptom: a PR quietly changes agent instructions, hooks, MCP config or workflows
- cause: those files are reviewed like any other file, or auto-merged
- rule: Require human code-owner review for `CLAUDE.md`, `AGENTS.md`, `.claude/`, `.mcp.json`, `.github/workflows/`, tests and migrations.
- check: `.github/CODEOWNERS` covers those paths; branch protection requires code-owner review
- source: WCS-03 §A.6 · WCS-03 §D.1

### WC-REM-024 · Hidden Unicode in instruction files
- applies: any · phase: any · stack: any · severity: P1
- symptom: an instruction file contains directions reviewers cannot see
- cause: zero-width, bidirectional-control or tag characters inserted into rules files
- rule: Scan instruction and rules files for invisible and bidi-control characters in pre-commit and CI.
- check: `rg -nP "[\x{200B}-\x{200F}\x{202A}-\x{202E}\x{2066}-\x{2069}\x{FEFF}\x{E0000}-\x{E007F}]" CLAUDE.md AGENTS.md .claude .cursor .github` prints nothing
- source: WCS-03 §A.6

### WC-REM-025 · Agent started in a directory with untrusted instruction files
- applies: any · phase: any · stack: any · severity: P2
- symptom: an agent follows instructions planted in a downloaded folder
- cause: agents load instruction files from the working directory and its parents
- rule: Start agents only inside the project checkout, never in download or shared folders, and read unknown instruction files before trusting them.
- check: working directory is the repository root (`git rev-parse --show-toplevel`)
- source: WCS-03 §A.6

### WC-REM-026 · Plugins declared in settings are missing in cloud sessions
- applies: any · phase: P0 · stack: any · severity: P1
- symptom: a fresh cloud session has none of the project's plugins or skills
- cause: a committed `.claude/settings.json` declaring marketplaces and plugins did not install them in a fresh cloud session; user-level `~/.claude` skills are not present in the cloud
- rule: Install required plugins from a SessionStart hook in cloud sessions (keep the settings declarations for local use), or commit project skills under `.claude/skills/`.
- check: start a fresh cloud session; the required skills are listed at the first turn
- source: research m0-findings 1b · research m0-findings 1c · research 02 C1 · WCS-03 §C.1

### WC-REM-027 · Private plugin repository unreachable from another project
- applies: any · phase: P0 · stack: any · severity: P2
- symptom: the install hook works in the plugin's own repository but fails in a project session
- cause: the session's Git proxy authorises only repositories attached to the session
- rule: Make the plugin repository public, or attach it to the target session as an additional repository, and verify the install from a session of the target project.
- check: fresh session of the target project runs the install hook successfully
- source: research m0-findings consequence 2

### WC-REM-028 · Skills referenced by bare names collide
- applies: any · phase: P0 · stack: any · severity: P2
- symptom: the wrong skill runs once several plugins are installed
- cause: bare skill names resolve only while they are unique
- rule: Reference plugin skills by fully qualified `plugin:skill` names in adapter cards and project instructions; bare names only for project-level skills.
- check: review: every skill named in `references/adapters/` and `AGENTS.md` has the form `plugin:skill`
- source: research m0-findings 3b · research m0-findings consequence 3

### WC-REM-029 · Changes far beyond the task
- applies: any · phase: any · stack: any · severity: P2
- symptom: a small task returns a PR that refactors unrelated modules
- cause: no written scope; no check on diff size
- rule: State the scope and acceptance criteria in the task, keep one job per PR, and flag PRs whose diff size or touched directories exceed the task.
- check: CI warning when changed files or lines exceed a project threshold; PR template lists the task's scope
- source: WCS-03 §A.4 · WCS-03 §D.2
