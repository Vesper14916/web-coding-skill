# P1 Frontend

## Purpose

Build every page the spec lists, rendered from the P0 fixtures, with empty, loading and error
states and a phone layout, so the user can click through the real site on a preview URL
before any backend exists. The UI is disposable: expect the user to change their mind once
they see it. The contract is not: P1 ends by freezing it at v1, and that frozen contract is
what P2 implements.

## Inputs

- P0 gate passed: `SPEC.md` with confirmed acceptance criteria, data model, contract with
  fixtures, green CI on `main`, preview deploys working.
- `.web-coding/modules.json` entries for `concern:visual-design`, `stack:<frontend>` and
  `concern:a11y`, or the built-in fallbacks.

## Steps

1. **Decide the visual direction.** If the user has no clear preference, build two or three
   directions as static pages using the real fixtures (in parallel sessions if the profile
   allows), take desktop and phone screenshots, and let the user pick. Record the choice
   and the user's words in `state.md` under `## Decisions`. Put the design tokens (colours,
   type scale, spacing, one breakpoint set) in one place.
2. **Set the layer boundary.** UI code imports types and pure functions from the contract
   module only. Data reaches pages through one data-access function that, in P1, returns
   fixtures. Enforce the boundary with a lint rule (`no-restricted-imports` patterns), so a
   component importing server or data code fails `npm run lint`.
3. **Add the framework's error surfaces first**: a not-found page, an error boundary and a
   root-level error page. Add them before any feature.
4. **Build pages in vertical slices**, one PR per page or flow (`P1: <page>`). For each:
   - render the `typical` fixture;
   - render the four states as distinct branches, never as one fallback: **loading** (skip
     a skeleton when the wait is short, to avoid flicker), **empty** (says why and offers
     the main action), **error** (says what failed and offers retry), **stale** (for data
     that syncs: keep the last good data and show a non-blocking banner; never replace data
     with an empty state because a refresh failed);
   - add a fixture switch for previews and tests (for example `?fixture=empty`), compiled
     out or ignored in production;
   - lay out phone first: usable at 375 px wide, no horizontal page scroll, main touch
     targets large enough for a thumb, tables collapse to cards in narrow containers.
5. **Accessibility baseline on every slice.** Keyboard reach and visible focus for every
   control, headings in order, labels on inputs, colour never the only signal, contrast of
   every token pair checked against WCAG AA, `prefers-reduced-motion` respected.
6. **Client-side storage, if any** (L2, drafts, preferences): read it back through the same
   zod schema with `safeParse`; discard the whole value on any failure. A provider in the
   root layout must never throw on bad stored data.
7. **Smoke e2e.** Write a headless browser test that opens each page in the spec, at phone
   and desktop widths, and walks the main flow of each acceptance criterion on fixtures. Run
   it in CI against the built site. See [../profiles/cloud.md](../profiles/cloud.md) for
   headless browser setup in cloud sessions.
8. **Show the user every slice on the preview.** Post the preview URL with the pages to try
   and the states to switch to. Collect feedback as a list; apply it in follow-up PRs.
   Do not deep-harden a component (edge cases, retries, offline) until the user has
   confirmed it on the preview.
9. **Freeze the contract.** When the user has clicked through everything:
   - set `CONTRACT_VERSION = 1` and `contract-version: "1"` in `state.md`;
   - write the changelog entry ("v1: frozen at end of P1");
   - from now on every contract change is its own PR (`contract: …`), bumps the version,
     and updates schema, fixtures, contract doc and tests in the same PR.
10. **Secret check.** Confirm no key, token or private URL is in client code, in
    `NEXT_PUBLIC_*`-style variables or in the built client bundle (CI scan).

## Outputs

- All pages from `SPEC.md`, rendering fixtures, with loading, empty, error (and stale where
  data syncs) states.
- Not-found and error pages.
- Design tokens in one file; one breakpoint set.
- Lint rule enforcing the UI → contract boundary.
- Fixture switch for previews and tests.
- Smoke e2e test in CI at phone and desktop widths.
- Contract frozen at v1 with changelog entry; `contract-version: "1"` in `state.md`.

## Pitfalls to load

```
node <skill-dir>/scripts/pitfalls.mjs query --category <c> --phase P1 --stack <s> .web-coding
```

Add each active module's `references/` directory. Topics:

- [../pitfalls/frontend.md](../pitfalls/frontend.md): state tearing, storage readback,
  dialogs and focus, reduced motion, strict-mode effects, contrast, touch targets.
- [../pitfalls/data-contract.md](../pitfalls/data-contract.md): UI-shaped contract fields,
  limits enforced on the client before sending.
- [../pitfalls/ci-testing.md](../pitfalls/ci-testing.md): component tests under strict mode,
  test file globs, e2e in headless CI.
- [../pitfalls/deploy.md](../pitfalls/deploy.md): large images and fonts in the repository,
  preview URLs.
- [../pitfalls/ai-integration.md](../pitfalls/ai-integration.md) for ai-app: streaming UI,
  abort, keeping partial output.

## Category notes

- **showcase**: P1 is the main phase. Spend it on visual direction and performance: compress
  images (modern formats, sized per breakpoint), subset fonts, check Lighthouse-style
  performance and accessibility on the preview, add metadata, Open Graph image, sitemap and
  robots. Forms post to a third-party form service. Next phase is P4.
- **content**: build list, tag, detail, search, RSS or sitemap pages from the content
  collections. CI validates every content file against the schema. Freeze the content
  schema at v1 instead of an API contract. Next phase is P4.
- **utility**: add unit tests for the pure logic module (fixture input → expected output,
  boundary inputs, invalid input messages) in this phase. If state lives in the browser,
  add export and import and say so on the page. Next phase is P4 unless the user now wants
  sync or sharing, which upgrades the site to data-app.
- **data-app**: as above, with the stale state mandatory for anything an agent or script
  updates. Show provenance on records that AI wrote (a label plus freshness time; editing
  by the user removes the AI label). Keep drill-down shallow. For the `personal-system`
  profile the UI reads one snapshot per render through the data-access function; see
  [../categories/data-app.md](../categories/data-app.md).
- **ai-app**: P1 comes after the P2 spike. Build the streaming UI with a stop button,
  keep partial output when the stream breaks, show limits (input length, history trimmed)
  instead of failing silently, and confirm before closing a panel with unsaved output.
  Fixtures include a recorded stream and a failed stream.

## Gate

- [ ] **G-P1-01** (user, preview) Every page listed in `SPEC.md` exists on the preview and is reachable from the navigation.
- [ ] **G-P1-02** (user, preview) Every data view shows distinct loading, empty and error states via the fixture switch (and a stale state where data syncs).
- [ ] **G-P1-03** (user, preview) The user clicked through the preview on a phone and on a desktop and confirmed the UI part of each acceptance criterion.
- [ ] **G-P1-04** (CI) The smoke e2e test passes at phone and desktop widths against the built site.
- [ ] **G-P1-05** (CI) The layer boundary is enforced: a test lints a sample UI file that imports server or data code and expects the lint error.
- [ ] **G-P1-06** (user, preview) An unknown URL shows the not-found page and a forced error shows the error page.
- [ ] **G-P1-07** (agent, preview) Every interactive element is reachable by keyboard with visible focus, and every colour token pair meets WCAG AA contrast.
- [ ] **G-P1-08** (CI) The client bundle scan finds no secrets and no server-only env var names.
- [ ] **G-P1-09** (agent) The contract is frozen: `CONTRACT_VERSION = 1`, `contract-version: "1"` in `state.md`, changelog entry written.
- [ ] **G-P1-10** (CI) `npm run check` passes on every P1 PR.
