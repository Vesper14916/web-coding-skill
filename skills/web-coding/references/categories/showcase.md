# showcase

Sites people look at: a personal homepage, a portfolio, a landing page for a project or a
paper, an event page, a visual or creative experiment. Success means the visitor sees,
remembers and clicks the one call to action; for an experiment, the experience is the
product. Default traits: **`public-seo`**. Persistence: L0. Phases:
**P0 (light) → P1a → P1b → P4**. There is no backend and no database, so P1a and P1b carry
almost all the work, and the main risks are visual quality, performance and accessibility,
not data.

## When this category applies

- The pages are written once and change rarely (a few edits a year).
- Nothing a visitor does is stored, except a message sent through a third-party form.
- Adding a page is a design task (new layout or section), not a publishing routine.

## What does not belong here

| Looks like showcase, but | Route to | Why |
|---|---|---|
| The owner will add posts, projects or talks regularly | [content](content.md) | Adding an item should mean adding one file, not editing layout code |
| A portfolio whose project list grows every month | [content](content.md) | Projects become a collection with a schema |
| Visitors enter numbers and get a result | [utility](utility.md) | Input → process → output needs testable logic |
| Visitors log in, save, or see each other's data | [data-app](data-app.md) | Needs P2 and P3 |
| The page's main value is a model's answer | [ai-app](ai-app.md) | Needs a server key and a spike |

Boundary cases:

- **Portfolio with a contact form** stays showcase. The form posts to a third-party form
  service; the site keeps no data. Record under `## Decisions` that the form is
  third-party, check its spam protection and where submissions go (the owner receives a
  test message). If the owner insists on an own endpoint, record a P2 exception (one
  route, steps 1, 2, 4 and 6 of [../phases/p2-backend.md](../phases/p2-backend.md)).
- **Landing page with a newsletter sign-up** stays showcase with a third-party newsletter
  service.
- **Homepage plus a blog** is content: the blog decides it, the homepage is one page of a
  content site.
- **Product landing page that sells** stays showcase with trait `payments` (hosted
  checkout links), as long as there is no cart or account.
- **Private page** (only for people with a link or code): switch `public-seo` off (P4 adds
  `noindex`) and `auth` on if it needs a gate.

## Golden path here

- Next.js App Router + TypeScript + Tailwind, on Vercel with a preview per PR. Use the
  default rendering, which prerenders the static pages; **never `output: 'export'` on
  Vercel** (it disables `headers()`, `redirects()` and image optimisation, so the security
  headers stop working).
- The page content (sections, copy, image list, links) is a typed object or one data file
  in the repository, validated with zod, read through the DAL (`server/dal/`). The fixture
  implementation and the real one are the same content.
- Frontend libraries (3D, canvas, audio, animation) are free to use for an experiment;
  keep them in client components and out of the server path.
- Other stacks (Astro, Vite, plain HTML, GitHub Pages) are unsupported alternatives: say so
  once if the owner wants one.

## Persistence

L0 only. A form service, analytics or a newsletter tool keeps its own data outside the
site; list each one under `## Decisions` with what it collects, so P4 can add a privacy
note if needed.

## Phases in showcase

### P0 Define (light)

- `SPEC.md` with goal, pages, acceptance criteria, non-goals and taste notes. Acceptance
  criteria are about what the visitor can do and see ("on a phone, the name, the role and
  the contact link are visible without scrolling").
- The contract is the **page content model** with limits (headline length, image count).
  Fixtures are the real copy plus one with long text and one with missing optional images.
- Taste notes: two or three reference sites the owner likes, and the words they use for
  the feel.
- Budgets written as requirements: a performance budget (Core Web Vitals targets and page
  weight; check current docs for thresholds) and the accessibility baseline (WCAG AA).
- No permission model: G-P0-04 is satisfied by one line stating "no stored data; forms are
  third-party".

### P1a Explore (matters most here)

Three directions are worth it: the look is the product. Follow
[../phases/p1a-explore.md](../phases/p1a-explore.md), with the optional helper
`frontend-design:frontend-design` if installed, or its inline two-pass fallback. Put the
reference sites in the brief.

### P1b Frontend

1. **Tokens in one place**, lifted from the chosen direction: colours, type scale,
   spacing, radii, one breakpoint set.
2. **Media**: modern image formats sized per breakpoint with `sizes`, explicit width and
   height (or aspect ratio), the largest above-the-fold image in the initial HTML and not
   lazy-loaded, fonts subset and self-hosted or preloaded. Large originals stay out of the
   repository.
3. **Motion**: animate transforms and opacity only; every animation respects
   `prefers-reduced-motion`; no content hidden behind an animation that may not run.
4. **Discoverability** (`public-seo`): title and description per page, canonical URL, Open
   Graph image, sitemap, `robots.txt` that does not block CSS or JS, a real 404 page.
5. **Budgets in CI**: a Lighthouse-style audit and an automated accessibility scan against
   the built site or the preview URL, failing on the budgets from P0.
6. **Creative effects (WebGL, canvas, layered reveals)**, learned on the first site built
   with this skill:
   - Progressive enhancement: the page is complete and usable as DOM alone; the effect
     only adds light on top (a canvas with `pointer-events: none`). A query flag such as
     `?nowebgl` forces the fallback, and an e2e test covers both paths.
   - Text stays real DOM: never render copy into the canvas. Selection, find-in-page,
     screen readers and translation keep working.
   - Layers revealed by a moving clip share one geometry: render every face in every cell
     of every layer, stacked in one grid area, and hide the other face with
     `visibility: hidden`. Otherwise different text lengths push the layers apart.
   - Per-frame work stays out of React: keep animation state in refs, write CSS variables
     and `clip-path` directly, cap the canvas device pixel ratio.
   - Adaptive quality is required: measure frame time and step the render scale and the
     effect level down after sustained slow frames. Machines without a GPU (and CI runners)
     render WebGL in software and otherwise freeze. In CI run the behaviour e2e on the fallback
     (a flag such as `E2E_WEBGL=0` adding `?nowebgl`) **without** SwiftShader launch flags (they
     push all compositing through software GL and stall weak runners), and run the one WebGL
     test in a separate Playwright project that has the flags.
   - Text effects keep line width stable (same-case random letters for a decode effect).
   - Reduced motion freezes time but keeps the interaction; the controls work by keyboard
     (a slider role with arrow keys) and have a stable accessible name.
   - Headless tests need software WebGL (see [../e2e/environments.md](../e2e/environments.md)),
     or the shader path is never tested.
7. **Screenshot critique loop**: at least three rounds before the gate. Each round:
   screenshots at 375 px and 1440 px, including mid-interaction states; a written list of
   what is wrong or weak; fixes; a commit per round. Then the reviewer.

### P2 and P3

Skipped. A form proxy or any server route is a recorded exception (see "Boundary cases").

### P4 Launch

Domain over HTTPS, the audits rerun on the production URL, social previews checked with a
link-preview tool, security headers asserted by the production smoke test, error tracking
reduced to an uptime check and an error alert if there is any script. Rollback is a
redeploy of the previous commit. G-P4-08 (data export) is `[-]` for L0, with the reason.

## Gate additions

Inside existing gate IDs (track in `state.md`):

- **G-P0-03**: `SPEC.md` names the call to action and the reference sites.
- **G-P0-05**: the page content model parses the real copy and rejects the over-limit
  fixture.
- **G-P1A-01**: three directions were shown; the owner picked one on a phone and a
  computer.
- **G-P1B-07**: includes reduced motion: with reduced motion on, nothing moves and nothing
  is hidden.
- **G-P1B-08**: trivially true without secrets; keep the scan so a later form key is
  caught.
- **G-P4-07**: metadata, Open Graph image, sitemap and robots load on production.

One new gate item for this category, because no existing item covers measured budgets:

- [ ] **G-P1B-SHOW-01** (CI, preview) The performance and accessibility audits run in CI against the built site or the preview, and pass the budgets written in P0.

## Traits

- **`public-seo`** (default on): the discoverability step in P1b and G-P4-07. Off: `noindex`
  and a disallowing `robots.txt` in P4.
- **`payments`**: link to a hosted checkout or payment link; no card data, no cart code.
  Not on GitHub Pages or Vercel Hobby (check current terms). One live purchase and refund
  in P4.
- **`user-content`**: content from many people cannot live in a showcase. It implies
  `auth` and `multi-user` and forces [data-app](data-app.md) at L4; re-route.
- **`ai`**: a model call at runtime makes it ai-app or adds the P2 spike; a static demo with
  recorded outputs stays showcase.

## Upgrade path

| To | Trigger | What to add |
|---|---|---|
| [content](content.md) | Pages or projects are added regularly | Content files with a schema and CI validation; move items out of layout code |
| [utility](utility.md) | Visitors need to compute or enter something | Pure logic module with unit tests; browser storage with export |
| [data-app](data-app.md) | Visitors save data that follows them, or log in | `user-data`, data model with permissions, P2, P3 |

Record the upgrade under `## Decisions`, update `category:`, `traits:` and `persistence:`
in `state.md`, and re-enter the first phase the new category adds (see
[README.md](README.md)).

## Pitfalls to load

```
node .agents/skills/web-coding/scripts/pitfalls.mjs query --category showcase --phase <P> --stack nextjs,vercel .web-coding
```

Topics that matter most: [../pitfalls/frontend.md](../pitfalls/frontend.md) (images,
fonts, motion, metadata, sitemap, soft 404, contrast),
[../pitfalls/deploy.md](../pitfalls/deploy.md) (host terms, domains, image quotas, large
files in the repository), [../pitfalls/ci-testing.md](../pitfalls/ci-testing.md) (audits
in headless CI), [../pitfalls/remote-workflow.md](../pitfalls/remote-workflow.md).
