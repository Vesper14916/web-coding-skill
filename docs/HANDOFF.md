# Handoff (read this first in every resumed session)

Updated: 2026-11-29T21:00Z. Owner instructions (Drive file "personal website plan md(claude look at here).md",
2026-11-29): build "The Reality Rift" personal site as the first project of this skill; the owner
delegates **every decision and gate** to the agent ("do not stop to ask for approval"); subagents
only with model `haiku`, main work serial; on usage limits schedule a follow-up; near the limit
write this file and stop.

Scheduled tasks: heartbeat `trig_016xQBbPybEMsXuR5HksDJLc` (every 5 h). Disable it when all
items below are done.

## Status

- [x] M4a done (c9689ba).
- [ ] M5 Reality Rift in `sites/reality-rift/` (no separate repository could be created from the
      session; extract later with `git subtree split --prefix sites/reality-rift`).
      P0 done; P1b built in three review rounds (rift, shader, e2e for AC-01..AC-12, axe).
      Next: apply the reviewer's findings, tick P1b gates with CI evidence, then P4 (README done;
      deploy needs the owner: Vercel import, privacy review, indexing).
- [ ] M4b, driven by `docs/m5-dogfood-log.md`, then `PLAN.md` §11.

## Decisions taken for the owner

Recorded in `sites/reality-rift/.web-coding/state.md` under `## Decisions`.
