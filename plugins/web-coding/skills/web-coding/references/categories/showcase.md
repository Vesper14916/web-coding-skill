# showcase

Sites people look at: a personal homepage, a portfolio, a landing page for a project or a
paper, an event page, a visual or creative experiment. Success means the visitor sees,
remembers and clicks the one call to action; for an experiment, the experience is the
product. Phases: **P0 (light) → P1 → P4**. There is no backend and no database (L0), so
P1 carries almost all the work and the main risks are visual quality, performance and
accessibility, not data.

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
  service; the site keeps no data. Write in `state.md` that the form is third-party, and
  check its spam protection and where submissions go (the user receives a test message).
  If the user insists on an own endpoint, record a P2 exception (one route, steps 1, 3, 5
  and 6 of [../phases/p2-backend.md](../phases/p2-backend.md)).
- **Landing page with a newsletter sign-up** stays showcase with a third-party newsletter
  service.
- **Homepage plus a blog** is content: the blog decides it, the homepage is one page of a
  content site.
- **Product landing page that sells** stays showcase with `+commerce` (hosted checkout
  links), as long as there is no cart or account.

## Default stack

- **Astro**, static output, TypeScript; content of the page as a typed object or a small
  data file; styles with plain CSS custom properties or Tailwind. Static hosting with
  preview deploys per PR (Vercel, Cloudflare, Netlify; GitHub Pages only when the site is
  non-commercial). Check current docs for versions and each host's terms.
- **Alternatives**, recorded in `state.md` if chosen:

  | Stack | Use when | Watch for |
  |---|---|---|
  | Vite + React (or Svelte) | Heavy interaction, canvas, WebGL, a creative experiment | No server-rendered HTML by default: add prerendering or metadata by hand |
  | Next.js static export | The site will grow into a data-app soon | Export mode drops server features; do not use them "for later" |
  | Plain HTML and CSS | One page, no build wanted | Still keep CI, a preview and the P4 checks |

- Modules: `concern:visual-design` (first choice `frontend-design:frontend-design`),
  `stack:astro`, `stack:<host>`, `concern:a11y`, `concern:e2e-testing`. See
  [../modules.md](../modules.md) for resolution.

## Persistence

L0 only. Text, image lists and links live in code or one typed data file. A form service,
analytics or a newsletter tool keeps its own data outside the site; list each one in
`state.md` with what it collects, so P4 can add a privacy note if needed.

## Phases in showcase

### P0 Define (light)

- `SPEC.md` with goal, pages, acceptance criteria and non-goals. Acceptance criteria are
  about what the visitor can do and see ("WHEN a visitor opens the page on a phone, THE
  SITE SHALL show the name, the role and the contact link without scrolling").
- The contract is the **page content model**: sections, copy, image list, links, as a
  typed object with limits (headline length, image count). Fixtures are the real copy plus
  one with long text and one with missing optional images.
- Visual direction: collect two or three reference sites the user likes and the words they
  use for the feel. Decide whether P1 tries two or three directions in parallel.
- Budgets written as requirements: a performance budget (Core Web Vitals targets and page
  weight; check current docs for thresholds) and the accessibility baseline (WCAG AA).
- No permission model, no data model beyond the content model; G-P0-04 is satisfied by one
  line stating "no stored data; forms are third-party".

### P1 Frontend (main phase)

1. **Visual direction through `concern:visual-design`.** Invoke the module from
   `modules.json` (normally `frontend-design:frontend-design`): it asks for theme,
   audience and main task, writes a token plan before code and checks the plan against
   stock AI looks. If the module is not installed, say so and use the fallback below.
2. **Directions in parallel.** When the user has no clear preference, build two or three
   directions as static pages on the real copy, screenshot each at phone and desktop width,
   and let the user pick. Record the choice and the user's words under `## Decisions`.
3. **Tokens in one place**: colours, type scale, spacing, radii, one breakpoint set.
4. **Media**: modern image formats sized per breakpoint with `sizes`, explicit width and
   height (or aspect ratio), the largest above-the-fold image in the initial HTML and not
   lazy-loaded, fonts subset and self-hosted or preloaded. Large originals stay out of the
   repository.
5. **Motion**: animate transforms and opacity only; every animation respects
   `prefers-reduced-motion`; no content hidden behind an animation that may not run.
6. **Discoverability**: title and description per page, canonical URL, Open Graph image,
   sitemap, `robots.txt` that does not block CSS or JS, a real 404 page.
7. **Budgets in CI**: run a Lighthouse-style audit and an automated accessibility scan
   against the built site or the preview URL in CI, failing on the budgets from P0.

**Fallback when no visual-design module is available:** before any code, write a token
plan (four to six colours with contrast checked, two type families at most, spacing scale,
an ASCII wireframe per page, three design principles in the user's words); compare it with
the brief and with common stock looks (generic SaaS card grids, gradient blobs, all-caps
eyebrow labels) and change anything that reads as a default; then build; then critique the
screenshots against the brief and fix the three weakest points.

### P2 and P3

Skipped. A form proxy or any server route is a recorded exception (see "Boundary cases").

### P4 Launch

Domain over HTTPS, the audits rerun on the production URL, social previews checked with a
link-preview tool, security headers on the host, monitoring reduced to an uptime check and
an error alert if there is any script. Rollback is a redeploy of the previous commit.
G-P4-08 (data export) is N/A for L0: mark it `[-]` with the reason.

## Gate additions

Inside existing gate IDs (track in `state.md`):

- **G-P0-03**: `SPEC.md` names the call to action and the reference sites.
- **G-P0-05**: the page content model parses the real copy and rejects the over-limit
  fixture.
- **G-P1-03**: the user picked a visual direction from screenshots or previews and
  confirmed it on a phone.
- **G-P1-07**: includes reduced motion: with reduced motion on, nothing moves and nothing
  is hidden.
- **G-P1-08**: trivially true without secrets; keep the scan so a later form key is caught.
- **G-P4-07**: metadata, Open Graph image, sitemap and robots load on production.

One new gate item for this category, because no existing item covers measured budgets:

- [ ] **G-P1-SHOW-01** (CI, preview) The performance and accessibility audits run in CI
  against the built site or the preview, and pass the budgets written in P0.

## Upgrade path

| To | Trigger | What to add |
|---|---|---|
| [content](content.md) | Pages or projects are added regularly | Content collection with a schema and CI validation; move items out of layout code |
| [utility](utility.md) | Visitors need to compute or enter something | Pure logic module with unit tests; browser storage with export |
| [data-app](data-app.md) | Visitors save data that follows them, or log in | Data model with permissions, P2, P3 |

Record the upgrade under `## Decisions`, change `category:` and `persistence:` in
`state.md`, and re-enter the first phase the new category adds (see
[README.md](README.md)).

## Modifiers

- **`+commerce`**: link to a hosted checkout or payment link; no card data, no cart code.
  Never on GitHub Pages, whose terms exclude commercial sites, and check the chosen host's
  plan allows commercial use. One live purchase and refund in P4.
- **`+community`**: user content from many people cannot live on a static site. It forces
  [data-app](data-app.md) at L4; re-route.

## Pitfalls to load

```
node <skill-dir>/scripts/pitfalls.mjs query --category showcase --phase <P> --stack astro,<host> .web-coding
```

Use `vite-react` instead of `astro` for the alternative stack. Topics that matter most:
[../pitfalls/frontend.md](../pitfalls/frontend.md) (images, fonts, motion, metadata,
sitemap, soft 404, contrast),
[../pitfalls/deploy.md](../pitfalls/deploy.md) (host terms, domains, image quotas,
large files in the repository),
[../pitfalls/ci-testing.md](../pitfalls/ci-testing.md) (audits in headless CI),
[../pitfalls/remote-workflow.md](../pitfalls/remote-workflow.md).
