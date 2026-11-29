# Local pitfalls — The Reality Rift

Lessons learned in this project, in the web-coding pitfall format. The core loads these
together with its own base when it queries pitfalls for a phase. General lessons can be
sent upstream to `web-coding-skill` by PR at P4.

Lessons that became checks are not repeated here: route types before typecheck (`typecheck`
script), the relative-import layer rule (`tests/layering.test.ts`), and token contrast
(`e2e/a11y.spec.ts` plus the table in the P1b reviewer record).

### WCL-001 · Layers drift apart under a clipped reveal
- applies: showcase · phase: P1b · stack: nextjs · severity: P1
- symptom: two stacked layers that a moving clip reveals stop lining up further down the page
- cause: each layer laid out its own copy, so different text lengths gave different heights
- rule: Render both faces in every cell of both layers, stacked in one grid area, and hide the other face with `visibility: hidden`, so the layers share one geometry.
- check: test: e2e `AC-02` asserts the night and paper hero titles have the same top within 1 px
- source: M5 dogfood D-13

### WCL-002 · Text effects that change line width
- applies: showcase · phase: P1b · stack: any · severity: P2
- symptom: a title re-wraps for a moment while it decodes and shifts everything below it
- cause: scramble glyphs were wider than the letters they replaced
- rule: Animate text with glyphs of similar width (same-case random letters) or reserve the final size before animating.
- check: review: record a screenshot mid-animation and compare the title's line count with the final state
- source: M5 dogfood D-14

### WCL-003 · WebGL never runs in headless tests
- applies: showcase · phase: P1b · stack: any · severity: P1
- symptom: browser tests pass while the shader path was never exercised (the CSS fallback ran instead)
- cause: headless Chromium has no GPU and disables WebGL unless software rendering is allowed
- rule: Launch test browsers with software WebGL (`--use-angle=swiftshader --enable-unsafe-swiftshader`) and assert the WebGL path is active in one test.
- check: test: e2e `AC-01` with a `.rift--css` count of 0 on the default page
- source: M5 dogfood D-17
