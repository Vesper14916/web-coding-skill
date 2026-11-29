@AGENTS.md

## Claude Code notes

- The `web-coding` skill drives this project. At the start of every session, and after a
  context compaction, invoke it (or run
  `node <web-coding skill dir>/scripts/check-state.mjs`) before doing anything else.
- Cloud sessions install the skill through `.claude/hooks/web-coding-session-start.sh`.
  If the skill is missing, read `/tmp/web-coding-session-start.log` and tell the user what
  failed; while the `web-coding-skill` repository is private it must be added as a second
  repository of the session.
- Modules in `.web-coding/modules.json` are invoked by their fully qualified
  `plugin:skill` names.
- In cloud sessions `gh pr` and `gh issue` may be refused; use the GitHub tools or
  `gh api repos/<owner>/<repo>/...` instead.
- Check command: `npm run check`.
