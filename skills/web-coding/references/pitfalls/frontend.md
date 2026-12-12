# Frontend pitfalls

UI state, rendering, accessibility, performance and SEO. Entry format: see `README.md`.
Query: `node scripts/pitfalls.mjs query --category <c> --phase P1`.

### WC-FE-001 · Corrupt browser storage crashes the whole app
- applies: utility, data-app, ai-app · phase: P1 · stack: any · severity: P1
- symptom: one bad value in `localStorage` or `sessionStorage` makes a provider in the root layout throw, and every page renders blank
- cause: data read back from storage was only shallow-checked (top-level shape), then trusted
- rule: Parse everything read from browser storage with the same schema used to write it (`safeParse`), discard the whole value on any failure, and never let a root-level provider throw on bad stored data.
- check: test: component test seeding storage with invalid JSON, wrong shape, and stale shape renders root layout with no throw and empty state
- source: Atlas audit FE-01 (0d15b47)

### WC-FE-002 · One piece of state shown in several places disagrees
- applies: utility, data-app, ai-app · phase: P1 · stack: any · severity: P1
- symptom: after a save, three widgets that show the same item display three different versions
- cause: each component read its own copy of server props instead of one merged client state
- rule: Give each piece of shared state a single provider as its source of truth and make every component that displays it read from there.
- check: test: component test saving through one widget asserts every other widget showing the item updates
- source: Atlas audit FE-02

### WC-FE-003 · Streaming output cannot be stopped and is lost on error
- applies: ai-app · phase: P1 · stack: any · severity: P1
- symptom: no stop button; when the stream breaks, the text already received disappears
- cause: the streaming `fetch` had no `AbortController`, and the UI replaced partial content with an error message
- rule: Give every streaming request an `AbortController` and a visible stop control, keep the partial text on abort or error, and treat `AbortError` as a normal stop rather than a failure.
- check: test: e2e test starting a stream, clicking stop after the first chunk, asserting partial text stays and no error banner appears
- source: Atlas audit FE-03 · user guide g5

### WC-FE-004 · Closing a panel throws away unsaved input
- applies: utility, data-app, ai-app · phase: P1 · stack: any · severity: P1
- symptom: switching tabs, clicking the backdrop or pressing Escape unmounts a panel and loses a long conversation or draft
- cause: tabs were rendered conditionally and close actions did not check for unsaved content
- rule: When a panel holds unsaved input, ask before closing on backdrop, Escape and close button, register `beforeunload`, and keep tab panels mounted (hidden) instead of rendering them conditionally.
- check: test: e2e test typing into the panel, pressing Escape expects confirmation; switching tabs and back preserves the text
- source: Atlas audit FE-04

### WC-FE-005 · Overlapping dialogs and save races
- applies: utility, data-app, ai-app · phase: P1 · stack: any · severity: P2
- symptom: a second modal dialog covers the toast layer, an old draft overwrites prefilled data, and closing during a save leaves the app in a half-saved state
- cause: several modal dialogs in the top layer at once, no documented precedence for prefill sources, close allowed while a save is pending, callbacks firing after unmount
- rule: Open one modal dialog at a time, write down which prefill source wins, block closing while a save is in flight, and ignore callbacks that arrive after unmount.
- check: test: component test triggering close during a pending save keeps dialog open and unmounting during save causes no state update
- source: Atlas audit FE-05

### WC-FE-006 · Unmount flag stuck after Strict Mode replays an effect
- applies: any · phase: P1 · stack: nextjs, vite-react · severity: P2
- symptom: in development a save spinner never stops; production works
- cause: a "gone" ref was set to true in the effect cleanup but never reset in the effect setup, so Strict Mode's mount-unmount-mount left it true
- rule: When a ref tracks mounted state, reset it at the start of the effect setup, and render component tests inside `<StrictMode>`.
- check: test: component test wrapped in `<StrictMode>` performs a save and asserts the spinner clears
- source: Atlas 47b1cd5

### WC-FE-007 · Colour contrast below WCAG AA
- applies: any · phase: P1, P4 · stack: any · severity: P2
- symptom: badge text and muted labels are hard to read; an audit finds many token pairs below AA, worst in dark mode
- cause: tokens were chosen by eye, badge text and background were never checked as a pair, and dark mode was made by lowering opacity
- rule: Check every text/background token pair against WCAG AA (check current WCAG for the ratios) in both colour schemes, define dark mode with semantic colour tokens instead of opacity, and re-run the check whenever the palette changes.
- check: test: Playwright with `@axe-core/playwright` running `color-contrast` under both light and dark colour schemes on every page
- source: Atlas audit FE-06 · user guide g3 · WCS-01 §3.1

### WC-FE-008 · Number parsing in the display layer is too loose
- applies: any · phase: P1 · stack: any · severity: P2
- symptom: `","` is read as 0, `"1.2.3"` passes as a number, `1e-3` is rejected
- cause: ad-hoc `parseFloat` and replace chains instead of a defined grammar
- rule: Parse displayed numbers with one strict pattern (allowing the separators and exponent forms you need) and pass every result through `Number.isFinite`.
- check: test: table-driven unit test with `","`, `"1.2.3"`, `"1e-3"`, `"1,234.5"`, `""`, `"NaN"`
- source: Atlas audit FE-07

### WC-FE-009 · No not-found, error and global-error pages
- applies: any · phase: P1 · stack: nextjs · severity: P1
- symptom: an unknown URL or a render error shows the framework default page or a blank screen
- cause: the special route files were never added
- rule: Add `not-found`, `error` and `global-error` route files on day one of an App Router project.
- check: test: e2e test visiting `/does-not-exist` expects status 404 and custom page; `app/not-found.*`, `app/error.*`, and `app/global-error.*` exist
- source: Atlas audit FE-08

### WC-FE-010 · Static params lock out records created later
- applies: content, data-app · phase: P1 · stack: nextjs · severity: P1
- symptom: a record added after the build returns 404
- cause: `dynamicParams = false` was set while storage was expected to become dynamic
- rule: Do not set `dynamicParams = false` unless the data set is guaranteed never to change between builds.
- check: review: `rg -n "dynamicParams\s*=\s*false"` reviewed against the storage plan; add e2e test for a post-build ID once storage is runtime
- source: Atlas audit FE-09

### WC-FE-011 · A ticking timer re-renders the whole tree
- applies: any · phase: P1 · stack: any · severity: P2
- symptom: the page stutters every second; profiling shows the root re-rendering
- cause: a 1 Hz clock lived in a high-level component, with a stale closure and no cleanup
- rule: Isolate live clocks and other high-frequency timers in a small leaf component, use functional state updates, and return a cleanup that clears the interval.
- check: test: render-count test showing parent does not re-render on each clock tick; review `rg -n "setInterval"` for paired `clearInterval`
- source: Atlas audit FE-12 · user guide g2

### WC-FE-012 · Day arithmetic breaks across daylight-saving changes
- applies: any · phase: P1 · stack: any · severity: P1
- symptom: dates shift by one day around DST transitions
- cause: "next day" computed by adding 86,400,000 ms
- rule: Build calendar dates from local calendar fields (year, month, day) instead of adding fixed millisecond offsets.
- check: test: unit test run with `TZ` set to a DST-observing zone stepping across both DST transition dates
- source: Atlas audit FE-12

### WC-FE-013 · Interactive targets too small
- applies: any · phase: P1 · stack: any · severity: P2
- symptom: icon buttons and chips are hard to hit on a phone
- cause: compact controls with no minimum hit area
- rule: Give every interactive target a hit area of at least 24 × 24 CSS px (check current WCAG target-size criterion), using padding or a pseudo-element when the visual is smaller.
- check: test: axe `target-size` rule or Playwright test asserting interactive bounding boxes >= 24 × 24 CSS px at a 375 px viewport
- source: Atlas audit FE-13 · WCS-01 §3.1

### WC-FE-014 · Tooltips that cannot be dismissed
- applies: any · phase: P1 · stack: any · severity: P2
- symptom: a tooltip stays after the pointer leaves, cannot be closed from the keyboard, and screen readers do not announce it
- cause: hover-only implementation without focus, Escape or ARIA wiring
- rule: Show tooltips on hover and focus, hide them on pointer leave, blur and Escape, and link them with `aria-describedby`.
- check: test: e2e test verifying tooltip hover/leave/focus/Escape behaviour and axe pass
- source: Atlas audit FE-13

### WC-FE-015 · Breakpoints scattered as magic numbers
- applies: any · phase: P1 · stack: any · severity: P3
- symptom: layouts switch at slightly different widths in different components
- cause: breakpoints written inline in each file
- rule: Define breakpoints once as shared constants or tokens and use only those.
- check: review: `rg -n "@media|min-width|max-width" src app` lists only shared breakpoint token values
- source: Atlas audit FE-13

### WC-FE-016 · Tabs without roles and keyboard support
- applies: any · phase: P1 · stack: any · severity: P2
- symptom: screen readers do not announce tabs; arrow keys do nothing; a carousel index runs past the end
- cause: tabs built from plain buttons and divs
- rule: Implement tabs with `role="tablist"`/`tab`/`tabpanel`, `aria-controls`, roving `tabIndex` and arrow-key handling, and clamp carousel indices to the valid range.
- check: test: e2e test pressing ArrowRight/ArrowLeft/Home/End on the tablist; axe passes
- source: Atlas audit FE-14

### WC-FE-017 · Focus indicator removed globally
- applies: any · phase: P1 · stack: any · severity: P1
- symptom: keyboard users cannot see where focus is
- cause: a global `*:focus { outline: none }` or equivalent reset
- rule: Never remove focus outlines globally; style `:focus-visible` with a clearly visible outline and remove it only for pointer focus.
- check: test: e2e test tabbing through the page and screenshotting the focused element; review `rg -n "outline:\s*(none|0)" -g '*.css' -g '*.tsx'`
- source: Atlas audit FE-15 · user guide g1

### WC-FE-018 · No skip link and broken heading order
- applies: any · phase: P1 · stack: any · severity: P2
- symptom: keyboard users tab through the whole header on every page; headings jump from h1 to h3
- cause: no "skip to main content" link; headings picked for size, not structure
- rule: Add a skip link to the main landmark and keep heading levels sequential; use CSS for size.
- check: test: axe rules `bypass` and `heading-order` pass on every page
- source: Atlas audit FE-15

### WC-FE-019 · Shortcut submits while an input method is composing
- applies: utility, data-app, ai-app · phase: P1 · stack: any · severity: P1
- symptom: pressing Enter to confirm a CJK candidate sends the message; Ctrl+Enter also inserts a newline
- cause: key handlers ignore `isComposing` and do not call `preventDefault`
- rule: In keyboard shortcut handlers return early when `event.isComposing` is true and call `preventDefault` when the shortcut is handled.
- check: test: unit test dispatching `keydown` Enter with `isComposing: true` (no submit) and Ctrl+Enter (submit, no newline)
- source: Atlas audit FE-15

### WC-FE-020 · Motion ignores reduced-motion preference
- applies: any · phase: P1 · stack: any · severity: P2
- symptom: animations, smooth scrolling and typing indicators play for users who asked for reduced motion
- cause: no `prefers-reduced-motion` branch in CSS or JS
- rule: Give every animation and smooth scroll a reduced-motion branch (global CSS fallback plus a `matchMedia` check in JS) that still shows the final state.
- check: test: Playwright test with `page.emulateMedia({ reducedMotion: 'reduce' })` asserting final values are visible and no transition runs
- source: Atlas audit FE-16 · user guide g6

### WC-FE-021 · Polling that overlaps, goes stale and cannot be cancelled
- applies: utility, data-app, ai-app · phase: P1 · stack: any · severity: P2
- symptom: duplicate requests stack up, the poller ignores new props, the same notice appears twice
- cause: no in-flight guard, props captured once, no abort on unmount
- rule: Guard pollers against re-entry, abort the in-flight request on unmount or prop change, and de-duplicate notices.
- check: test: unit test with a slow fake fetch asserting one request in flight and abort on unmount
- source: Atlas audit FE-18

### WC-FE-022 · Relative time breaks on invalid or future dates
- applies: any · phase: P1 · stack: any · severity: P3
- symptom: "NaN days ago" or "in -3 minutes"
- cause: relative-time helper assumes a valid past timestamp
- rule: Make relative-time helpers handle invalid, missing and future timestamps explicitly.
- check: test: unit test of relative-time helper with `"not-a-date"`, `null`, and a future timestamp
- source: Atlas audit FE-18

### WC-FE-023 · Inline styles and !important bypass the design system
- applies: any · phase: P1 · stack: any · severity: P3
- symptom: a redesign leaves odd colours and spacing behind; undefined class names linger
- cause: one-off inline styles, `!important` and leftover class names
- rule: Style only through design tokens and component classes; remove unused and undefined class names when a component changes.
- check: review: `rg -n "style=\{\{|!important" src app` reviewed in each PR
- source: Atlas audit FE-19

### WC-FE-024 · Character animations assume ASCII
- applies: showcase, content, data-app · phase: P1 · stack: any · severity: P3
- symptom: a rolling-digit or letter-scramble effect jitters or breaks on CJK, emoji or accented text
- cause: the animation only has glyphs for ASCII and splits strings by UTF-16 unit
- rule: Check the character set before animating text and render characters outside the animated set statically; split by code point.
- check: test: component test with a CJK string and an emoji verifying clean rendering without broken glyphs
- source: Atlas audit FE-20

### WC-FE-025 · Headless screenshots render missing glyphs
- applies: any · phase: P1 · stack: any · severity: P3
- symptom: design screenshots from a cloud container show boxes instead of CJK text
- cause: the headless browser environment has no CJK fonts installed
- rule: Install the fonts the site's languages need (for CJK, Noto CJK) in the screenshot environment and look at the first screenshot before sharing a batch.
- check: review: `fc-list | grep -i cjk` in the container and inspect above-the-fold screenshot for missing glyphs
- source: Atlas 4f393f8

### WC-FE-026 · Hydration mismatch from values that differ per render
- applies: any · phase: P1 · stack: nextjs, astro · severity: P1
- symptom: React hydration errors in the console; content flickers or event handlers do not attach
- cause: `Date.now()`, `toLocaleString()`, `Math.random()`, `window`, `localStorage` or `matchMedia` read during render on both server and client
- rule: Read time, randomness, locale and browser-only APIs in an effect after mount; use `suppressHydrationWarning` only on a single leaf node.
- check: test: Playwright run against a server started with different `TZ` and `LANG` than the browser failing on any `pageerror` or hydration console message
- source: user guide g2

### WC-FE-027 · Focus hidden under sticky header or footer
- applies: any · phase: P1 · stack: any · severity: P2
- symptom: tabbing moves focus to an element covered by a sticky bar
- cause: no scroll padding for fixed bars
- rule: Set `scroll-padding-top` and `scroll-padding-bottom` to the sticky bars' heights.
- check: test: e2e test tabbing through the page asserting the focused element's bounding box does not intersect sticky bars
- source: user guide g1 · WCS-01 §3.1

### WC-FE-028 · Focus not moved after client-side navigation
- applies: any · phase: P1 · stack: nextjs, vite-react · severity: P2
- symptom: after a client route change, keyboard focus stays on the old link and screen readers get no context
- cause: route announcers only announce; they do not move focus
- rule: After a client-side route change, move focus to the new page's main heading (`tabIndex={-1}`).
- check: test: e2e test navigating via a link asserting `document.activeElement` is the new page's h1
- source: user guide g1

### WC-FE-029 · Modal that does not trap focus
- applies: any · phase: P1 · stack: any · severity: P1
- symptom: Tab leaves the dialog into the page behind it; Escape does nothing
- cause: `<dialog open>` or `show()` instead of `showModal()`, or a custom modal without `inert` on the background
- rule: Open modals with `<dialog>` and `showModal()`, or set `inert` on the background of a custom modal.
- check: test: e2e test pressing Tab ten times inside the modal keeps focus trapped and Escape closes it
- source: user guide g4 · Atlas audit FE-05

### WC-FE-030 · Slow earlier response overwrites a newer one
- applies: utility, data-app, ai-app · phase: P1 · stack: any · severity: P1
- symptom: typing fast in a search box ends with results for an older query
- cause: effects fire requests without cancelling the previous one
- rule: Abort the previous request in the effect cleanup, combine with a timeout signal, and ignore `AbortError` in the catch.
- check: test: Playwright `page.route` delaying the first request and answering the second immediately asserts UI shows the second result
- source: user guide g5

### WC-FE-031 · Untrusted HTML or Markdown rendered as markup
- applies: any · phase: P1, P2 · stack: any · severity: P0
- symptom: user or model content runs script, adds `javascript:` links or loads third-party images
- cause: `innerHTML`, `dangerouslySetInnerHTML`, `eval`, or a Markdown pipeline with raw HTML enabled and no sanitiser
- rule: Render untrusted text through the framework's escaping; for rich text use a maintained sanitiser placed right after any raw-HTML step, restrict link and image URLs to an allowlist, and do not modify HTML after sanitising.
- check: test: component/e2e test rendering `<img src=x onerror=alert(1)>` and `[x](javascript:alert(1))` with no script run and no `javascript:` href; review `rg -n "dangerouslySetInnerHTML|innerHTML\s*=|rehype-raw|eval\("`
- source: user guide c3 · WCS-01 §3.1

### WC-FE-032 · State-changing requests built from URL input
- applies: utility, data-app, ai-app · phase: P1 · stack: any · severity: P1
- symptom: a crafted link makes the page send a state-changing request to an attacker-chosen path
- cause: client code builds `fetch` URLs or bodies for mutations from `location.hash`, query parameters or DOM text
- rule: Never build the endpoint or parameters of a state-changing request from untrusted URL or DOM input; map allowed actions from a fixed table.
- check: test: e2e test with a crafted URL hash asserts no mutation request; review `rg -n "fetch\(.*(location|searchParams|hash)"`
- source: WCS-01 §3.1

### WC-FE-033 · No performance budget for Core Web Vitals
- applies: any · phase: P1, P4 · stack: any · severity: P2
- symptom: LCP, INP or CLS regress unnoticed until users complain
- cause: no measured budget and no check on the preview
- rule: Set budgets for LCP, INP and CLS at the current "good" thresholds (check current web.dev guidance) and measure them on the preview before merge.
- check: test: Lighthouse CI against the preview URL asserting `largest-contentful-paint` and `cumulative-layout-shift` across multiple runs
- source: WCS-01 §3.1 · WCS-02 topic 5

### WC-FE-034 · Largest image lazy-loaded or hidden from the initial HTML
- applies: any · phase: P1 · stack: any · severity: P2
- symptom: slow LCP on landing pages
- cause: the hero image uses `loading="lazy"`, a `data-src` swap, or is injected by script
- rule: Put the LCP image in the initial HTML as a real `<img src>`, do not lazy-load it, and give high fetch priority to at most one or two above-the-fold resources.
- check: test: Lighthouse audits `lcp-lazy-loaded` and `prioritize-lcp-image` pass on the preview
- source: WCS-01 §5 · WCS-02 topic 5

### WC-FE-035 · Media without reserved space shifts the layout
- applies: any · phase: P1 · stack: any · severity: P2
- symptom: content jumps as images, embeds and fonts load
- cause: no `width`/`height` or `aspect-ratio` on media; animations change `top`/`left`/`margin`
- rule: Reserve space for every image, video, iframe and embed, animate only `transform` and `opacity`, and use font fallbacks with matching metrics.
- check: test: Lighthouse CLS assertion on the preview; review `rg -n "<img(?![^>]*(width|fill))" -P`
- source: WCS-01 §5 · WCS-02 topic 5

### WC-FE-036 · Long main-thread tasks hurt interaction latency
- applies: utility, data-app, ai-app · phase: P1 · stack: any · severity: P2
- symptom: clicks feel delayed; INP is poor on mid-range phones
- cause: large synchronous renders or scripts, and interleaved DOM reads and writes forcing layout
- rule: Break work longer than about 50 ms into chunks that yield to the main thread, batch DOM reads before writes, and keep off-screen DOM small.
- check: test: Lighthouse Total Blocking Time or Chrome performance trace on the preview with CPU throttling
- source: WCS-01 §3.1

### WC-FE-037 · Basic accessibility failures on every page
- applies: any · phase: P1, P4 · stack: any · severity: P2
- symptom: missing `lang`, images without `alt`, inputs without labels, empty links and icon buttons without names
- cause: no automated accessibility baseline
- rule: Set `<html lang>`, give meaningful images `alt`, associate every control with a `<label>`, and give icon-only buttons and links an accessible name.
- check: test: axe scan of every route in CI and on the preview passes with zero violations
- source: WCS-01 §3.1

### WC-FE-038 · ARIA added where a native element exists
- applies: any · phase: P1 · stack: any · severity: P2
- symptom: clickable `div`s, broken `role="menu"` widgets, more accessibility errors than without ARIA
- cause: generated code adds roles and `aria-*` attributes without the matching keyboard behaviour
- rule: Use native `<button>`, `<a href>`, `<label>` and form elements first; add ARIA only for patterns native HTML lacks, with the full keyboard model.
- check: test: axe scan passes; review `rg -n "<div[^>]*onClick|role=\"(button|menu|link)\""`
- source: WCS-01 §3.1

### WC-FE-039 · Drag-only interactions and login forms that block paste
- applies: any · phase: P1 · stack: any · severity: P2
- symptom: users without fine pointer control cannot reorder items; password managers cannot fill the login form
- cause: dragging is the only way to move items; `onPaste` is blocked on credential fields
- rule: Offer a single-pointer or button alternative for every drag action, and allow paste and autofill on login and password fields.
- check: test: e2e test reordering with buttons only; review `rg -n "onPaste"` on auth forms
- source: WCS-01 §3.1

### WC-FE-040 · Responsive images without `sizes`
- applies: any · phase: P1 · stack: nextjs · severity: P2
- symptom: small cards download very wide images; image optimisation usage and bandwidth spike
- cause: without `sizes`, the generated `srcset` assumes full viewport width
- rule: Pass an explicit `sizes` for every `fill` or responsive image, and enable extra image formats only after weighing encode time and cache usage (check current docs).
- check: test: Lighthouse "Properly size images" audit on the preview; review `rg -n "<Image[^>]*fill" -P` for explicit `sizes`
- source: WCS-02 topic 5

### WC-FE-041 · Font variable maps to itself
- applies: any · phase: P1 · stack: nextjs · severity: P3
- symptom: the site silently falls back to a system font
- cause: the font loader's CSS variable and the theme variable have the same name, forming a self-reference
- rule: Give the font loader a distinct variable name (for example `--font-inter`) and map the theme's font variable to it.
- check: test: e2e test asserting `getComputedStyle(document.body).fontFamily` contains the intended font family
- source: WCS-02 topic 5

### WC-FE-042 · Social and SEO metadata lost on child pages
- applies: showcase, content, utility, public-seo · phase: P1 · stack: nextjs · severity: P2
- symptom: shared links show no image; relative OG image URLs break the build
- cause: no `metadataBase` in the root layout; child pages override `openGraph` and the shallow merge drops parent fields; metadata and an image route both declare OG images
- rule: Set `metadataBase` in the root layout, spread shared fields when a child overrides `openGraph` or `robots`, and declare OG images in one place per route segment.
- check: review: `curl -sA "Twitterbot/1.0" <preview>/<page> | grep -E "og:title|og:image|canonical"` verified for each page type
- source: WCS-01 §5 · WCS-02 topic 6

### WC-FE-043 · Missing pages return 200 (soft 404)
- applies: showcase, content, utility · phase: P1, P2 · stack: nextjs · severity: P2
- symptom: search engines index "not found" pages; status is 200
- cause: existence was checked after a streaming response had already sent status 200
- rule: Check that a resource exists before streaming starts, so missing content returns a real 404 or 410.
- check: test: e2e/curl test requesting a missing dynamic slug returns HTTP 404, not 200
- source: WCS-01 §3.1

### WC-FE-044 · Sitemap and canonical URLs broken or stale
- applies: showcase, content, public-seo · phase: P1, P4 · stack: astro, nextjs · severity: P2
- symptom: sitemap missing, relative or out of date; drafts listed; new posts never appear
- cause: the site URL is not configured; drafts are not filtered; on-demand routes are not added; the sitemap route is cached statically
- rule: Configure the absolute site URL, filter drafts out, add on-demand routes explicitly, and revalidate the sitemap when content changes; stay within current sitemap size limits (check current search engine docs).
- check: review: `curl -s <preview>/sitemap.xml` contains absolute URLs, no drafts, and newly added content
- source: WCS-01 §3.1 · WCS-02 topic 6

### WC-FE-045 · robots.txt used to hide pages, or blocking CSS and JS
- applies: any · phase: P1, P4 · stack: any · severity: P2
- symptom: private pages still appear in search results; pages render badly for crawlers
- cause: `Disallow` used instead of `noindex`; asset paths disallowed
- rule: Keep pages out of search with `noindex` (meta or `X-Robots-Tag`) or authentication, not `robots.txt`, and never disallow CSS or JS.
- check: review: `curl -s <site>/robots.txt` does not disallow CSS or JS; `curl -sI <site>/<private-page>` shows `x-robots-tag: noindex`
- source: WCS-01 §3.1

### WC-FE-046 · Private or personal sites indexable
- applies: data-app, ai-app, public-seo · phase: P1, P4 · stack: any · severity: P1
- symptom: a personal dashboard or app shell appears in search results
- cause: no site-wide `noindex` and no `robots.txt` disallow for a site that should never be public
- rule: For private sites set `noindex` site-wide and disallow all in `robots.txt`; for apps with a public landing page, mark every app route `noindex`.
- check: review: `curl -sI <production>/ | grep -i x-robots-tag` and `curl -s <production>/robots.txt` enforce noindex/disallow on private sites
- source: Atlas ada8e72 · WCS-02 topic 6

### WC-FE-047 · Wrong or missing language alternates
- applies: content, showcase, public-seo · phase: P0, P1 · stack: nextjs · severity: P2
- symptom: search engines show the wrong language version; hreflang points to missing pages
- cause: locale routing without prefixes disables automatic alternates; slugs differ per language
- rule: When slugs differ per language or locale prefixes are off, emit `alternates.languages` and a self-referencing canonical per page yourself.
- check: review: `curl -sI <site>/en | grep -i "^link:"` and page `<head>` show one self-referencing canonical and valid hreflang alternates
- source: WCS-02 topic 6
