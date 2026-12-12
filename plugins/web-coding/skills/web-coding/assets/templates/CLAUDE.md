@AGENTS.md

## Claude Code notes

Everything in `AGENTS.md` applies. These are the Claude Code extras; they are optional, and
CI (including the main-guard job) protects the project without them.

- **Skill.** The `web-coding` skill in `.agents/skills/web-coding/` drives this project. At
  the start of every session, and after a context compaction, read its `SKILL.md` and run
  `node .agents/skills/web-coding/scripts/check-state.mjs` before doing anything else.
- **Session-start hook** (optional): `.claude/hooks/web-coding-session-start.sh` installs the
  plugin version of the skill in cloud sessions. If it reports a failure, read
  `/tmp/web-coding-session-start.log` and tell the owner; the copy in `.agents/` still works.
- **Guard hook** (Claude Code layer): `.claude/hooks/guard-push.sh` runs before every Bash
  command (alongside `.githooks/pre-push`) and blocks pushes to `main` or `master` and force
  pushes. When it blocks, do not look for a way around it: push your branch and open a pull
  request.
- **Verify skill**: `.agents/skills/verify/SKILL.md` (optionally mirrored/symlinked at
  `.claude/skills/verify/SKILL.md`) runs `npm run check` and `wc-check` before each commit.
  Never commit when it reports a failure.
- **Reviewer**: for gate sign-off and strict-zone PRs, write the diff to a file
  (`git diff origin/main...HEAD > <file>`) and give the plugin agent `web-coding:reviewer`
  the checklist and that path. Without the plugin, run the reviewer prompt in a fresh session.
- Optional helper skills are invoked by their fully qualified `plugin:skill` names.
- In cloud sessions `gh pr` and `gh issue` may be refused; use the GitHub tools or
  `gh api repos/<owner>/<repo>/...` instead.
