@AGENTS.md

## Claude Code Adapter Note

Claude Code discovers this plugin via `.claude-plugin/marketplace.json` and `plugins/web-coding/.claude-plugin/plugin.json`.
Both `plugins/web-coding/skills/web-coding/` and `plugins/web-coding/agents/reviewer.md` are generated adapters mirrored from canonical `skills/web-coding/`.
Always edit `skills/web-coding/` and regenerate the Claude Code adapter with:

```bash
node scripts/sync-skill.mjs sync --adapters
```
