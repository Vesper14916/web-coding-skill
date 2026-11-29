---
web-coding-state: "1"
plugin-version: "0.2.0"
category: showcase
profile: ""
traits: ""
persistence: L1
phase: P0
execution: cloud
stack: "nextjs, json-in-git, vercel"
contract-version: "1.0.0"
updated: "2026-11-29"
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

- Date: 2026-11-29 (decided by the agent; the owner delegated every decision, see Decisions)
- Answers to the routing questions (from the owner's brief):
  1. Do visitors save anything? — No.
  2. Who writes the content, and how often does it change? — The owner (or an agent for the owner), rarely; it lives in `data/content.json`.
  3. Are visitors there to read or to use something? — To experience and read: a visual piece first, content second.
  4. Do they log in, and do different people see different things? — No.
  5. Does it call AI or take payments? — No.
- Category and why: `showcase`. The point of the site is the visual experience (the rift); content is small, curated and authored in git.
- Traits and why: none for now. `public-seo` stays off until the owner's pre-launch privacy review (the brief requires it); the site sends `noindex`.
- Persistence level and why: L1. Copy lives in `data/content.json`, validated by the contract before every build.
- Phases for this category (with any reorder): P0 (light) → P1a → P1b → P4. P1a is waived: the owner brought the design (The Reality Rift); P1b includes at least three self-review rounds, as the brief asks.
- How `main` is protected: the site lives in `sites/reality-rift/` of the private `web-coding-skill` repository on GitHub Free; no ruleset possible. The session pushes only to its own branch; CI `site-reality-rift.yml` runs on every push. `main-guard.yml` is not installed for a subdirectory (see Decisions).
- Hosts the cloud environment must allow: npm registry only (fonts are self-hosted files).
- Services and accounts needed: Vercel later (owner connects the repository at P4). No database, AI provider or error tracking in v1.

## Gate progress

Copy the gate items of the current phase from the skill's `references/phases/<phase>.md`,
and the category's extra items, when entering it. Verifiers are `CI`, `reviewer` and
`owner`; `one-way` marks a one-way door. The builder never ticks an item: mark `[x]` only
with the verifier's result, and add who verified it and when, e.g.
`— owner, 2026-12-01, on preview` or `— CI, run <link>`. An item that does not apply or is
waived is `[-]`, with a dated reason under `## Decisions`.

### P0 Define

- [x] **G-P0-01** (owner) Acceptance criteria AC-01…AC-12 accepted. — owner (delegated to the agent, 2026-11-29; re-check list in Open questions)
- [x] **G-P0-02** (owner, reviewer) Routing summary accepted; state.md records category, traits, persistence, stack, plugin-version. — owner (delegated, 2026-11-29); reviewer: see P0 review below
- [ ] **G-P0-03** (reviewer) `SPEC.md` complete and in the owner's language.
- [ ] **G-P0-04** (reviewer) Data: who reads and writes each entity, invariants.
- [ ] **G-P0-05** (CI) Contract tests pass (valid fixtures parse, invalid ones fail).
- [-] **G-P0-06** (reviewer) No optional helper skills used. See Decisions.
- [ ] **G-P0-07** (CI) `wc-check` passes in CI; the skill copy is committed at `.agents/skills/web-coding/`.
- [ ] **G-P0-08** (CI, reviewer) `npm ci && npm run check` green; CI runs exactly `check` (+ wc-check).
- [ ] **G-P0-09** (reviewer, one-way) `.env.example` lists every env var (none); no secret values in the diff.
- [-] **G-P0-10** (CI, owner, preview) No Vercel preview yet. See Decisions.
- [-] **G-P0-11** (CI, reviewer) `main` protection for a subdirectory site. See Decisions.
- [-] **G-P0-12** (CI, reviewer, one-way) L3–L4 only; this site is L1.
- [ ] **G-P0-13** (CI, reviewer) DAL in `server/dal/` with the skeleton page reading through it; layer lint test rejects `ui/` → `server/`.
- [-] **G-P0-14** (owner) Supabase only; not used.

## Decisions`.

### P0 Define

## Decisions

Dated log, newest last. Superseded entries stay; mark them `(superseded YYYY-MM-DD)`.

| Date | Decision | Status |
|---|---|---|
| 2026-11-29 | Project initialised with web-coding 0.2.0 (skill copied to `.agents/skills/web-coding/`). | active |
| 2026-11-29 | **The owner delegated every decision and every owner gate to the agent** ("do not stop to ask for approval"; Drive brief). Owner items are checked by the agent on headless screenshots at 375 px and 1440 px and marked "(delegated)"; the owner can re-check them later (Open questions). | active |
| 2026-11-29 | Stack: Next.js 16 App Router (static prerender), TypeScript, Tailwind 4, zod 4, raw WebGL2 for the rift (no 3D library), Vitest, Playwright. The brief suggested Astro; the skill supports Next.js only. | active |
| 2026-11-29 | No separate GitHub repository could be created from the session: the site lives in `web-coding-skill/sites/reality-rift/` and can be extracted later with `git subtree split --prefix sites/reality-rift`. | active |
| 2026-11-29 | G-P0-10 waived: no Vercel connection from the session. Headless screenshots in CI and locally stand in for the preview until the owner imports the repository in Vercel (P4). | active |
| 2026-11-29 | G-P0-11 waived: the site is a subdirectory of a private GitHub Free repository; `main-guard.yml` and the guard hook apply to the repository root, which is the skill repository. Work goes only to the session branch. Revisit when the site gets its own repository. | active |
| 2026-11-29 | G-P0-06 waived: no optional helper skill; the rift's design comes from the owner's brief. | active |
| 2026-11-29 | P1a waived: the owner brought the design (The Reality Rift). P1b runs three self-review rounds with screenshots instead. | active |
| 2026-11-29 | `.nvmrc` is `22` (not `lts/*`) to match `@types/node` 22, which Vitest 5 requires. | active |
| 2026-11-29 | No PRs: the session can push only to its own branch of the skill repository, so each phase is a series of commits titled `P<n>: …`; the reviewer reads the diff of the phase's commit range. | active |

## Open questions

Owner re-check list (items decided for the owner):

- AC-01…AC-12 in `SPEC.md`.
- The routing summary above (showcase, L1, no traits, noindex until launch).
- The copy in `data/content.json` (all English, public persona only).
