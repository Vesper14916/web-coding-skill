# Handoff (read this first in every resumed session)

Updated: 2026-11-29T21:20Z. Owner instructions (Drive file "personal website plan md(claude look at here).md",
2026-11-29): build "The Reality Rift" personal site as the first project of this skill; the owner
delegates **every decision and gate** to the agent ("do not stop to ask for approval"); subagents
only with model `haiku`, main work serial; on usage limits schedule a follow-up; near the limit
write this file and stop.

Scheduled tasks: heartbeat `trig_016xQBbPybEMsXuR5HksDJLc` (every 5 h). Disable it when all
items below are done.

## Status

- [x] M4a done (c9689ba).
- [x] M5 Reality Rift built in `sites/reality-rift/` (P0, P1b in three rounds + reviewer; 31 unit
      and 24 browser tests). P4 waits for the owner: Vercel import and domain, privacy review,
      then indexing (see the site README). Nothing more for the agent until then.
- [ ] M4b:
  - [x] Batch 1: dogfood lessons into the skill (5763c7f).
  - [x] Batch 2: P5 operate, upgrades, adapter card, taste profile, lessons inbox (e46866f).
  - [ ] Traits: rewrite `applies` of every pitfall to traits (judgement per entry), query
        `--traits`; then slim the base to ~80–120 high-signal entries (merge same-cause
        entries, archive unsupported stacks; IDs never reused).
  - [ ] Evals 2–5 (triggering incl. Chinese, gate discipline, pitfall adherence, resume).
  - [ ] Agent-neutral check on a second agent (needs the owner's Antigravity).
  - [ ] Bump `web-coding-version` and re-copy the skill into `sites/reality-rift/.agents/`.

## Decisions taken for the owner

Recorded in `sites/reality-rift/.web-coding/state.md` under `## Decisions`.
