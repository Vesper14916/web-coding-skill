---
web-coding-state: "1"
plugin-version: "{{plugin-version}}"
category: data-app
profile: ""
traits: "user-data, auth"
persistence: L1
phase: P0
execution: cloud
stack: "nextjs, json-in-git, vercel"
contract-version: "0"
updated: "YYYY-MM-DD"
---

# Project state

Read this file first in every session and after every context compaction. Validate it with
`node .agents/skills/web-coding/scripts/check-state.mjs`.

Frontmatter values:

- `plugin-version`: the `web-coding-version` value in the frontmatter of the skill copy's
  `SKILL.md` (`.agents/skills/web-coding/SKILL.md`) at init or at the last upgrade.
- `category`: showcase, content, utility, data-app or ai-app.
- `profile`: empty, or `personal-system` (data-app only).
- `traits`: comma-separated from `auth`, `multi-user`, `user-data`, `ai`, `payments`,
  `user-content`, `public-seo`; empty when none applies. (`modifiers` is deprecated:
  `+commerce` became `payments`, `+community` became `user-content`.)
- `persistence`: L0–L4.
- `phase`: P0, P1a, P1b, P2, P2-spike, P3, P4 or P5 (operate, after launch).
- `execution`: `cloud` or `local`.
- `stack`: comma-separated parts of the golden path, e.g. `nextjs, json-in-git, vercel` or
  `nextjs, supabase, vercel`.

## Routing decision

- Date: YYYY-MM-DD
- Answers to the routing questions:
  1. Do visitors save anything? —
  2. Who writes the content, and how often does it change? —
  3. Are visitors there to read or to use something? —
  4. Do they log in, and do different people see different things? —
  5. Does it call AI or take payments? —
- Category and why: —
- Traits and why: —
- Persistence level and why: —
- Phases for this category (with any reorder): —
- How `main` is protected (ruleset, or guard layers on private GitHub Free): —
- Hosts the cloud environment must allow: —
- Services and accounts needed (hosting, database, AI provider, error tracking): —

## Gate progress

Copy the gate items of the current phase from the skill's `references/phases/<phase>.md`,
and the category's extra items, when entering it. Verifiers are `CI`, `reviewer` and
`owner`; `one-way` marks a one-way door. The builder never ticks an item: mark `[x]` only
with the verifier's result, and add who verified it and when, e.g.
`— owner, 2026-12-01, on preview` or `— CI, run <link>`. An item that does not apply or is
waived is `[-]`, with a dated reason under `## Decisions`.

### P0 Define

## Decisions

Dated log, newest last. Superseded entries stay; mark them `(superseded YYYY-MM-DD)`.

| Date | Decision | Status |
|---|---|---|
| YYYY-MM-DD | Project initialised with web-coding. | active |

## Pitfalls checked

One line per phase, written when you run the pitfall query at phase entry and updated before
each commit range or PR: `- P1b 2026-12-01: WC-FE-031, WC-SEC-001, …` (the IDs you checked).
The reviewer verifies it at gate sign-off; `check-state` warns when the current phase has none.

## Open questions

- None yet.
