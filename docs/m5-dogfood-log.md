# M5 dogfood log · Reality Rift

Every friction point met while building the first real site with the skill. Each entry: what
happened, what the skill said, what was done, and the proposed change for M4b.

| ID | Phase | Friction | Done instead | Proposed change (M4b) |
|---|---|---|---|---|
| D-01 | P0 | The owner delegated every decision and gate ("do not stop to ask"). The skill has owner-only gates and no delegated mode. | Owner gates are checked by the agent on headless screenshots at phone and desktop width, marked `[x] (delegated)` with evidence, and listed for the owner to re-check later. | Add an `owner-delegated` mode: who stands in, what evidence, and a re-check list for the owner. |
| D-02 | P0 | The session cannot create a GitHub repository; the skill assumes one repository per site. | Site built in `sites/reality-rift/` inside this repository, with its own CI workflow filtered by path. | Say in P0 what to do without a repository: subdirectory + later `git subtree split`, or ask the owner once to create an empty repo. |
| D-03 | P0 | No Vercel access from the session, so no preview URL. | Headless Playwright screenshots in CI and locally replace the preview for now. | P0 walking skeleton needs a fallback when no host is connected. |
| D-04 | P0 | The owner's brief proposed Astro; the golden path is Next.js. | Next.js (static prerender), said once. | None; the rule worked. |
| D-05 | P0 | The brief is a heavy WebGL/GLSL showcase; the skill has no guidance for GPU effects (fallbacks, frame budget, reduced motion, low-power devices). | Decided case by case; see entries below. | Add a `creative-webgl` reference to showcase.md: progressive enhancement, no-WebGL fallback, frame budget, reduced motion, DOM text stays selectable. |
