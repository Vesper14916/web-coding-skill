# The Reality Rift

A personal site with two faces. The Editorial Research Desk (warm paper, fine grid,
magazine type) and the Cinematic Observer (black, neon, rain) share one screen; a luminous
tear lets the visitor drag one world over the other, and every piece of content changes into
its other side at the same place.

Built with the [web-coding skill](../../plugins/web-coding/skills/web-coding/SKILL.md) as its
first real project. Process state: [`.web-coding/state.md`](.web-coding/state.md). Spec (in
Chinese): [`SPEC.md`](SPEC.md).

## How it works

- **Content** lives in [`data/content.json`](data/content.json), validated by the zod
  contract in [`core/contract/schema.ts`](core/contract/schema.ts) before every build. Every
  block has a `paper` and a `night` face.
- **Two DOM layers** render the same page; each cell holds both faces stacked, with the
  other layer's face hidden, so both layers share one geometry. The night layer is clipped
  by a CSS `polygon()` that follows the seam (`core/rift/seam.ts`). All text stays real,
  selectable DOM.
- **WebGL2**, two canvases on one helper (`ui/rift/gl.ts`):
  - `ui/rift/skyline.ts` paints a Manhattan panorama once into two textures (Lower
    Manhattan near, Midtown far; simplified landmark silhouettes, sparse windows).
  - `ui/rift/scene.ts` draws the night world behind the night text from those textures:
    sky glow, haze on Midtown, the Empire State's colour-changing crown, aviation beacons,
    the East River's rippling reflections, rain, drops on the glass that refract the city.
    The canvas is fixed inside the night layer, so the layer's clip-path cuts it along the
    seam. Scrolling pans the city; narrow screens fit the skyline to their width.
  - `ui/rift/shader.ts` draws only light over the DOM: the seam with chromatic fringes, the
    gravity lens near the cursor, sparks, grain.
  Without WebGL the seam falls back to a CSS line and the night side to a gradient
  (`/?nowebgl` forces it; `/?hq` pins full quality for screenshots on software WebGL).
- **Ink feathering**: near the seam both faces' text and cards fade out (CSS masks driven
  by `--ink`), while the paper and the city stay cut sharply, so half a paper word never
  meets half a night word. The hero gets a wider feather for its large letters.
- **Opening**: on load the rift tears in from the edge, sweeps across to show the night
  side, then settles at about two thirds (`INTRO` in `ui/rift/RiftExperience.tsx`). Any
  input takes over at once; reduced motion skips it.
- **Accessible**: the rift is a keyboard slider (arrows, Home/End, Enter toggles), the
  layer that covers less of the screen is hidden from screen readers, reduced motion stops
  every animation, and phones get a horizontal rift and a toggle button.

## Run

```bash
npm ci
npm run dev        # http://localhost:3000
npm run check      # validate → typecheck → lint → unit tests → build
npm run e2e        # browser tests for every acceptance criterion (Playwright, headless)
```

In a cloud container whose preinstalled Chromium does not match Playwright, run
`E2E_BROWSER_PATH=<path to chrome> npm run e2e`.

## Deploy (owner)

1. Optional: move the site into its own repository:
   `git subtree split --prefix sites/reality-rift -b reality-rift`, then push that branch to
   a new empty repository as `main`.
2. Import the repository in Vercel (framework preset Next.js; root directory
   `sites/reality-rift` if it stays in this repository). No environment variables needed.
3. Before turning on search indexing, do the privacy review below, then remove the
   `X-Robots-Tag` header in `next.config.ts` and the `robots` metadata in `app/layout.tsx`.

## Privacy review before launch (owner)

- Read every line of `data/content.json`: nothing that identifies you, your places, dates
  or people you know; the interests together are acceptable to show.
- No links, contact details or social embeds were added without your decision.
- No analytics or third-party requests (the e2e test `AC-10` checks this).
- Rollback: Vercel's instant rollback restores the previous deployment; there is no
  database, so nothing else needs rolling back.
