# Adapter card · frontend-design

| Field | Value |
|---|---|
| Skill | `frontend-design` (Claude Code plugin: `frontend-design:frontend-design` from `anthropics/claude-plugins-official`, or an equivalent `frontend-design` skill installed under `.agents/skills/`) |
| Licence | Check the skill's `LICENSE` file before use |
| Pinned | Record the commit or tag you reviewed under `## Decisions` when you enable it |
| Reviewed | 2026-11-29 (content read during research; re-read on upgrade) |

**When to call it.** P1a visual directions and `redesign` work on showcase and content sites,
only when it is installed (or enabled in the workspace) and the owner said yes.

**What to use.** Its two-pass method: write a design plan first (palette of a few colours,
type, a rough wireframe, principles), check the plan against common AI-generated looks, then
code; its quality floor (responsive, visible focus, reduced motion).

**What to ignore.** Anything that conflicts with this skill: file locations outside the
project's `ui/` and tokens, installing packages without the owner, skipping the contract or
the DAL, committing screenshots.

**Fallback without it.** Do the two passes yourself: (1) a short plan in the PR: 4–6 colours
with hex values and their contrast on the background, two type families and a scale, an
ASCII wireframe per page, three principles taken from the owner's taste notes; check the
plan against stock looks (generic SaaS cards, purple gradients, glassmorphism everywhere,
neon on black as a default) and change what matches; (2) build it, then run the screenshot
critique loop.
