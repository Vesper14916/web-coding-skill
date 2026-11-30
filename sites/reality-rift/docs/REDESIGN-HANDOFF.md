# Reality Rift v2 redesign: handoff

Written 2026-11-30 at the end of the session that started the redesign, because the
subscription was about to expire. Branch: `claude/intelligent-dijkstra-4rulbc`. Read this,
then `.web-coding/state.md`, then `core/contract/schema-v2.ts`.

## Why the redesign

The owner reviewed v1 and rejected its core idea. v1 showed **the same content** on both
sides of the rift: a paper card on the left turned into a film scene, joke or metaphor on
the right (the "dimension translation" from the original Drive brief). The owner wants:

1. **Two worlds with different content.**
   - **Left, the Desk**: the rational, everyday self (warm paper, editorial).
   - **Right, the Night**: the emotional, wild self (black, neon, the Manhattan scene stays).
2. **Every category is its own page.**
   - The home page only shows "reels": entry cards with a one-line intro.
   - Clicking a reel opens the category's page: an intro, then its content.
3. **The rift is a split screen, and dragging changes the ratio.** Both worlds are on screen
   at once. Dragging all the way gives one world the whole screen.
4. **About / Bio sits in the middle, on the rift.**
   - On the home page it is a small window riding on the seam.
   - It opens `/about`: a page that is half desk, half night.

Owner decisions (2026-11-30, chat):
- **Classification**: final as listed below.
- **Granularity**:
  - A first-level category is a page.
  - Sub-headings are sections inside the page (with an in-page table of contents), never pages.
- **Travel** is the most important page. Its departures board shows **TOKYO** as the latest
  departure (city name only, no dates). The owner accepted that this is the one real
  whereabouts on the site; re-check it in the pre-launch privacy review.
- **Photos**: no upload UI.
  - The owner adds files to `public/photos/` plus one entry in `data/photos.json`.
  - The build rejects files with GPS metadata.
- **The Manhattan night scene stays as it is.** Do not redraw it.
- **Night copy must never invent experiences, quotes or favourites** (material §9.4).
  - No detective or noir voice.
  - Humour only in small easter eggs.
  - The old v1 night copy (scenes, quips) is retired.
- **Reuse existing work**: the travel modules (departures board, boarding passes, stamps,
  route), the opening sequence, the WebGL seam, the scene, the tests and the deploy setup.

## Information architecture (final)

| World | Page (slug) | Sections inside the page |
|---|---|---|
| desk | Markets (`markets`) | mechanisms · companies · timing · bottlenecks · open questions |
| desk | Science & engineering (`science`) | AI meets science · information · physical world · systems · boundary |
| desk | Building (`building`) | 8 directions · how each piece is told · what I care about |
| desk | Mental models (`models`) | 15 lenses · exploration loop |
| desk | Method (`method`) | learning · research · long form · working with AI · growth |
| desk | Body (`body`) | why it matters · house rule (no metrics, ever) |
| middle | About (`/about`) | desk half + night half, tags |
| night (feature) | **Travel** (`travel`) | departures board (TOKYO first) · field notes route with stamps and tickets · language · how I want to travel · photo gallery |
| night · frames | Photography (`photography`) | what makes a frame · 5 galleries (empty frames until photos are added) |
| night · frames | Film & series (`film`) | reference points · drawn to · shelf note |
| night · frames | Games (`games`) | worlds · good rules create possibilities |
| night · frames | Reading (`reading`) | five shelves · in the original · note |
| night · frames | Music (`music`) | listening · tracklist (empty on purpose until the owner adds songs) |
| night · mind | Intelligence (`intelligence`) | follow · understanding or statistics · AGI · minds and machines · open questions |
| night · mind | Life & freedom (`freedom`) | freedom · measure a life · rest and rhythm · one world many systems · lines |
| night · mind | Garden (`garden`) | 26 essay seeds with maturity · short thoughts · rabbit holes |

URLs: `/`, `/desk/<slug>`, `/night/<slug>`, `/about`.

## State of the work

Done and pushed:
- `core/contract/schema-v2.ts`: the v2 contract (pages, sections with a `kind`, items,
  groups, about, thoughts, now). It sits **next to** the live v1 `schema.ts`, so the build
  stays green until the switch.
- `core/contract/photos.ts`: the photo list contract and `hasGpsMetadata()` (JPEG, PNG and
  WebP EXIF; looks for the GPS IFD tag 0x8825).
- `data/content-v2.json`: all 15 pages written from the owner's content library (Drive:
  "personal website plan md(claude look at here).md"), plus `data/photos.json` (empty).

Also done and pushed (by two Haiku subagents, reviewed by building, screenshots and checks):
- Detail pages:
  - `server/dal/content-v2.ts`
  - `app/desk/[slug]/page.tsx`, `app/night/[slug]/page.tsx`, `app/about/page.tsx`
  - `ui/page/PageView.tsx` with all nine section kinds, and `ui/page/page.css` (`pg-` prefixed)
- The travel page already looks right: the departures board with TOKYO first, field notes on
  a route with stamps and boarding passes, language, travel principles, empty photo frames.
- Validation and tests:
  - `scripts/validate-data.ts` checks v2 and the photo list, including missing files and GPS
    metadata.
  - `core/fixtures/v2.ts`: 16 invalid fixtures.
  - `tests/contract-v2.test.ts`, `tests/photos.test.ts`.
  - `npm run check` passes (68 tests, 22 static pages) and `wc-check` passes.

Known issues found at the end:
- **Unknown slugs return status 200.** `/night/nope` shows the not-found UI but answers 200,
  not 404; this is probably the cacheComponents partial-prerender shell. Check
  `node_modules/next/dist/docs` for `notFound()` with Cache Components, and add an e2e test.
- **No screenshot review yet** of the desk pages, About or the phone layouts (one quick look
  only). The board tiles may need a smaller font at 375 px.
- **The home page (`/`) is still v1**, and no link from it reaches the new pages yet. Step 2
  below.

## Next steps, in order

1. **Review and finish the detail pages.**
   - Run `npm run check`.
   - Open every page at 1440 px and 375 px.
   - Make the travel page the showcase: reuse the board, ticket and stamp styles from
     `app/globals.css` (sections "Travel: the route" and the board styles).
2. **Rebuild the home page as a split screen** (`ui/rift/RiftExperience.tsx`). Plan:
   - Keep the two stacked `rift__layer`s, the clip-path seam, the opening, the WebGL seam
     and the scene.
   - Make each layer `position: fixed; inset: 0; overflow-y: auto`, so each world scrolls on
     its own.
   - Paper content is padded to the left region: `padding-right: calc(100vw - var(--seam))`.
   - Night content is padded to the right region: `padding-left: var(--seam)`.
   - `--seam` is already set each frame. The content reflows as the rift moves; the home
     content is small, so this is cheap. On phones the same works vertically.
   - Pass the scene `scroll` from the night layer's `scrollTop`, not `window.scrollY`.
   - Delete the ink feathering and the shared-geometry `Spread`/`Duo` code; the two sides
     no longer share geometry.
   - A side narrower than about 220 px collapses to a vertical label ("DESK" / "NIGHT") and
     gets `inert`.
   - Desk pane: head (`site.desk`) and the 6 desk reels.
   - Night pane: head (`site.night`), a large Travel entry with a mini departures board,
     then the two groups with their reels, and the Now panel.
   - The About window rides the seam: a small card straddling the line, half paper, half
     night, with `about.short` and a link to `/about`.
   - Support `/?side=night` and `/?side=desk` (start the rift mostly open to that side),
     used by the cross links on detail pages.
   - Night detail pages could reuse `createSceneRenderer` from `ui/rift/scene.ts` as a fixed
     background (optional).
3. **Switch over**:
   - Make `schema-v2.ts` the contract and `content-v2.json` the data (rename to
     `schema.ts` / `content.json`).
   - Delete the v1 `Spread.tsx` and its CSS (sections, folds, duo, hero, thought).
   - Update `core/fixtures`, the DAL, `validate-data.ts`, and `contract-version: 2.0.0` in
     `.web-coding/state.md`.
   - Grep for leftovers: `Spread`, `Duo`, `folds`, `ink`.
4. **Rewrite `SPEC.md` acceptance criteria** (Chinese, owner-facing) for v2, then the e2e
   tests:
   - Home split and drag (keyboard slider Home/End, still `aria-valuenow`).
   - Every reel opens its page, and an unknown slug returns 404.
   - Travel board has TOKYO.
   - Axe on home, one desk page and one night page.
   - Keep AC-10 (privacy headers, no third-party requests, noindex), the JS budget, reduced
     motion, `?nowebgl` and the phone layout.
5. **Three rounds of screenshot review** (desktop and phone, both worlds), then push. CI is
   `.github/workflows/site-reality-rift.yml`.

## Lessons from this session (keep)

- **Performance:** `content-visibility: auto` on long sections was needed. Without it, moving
  the seam re-rasterised the whole page in software rendering (about 3 fps).
- **Parallel sessions:** two sessions editing the same site in parallel caused an
  integration pass. Let one session own a change, and merge before starting the next.
- **Verify deploy steps before handing them over:** Vercel's root-directory picker could not
  select `sites/reality-rift`.
  - The working path is `git subtree split --prefix sites/reality-rift -b reality-rift`,
    then push to the owner's private repository `Vesper14916/reality-rift` (`main`) and
    import that in Vercel.
  - The owner runs that from their own machine; a cloud session can only push to
    `web-coding-skill`.
