# P1b Frontend

## Purpose

Build every page in `SPEC.md` in the direction the owner chose, reading data only through
the DAL with its fixture implementation, with empty, loading and error states and a phone
layout, so the owner can click through the real site on a preview URL before any backend
exists. The UI stays disposable: expect changes once the owner uses it. The contract does
not: P1b ends by freezing it at v1, and P2 replaces only the DAL implementation behind it.

## Inputs

- P0 gate passed: confirmed acceptance criteria, contract with fixtures, DAL interface with
  the fixture implementation, CI green, preview deploys working.
- P1a gate passed (the owner's pick recorded) or waived with a reason; for a waiver, the
  owner's reference design.

## Steps

1. **Lift the chosen direction.** On a fresh branch off `main`, add the chosen direction's
   tokens (colours, type scale, spacing, radii, one breakpoint set) in one place. Copy
   files from the exploration branch only as new code in this PR; never merge or rebase
   the exploration branch. Do not add a UI kit by default; if the direction needs one,
   choose it now and record why under `## Decisions`.
2. **Keep the seam.** Pages are Server Components that call DAL functions from
   `server/dal/` and pass contract types to `ui/` components as props. `ui/` imports only
   `core/` (lint rule from P0). Client components that need data after an interaction use
   a Server Action or Route Handler that calls the DAL. Never fetch your own `/api` from a
   Server Component.
3. **Error surfaces first**: the not-found page, an error boundary and the root error page,
   before any feature.
4. **Build pages in vertical slices**, one PR per page or flow (`P1b: <page>`). For each:
   - render the `typical` fixture through the DAL;
   - render the states as distinct branches, never one fallback: **loading** (skip a
     skeleton when the wait is short, to avoid flicker), **empty** (says why and offers the
     main action), **error** (says what failed and offers a retry), and **stale** where data
     syncs (keep the last good data with a non-blocking banner; never replace data with an
     empty state because a refresh failed);
   - make each state reachable through the fixture switch from P0 (`?fixture=empty`),
     ignored in production;
   - lay out phone first: usable at 375 px wide, no horizontal page scroll, touch targets
     big enough for a thumb, wide tables collapse to cards in narrow containers.
5. **Accessibility basics on every slice**: visible focus on every control and keyboard
   reach, headings in order, a label on every input, colour never the only signal, every
   token pair at WCAG AA contrast, `prefers-reduced-motion` respected (nothing moves,
   nothing is hidden). Run an automated scan (axe) in the e2e specs; the reviewer checks
   what a scan cannot.
6. **Client-side storage, if any** (L2, drafts, preferences): read it back through the
   contract with `safeParse` and discard the value on failure. A provider in the root
   layout never throws on bad stored data.
7. **Smoke e2e.** Follow [../e2e/README.md](../e2e/README.md) section 3: copy the
   Playwright templates, list every page in `SPEC.md` plus a missing-page route, run at
   phone and desktop widths against the built app, and add one flow per acceptance
   criterion on fixtures, including each data view's states via the fixture switch.
8. **Show the owner every slice on the preview.** Post the preview link with the pages to
   try and the states to switch to, in the owner's language. Collect feedback as a list and
   apply it in follow-up PRs. Do not harden a component (edge cases, retries, offline)
   until the owner has confirmed it on the preview.
9. **Secret check.** No key, token or private URL in client code, in `NEXT_PUBLIC_*`
   variables or in the built client bundle (CI scan).
10. **Freeze the contract** once the owner has clicked through everything:
    - set `CONTRACT_VERSION = 1` and `contract-version: "1"` in `state.md`;
    - write the changelog entry ("v1: frozen at the end of P1b");
    - from now on every contract change is its own PR (`contract: …`) that bumps the
      version and updates schema, fixtures, contract doc and tests together;
    - hand the freeze PR to the reviewer (the contract is a strict-zone path).

## Outputs

- Every page in `SPEC.md` rendering fixtures through the DAL, with loading, empty, error
  (and stale where data syncs) states; not-found and error pages.
- The chosen direction's tokens in one file; one breakpoint set.
- Smoke e2e and acceptance-criterion flows in CI at phone and desktop widths, with an
  accessibility scan.
- Contract frozen at v1 with a changelog entry; `contract-version: "1"` in `state.md`.

## Pitfalls to load

Pitfall entries use phase `P1` for both P1a and P1b:

```
node .agents/skills/web-coding/scripts/pitfalls.mjs query --category <c> --phase P1b --stack <s1,s2> .web-coding
```

Add `--files <changed paths>` before each PR. Topics:

- [../pitfalls/frontend.md](../pitfalls/frontend.md): state tearing, storage readback,
  dialogs and focus, reduced motion, contrast, touch targets.
- [../pitfalls/data-contract.md](../pitfalls/data-contract.md): UI-shaped contract fields,
  limits enforced on the client before sending.
- [../pitfalls/ci-testing.md](../pitfalls/ci-testing.md) and
  [../pitfalls/e2e-headless.md](../pitfalls/e2e-headless.md): strict-mode tests, test
  globs, headless e2e.
- [../pitfalls/deploy.md](../pitfalls/deploy.md): large images and fonts, preview URLs.
- [../pitfalls/ai-integration.md](../pitfalls/ai-integration.md) for trait `ai`: streaming
  UI, abort, keeping partial output.

## Category notes

- **showcase**: the main phase. Media sized per breakpoint, fonts subset, motion only on
  transform and opacity. With trait `public-seo`: metadata, Open Graph image, sitemap and
  robots. Performance and accessibility budgets run in CI (G-P1B-SHOW-01). Forms post to
  a third-party service. Next phase is P4.
- **content**: list, tag, detail, feed and sitemap pages from the content files, which the
  DAL reads; CI validates every content file. Freeze the content schema at v1 (G-P1B-09).
  Next phase is P4.
- **utility**: unit tests for the pure logic module (fixture input → expected output,
  boundaries, invalid input messages) run in `npm run check`. L2: export and import, and
  say on the page where data lives. Next phase is P4 unless the owner now wants sync or
  sharing, which upgrades the site to data-app.
- **data-app**: the stale state is mandatory for anything an agent or script updates. Show
  provenance on AI-written records (label plus freshness). `personal-system`: one snapshot
  per render through the DAL; see [../categories/data-app.md](../categories/data-app.md).
- **trait `ai`**: P1b comes after the P2 spike and P1a. Streaming UI with a stop button,
  partial output kept when the stream breaks, limits shown instead of silent failure,
  confirmation before closing unsaved output. Fixtures include a recorded stream and a
  failed stream.

## Gate

- [ ] **G-P1B-01** (CI, reviewer) Every page in the `SPEC.md` pages table is in the smoke spec and is reached from the navigation in e2e.
- [ ] **G-P1B-02** (CI) Data views only (pages that load data at runtime): every data view shows distinct loading, empty and error states (and stale where data syncs): e2e switches fixtures and asserts each. A page whose content is fully prerendered at build has none; mark `[-]` by this rule.
- [ ] **G-P1B-03** (owner, preview) You clicked through the preview on your phone and on a computer: each page does what you asked for in `SPEC.md`, and it looks and feels right.
- [ ] **G-P1B-04** (CI) The smoke e2e passes at phone and desktop widths against the built site.
- [ ] **G-P1B-05** (CI) The layer rule holds: a lint test on a sample `ui/` file that imports `server/` or `data/` expects the error.
- [ ] **G-P1B-06** (CI) An unknown URL shows the not-found page with status 404, and, where a runtime data path exists, a forced error shows the error page (e2e).
- [ ] **G-P1B-07** (CI, reviewer) The automated accessibility scan passes on every page; the reviewer confirms visible focus styles, a stable accessible name on every control, reduced-motion handling, and a computed contrast table for every text token on its background (AA: 4.5:1, large text 3:1), including text made lighter with `opacity`. Scanners skip text over gradients and images, so the table is required even when the scan is green.
- [ ] **G-P1B-08** (CI, one-way) The client bundle scan finds no secrets and no server-only env var names.
- [ ] **G-P1B-09** (reviewer) The contract is frozen: `CONTRACT_VERSION = 1`, `contract-version: "1"` in `state.md`, changelog entry written, fixtures and tests unchanged in meaning.
- [ ] **G-P1B-10** (CI) `npm run check` passes on every P1b PR.

## ID changes from earlier versions

The old P1 is split into P1a (explore) and P1b (this file). Item numbers are kept.

| Old (v0.2) | Now | Change |
|---|---|---|
| G-P1-01 | G-P1B-01 | `user` → `CI, reviewer` |
| G-P1-02 | G-P1B-02 | `user` → `CI` (e2e asserts each state) |
| G-P1-03 | G-P1B-03 | `user` → `owner`; the visual pick moved to G-P1A-01 |
| G-P1-04, -05, -08, -10 | G-P1B-04, -05, -08, -10 | ID only; G-P1B-08 marked `one-way` |
| G-P1-06 | G-P1B-06 | `user` → `CI` |
| G-P1-07 | G-P1B-07 | `agent` → `CI, reviewer` |
| G-P1-09 | G-P1B-09 | `agent` → `reviewer` |
| G-P1-SHOW-01, G-P1-CONT-01, G-P1-UTIL-01 | G-P1B-SHOW-01, G-P1B-CONT-01, G-P1B-UTIL-01 | ID only (category files) |
