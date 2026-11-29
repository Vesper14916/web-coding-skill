---
web-coding-state: "1"
category: data-app
profile: ""
modifiers: ""
persistence: L1
phase: P0
execution: cloud
stack: "nextjs, json-in-git, vercel"
contract-version: "0"
updated: "YYYY-MM-DD"
---

# Project state

Read this file first in every session and after every context compaction. Validate it with
`node <web-coding skill dir>/scripts/check-state.mjs`.

Frontmatter values: `category` is one of showcase, content, utility, data-app, ai-app;
`profile` is empty or a profile name such as `personal-system`; `modifiers` is empty or
`+commerce`, `+community`; `persistence` is L0–L4; `phase` is P0–P4 (or `P2-spike` for
ai-app); `execution` is `cloud` or `local`; `stack` lists slot names without `stack:`.

## Routing decision

- Date: YYYY-MM-DD
- Answers to the routing questions:
  1. Do visitors save anything? —
  2. Who writes the content, and how often does it change? —
  3. Are visitors there to read or to use something? —
  4. Do they log in, and do different people see different things? —
  5. Does it call AI or take payments? —
- Category and why: —
- Persistence level and why: —
- Phases for this category (with any reorder): —
- Hosts the cloud environment must allow: —
- Services and accounts needed (hosting, database, AI provider): —

## Gate progress

Copy the gate items of the current phase from the core's `references/phases/<phase>.md`
when entering it. Tick `[x]` only when verified, and add who verified it and when, e.g.
`— user, 2026-12-01, on preview`.

### P0 Define

## Decisions

Dated log, newest last. Superseded entries stay; mark them `(superseded YYYY-MM-DD)`.

| Date | Decision | Status |
|---|---|---|
| YYYY-MM-DD | Project initialised with web-coding. | active |

## Open questions

- None yet.
