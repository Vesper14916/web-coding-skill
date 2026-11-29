# Handoff (read this first in every resumed session)

Updated: 2026-11-29T22:15Z. **All agent work is done; what remains needs the owner** (below). The heartbeat task is disabled. Owner instructions (Drive file "personal website plan md(claude look at here).md",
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
  - [x] Traits: `applies` accepts traits, query `--traits`, 71 entries tagged additively (b954b4b).
  - [-] Slimming to ~80–120: deferred. Only one entry was unsupported-stack-only (archived);
        the query budget already caps output at 15, and D-23 showed the real gap is that the
        query was not run, now enforced by `## Pitfalls checked` + check-state (0c4c916).
  - [x] Evals 2–5: 12 cases; two failures fixed by the description; 12/12, no false triggers.
  - [ ] Agent-neutral check on a second agent (needs the owner's Antigravity).
  - [x] web-coding 0.3.0 (d87e205); re-copy into the site waits for a green site CI run.
  - [x] Site CI green (run 14, a18a45c): SwiftShader flags were the cause (D-24).

## Decisions taken for the owner

Recorded in `sites/reality-rift/.web-coding/state.md` under `## Decisions`.

## Waiting on the owner

1. Reality Rift launch: import the repository in Vercel (root `sites/reality-rift`, or split it
   into its own repository first), connect a domain, do the privacy review in the site README,
   then turn on indexing. P4 items G-P4-01/02/05/06 close after that; G-P4-04/09/10 need a
   reviewer run on the final README and retro.
2. Re-check the items decided for the owner (list in the site's `state.md` → Open questions).
3. Test the skill in a second agent (Antigravity): open the site folder, ask it to continue
   the project, and see whether it follows `AGENTS.md` and `.agents/skills/web-coding/`.
