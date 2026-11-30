---
web-coding-state: "1"
plugin-version: "0.3.0"
category: showcase
profile: ""
traits: ""
persistence: L1
phase: P4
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
- [x] **G-P0-02** (owner, reviewer) Routing summary accepted; state.md records category, traits, persistence, stack, plugin-version. — owner (delegated, 2026-11-29); reviewer pass 2026-11-29 (Haiku reviewer, item 1)
- [x] **G-P0-03** (reviewer) `SPEC.md` complete and in the owner's language. — reviewer pass 2026-11-29 (Haiku reviewer on the P0→P1b diff)
- [x] **G-P0-04** (reviewer) Data: who reads and writes each entity, invariants. — reviewer pass 2026-11-29 (Haiku reviewer on the P0→P1b diff)
- [x] **G-P0-05** (CI) Contract tests pass (valid fixtures parse, 18 invalid ones fail). — CI run 14 of `site-reality-rift.yml` (commit a18a45c, green 2026-11-29)
- [-] **G-P0-06** (reviewer) No optional helper skills used. See Decisions.
- [x] **G-P0-07** (CI) `wc-check` passes in CI; the skill copy is committed at `.agents/skills/web-coding/`. — CI run 14 of `site-reality-rift.yml` (commit a18a45c, green 2026-11-29)
- [x] **G-P0-08** (CI, reviewer) `npm ci && npm run check` green; CI runs exactly `check` (+ wc-check, e2e). — CI run 14 of `site-reality-rift.yml` (commit a18a45c, green 2026-11-29); reviewer pass 2026-11-29 (Haiku reviewer on the P0→P1b diff)
- [x] **G-P0-09** (reviewer, one-way) `.env.example` lists every env var (one, test-only); no secret values in the diff. — reviewer pass 2026-11-29 (Haiku reviewer on the P0→P1b diff): failed (missing `E2E_BROWSER_PATH`), fixed in cb6ba6e
- [-] **G-P0-10** (CI, owner, preview) No Vercel preview yet. See Decisions.
- [-] **G-P0-11** (CI, reviewer) `main` protection for a subdirectory site. See Decisions.
- [-] **G-P0-12** (CI, reviewer, one-way) L3–L4 only; this site is L1.
- [x] **G-P0-13** (CI, reviewer) DAL in `server/dal/` with the page reading through it; layer lint test rejects `ui/` → `server/` (alias and relative). — CI run 14 of `site-reality-rift.yml` (commit a18a45c, green 2026-11-29); reviewer pass 2026-11-29 (Haiku reviewer on the P0→P1b diff)
- [-] **G-P0-14** (owner) Supabase only; not used.

### P1a Explore

- [-] **G-P1A-01** (owner, preview) Waived: the owner brought the design (see Decisions).
- [-] **G-P1A-02** (CI, reviewer) Waived with P1a.
- [-] **G-P1A-03** (reviewer) Waived with P1a.

### P1b Frontend

- [x] **G-P1B-01** (CI, reviewer) The one page and the 404 are in the e2e spec. — CI run 14 of `site-reality-rift.yml` (commit a18a45c, green 2026-11-29)
- [-] **G-P1B-02** (CI) No runtime data views: content is prerendered at build. See Decisions.
- [x] **G-P1B-03** (owner, preview) Clicked through at 375 px and 1440 px; it does what SPEC asks and looks right. — owner (delegated), agent on headless screenshots, three review rounds (commits 5d2612c, 671ab29, 63a9828)
- [x] **G-P1B-04** (CI) Smoke and acceptance e2e pass at phone and desktop widths against the built site. — CI run 14 of `site-reality-rift.yml` (commit a18a45c, green 2026-11-29)
- [x] **G-P1B-05** (CI) Layer rule lint test. — CI run 14 of `site-reality-rift.yml` (commit a18a45c, green 2026-11-29)
- [x] **G-P1B-06** (CI) Unknown URL → 404 page (AC-12). Forced-error half waived: no runtime data path can throw. — CI run 14 of `site-reality-rift.yml` (commit a18a45c, green 2026-11-29)
- [x] **G-P1B-07** (CI, reviewer) axe scan on both sides; reviewer confirmed focus, names, reduced motion and the token contrast table. — CI run 14 of `site-reality-rift.yml` (commit a18a45c, green 2026-11-29); reviewer pass 2026-11-29 (Haiku reviewer on the P0→P1b diff): failed (footer opacity, slider orientation, toggle name), fixed in cb6ba6e
- [x] **G-P1B-08** (CI, one-way) `bundle-secrets` in wc-check finds nothing. — CI run 14 of `site-reality-rift.yml` (commit a18a45c, green 2026-11-29)
- [x] **G-P1B-09** (reviewer) Contract frozen at 1.0.0; fixtures extended after review. — reviewer pass 2026-11-29 (Haiku reviewer on the P0→P1b diff): partial, fixed in cb6ba6e
- [x] **G-P1B-10** (CI) `npm run check` passes. — CI run 14 of `site-reality-rift.yml` (commit a18a45c, green 2026-11-29)
- [x] **G-P1B-SHOW-01** (CI, preview) Performance budget (first-load JS) and accessibility audit run in CI. — CI run 14 of `site-reality-rift.yml` (commit a18a45c, green 2026-11-29)

### P4 Launch

- [ ] **G-P4-01** (CI, owner, one-way) Production on the custom domain over HTTPS. — waits for the owner: Vercel import and domain (see README "Deploy")
- [ ] **G-P4-02** (CI) Smoke e2e against the production URL. — waits for G-P4-01 (`E2E_BASE_URL` run)
- [-] **G-P4-03** (CI, one-way) No env module: the site has no runtime env vars or secrets.
- [ ] **G-P4-04** (reviewer, one-way) Rollback plan (README): Vercel instant rollback; no database, migrations or env vars to undo.
- [ ] **G-P4-05** (owner) Error alerts. — owner decision at launch: a static page with no server code; Vercel's deployment status is the signal for now
- [ ] **G-P4-06** (CI) Production smoke asserts the security headers. — the built-site e2e (`AC-10`) asserts them now; the production run waits for G-P4-01
- [-] **G-P4-07** (CI, owner) Not a private site: no login.
- [-] **G-P4-08** (owner) L1: the data is `data/content.json` in the repository; a clone is the export.
- [ ] **G-P4-09** (reviewer) `README.md` describes the site, commands, data updates and deploy.
- [ ] **G-P4-10** (reviewer) Retro done: lessons became checks or `WCL` entries.
- [-] **G-P4-11** (CI) Supabase only; not used.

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
| 2026-11-29 | G-P1B-02 and the forced-error half of G-P1B-06 waived: a single static page with build-time data has no loading, empty or error states and no runtime path that can throw. | active |
| 2026-11-29 | `.nvmrc` is `22` (not `lts/*`) to match `@types/node` 22, which Vitest 5 requires. | active |
| 2026-11-29 | No PRs: the session can push only to its own branch of the skill repository, so each phase is a series of commits titled `P<n>: …`; the reviewer reads the diff of the phase's commit range. | active |
| 2026-11-30 | Owner review of the launched-candidate visuals (chat, 2026-11-30): the first seconds do not explain the site and the night side is empty. Visual iteration reopened under P1b on branch `claude/quirky-keller-tihxa7`: an opening sequence (AC-01 reworded) and a procedural night city behind the night text (AC-06 reworded). The seam transition (text cut mid-word) is the next item. | active |
| 2026-11-30 | Seam transition: ink feathering (text and cards of both faces fade out within ~70 px of the seam, wider for the hero) instead of a backdrop-filter lens, which was tried and did not remove the half-word collision. Exact word alignment between the faces was not attempted: it would constrain the copy. | active |
| 2026-11-30 | Owner feedback: the city should follow real New York and stay quiet; keep the gradient night title; the paper may stay static ("one moves, one is still"). The procedural random skyline is replaced by a hand-built Manhattan panorama (ui/rift/skyline.ts) with the East River in front; neon signs and searchlights removed; the paper gets a static fibre texture. AC-06 reworded. | active |

- 2026-11-30 (feature mode, owner request "旅行这部分必须涵盖而且是最重要的之一…健身与生活音乐都要涵盖，全面一点"): added sections travel (first after the hero, with a departures board, boarding passes and passport stamps), life (movement, rest, more than a career) and sound (music as moods, long form, the feed); hero bio and interest tags; more models, builds, culture and open questions from the content library (33 folds, 16 thoughts). Contract 1.0.0 → 1.1.0, additive only (new section ids and night kinds `ticket`/`tracklist`, optional `stamp`, `ticket`, `board`, `paperBio`, `nightBio`, `tags`), with 6 new invalid fixtures. SPEC gains AC-13 with its e2e test. Privacy: travel copy describes experiences and ideals only, no real places, dates or itineraries; music lists moods, never invented favourite songs; fitness carries no metrics or schedules. Three screenshot review rounds (route pins leaking through the night layer, vinyl too faint, orphan cards spanning) and an axe failure (ticket markup, blinking status contrast) fixed before commit.

- 2026-11-30 (owner: "整合一下"): merged the parallel visual branch `claude/quirky-keller-tihxa7` (opening sequence, Manhattan night scene, ink feathering) into this branch after that session went idle; no text conflicts. Integration fixes: (1) the longer page made the seam's movement re-rasterise every section on both layers, ~3 fps in software rendering (AC-03 timed out); `content-visibility: auto` on sections fixes it (~38 fps) without breaking alignment, since both layers hold the same sections; (2) the night departures board now puts destinations on the right, because after the opening the rift rests at two-thirds and only the right third of the night side shows. Full e2e and lint green after the merge.

## Pitfalls checked

- P0, P1b 2026-11-29: not run at the time (dogfood D-23); the reviewer, CI and the e2e suite covered the same ground (see Gate progress).
- P4 2026-11-29 (run late, honestly): WC-SEC-032 and WC-CI-023 (`npm audit`: 0 vulnerabilities), WC-REM-001 (pushed), WC-SEC-030 (headers on every route, no API routes), WC-CI-029 (no grep gates; wc-check is tested), WC-DEP-004 (no platform limits in use), WC-DEP-006 and WC-FE-046 (noindex on every route), WC-DEP-009 (no env vars), WC-DOC-001 (README rewritten), WCM-E2E-002/004/006 (preinstalled browser path, headless, built app), WC-REM-003 (one session branch), WC-REM-009 (no parallel sessions). 43 lower-priority entries omitted by the budget.
- P1b feature 2026-11-30 (travel, life, sound): WC-FE-031 (content rendered as text, never markup), WC-DOC-001 (SPEC AC-13 added with the change), WC-CI-006 and WC-CI-007 (AC-13 asserts counts and alignment, not presence only), WC-FE-017 (focus styles untouched), WC-FE-026 (no per-render values), WC-SEC-030 and WC-DEP-006 (headers and noindex unchanged, AC-10 green), WC-REM-001 (pushed). 75 entries omitted by the budget.

## Open questions

Owner re-check list (items decided for the owner):

- AC-01…AC-12 in `SPEC.md`.
- The routing summary above (showcase, L1, no traits, noindex until launch).
- The copy in `data/content.json` (all English, public persona only).
