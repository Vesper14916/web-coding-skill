# Pitfalls: headless e2e in cloud containers

Pitfalls for headless e2e (`references/e2e/`). Entries follow the web-coding pitfall format
(see `README.md`); IDs are `WCM-E2E-NNN` and are never reused.
Entries use `stack: any` because the concern applies to every stack.

### WCM-E2E-001 · Browser download in a container that already has one
- applies: any · phase: P1, P4 · stack: any · severity: P2
- symptom: `npx playwright install` hangs, is refused by the network proxy, or fills the disk, and the session loses minutes
- cause: the agent installed a browser out of habit although the environment ships one and sets a skip-download variable
- rule: Before installing, check the browsers path, the skip-download variable and `npx playwright install --dry-run chromium`; with a preinstalled browser, never run `playwright install`, and ask the user before any download.
- check: review: PR description shows browser-detection output; no `playwright install` run in a session with a preinstalled browser
- source: research m2 container probe 2026-11-29 · research 01-existing-skills (webapp-testing)

### WCM-E2E-002 · Preinstalled browser revision does not match the client
- applies: any · phase: P1, P4 · stack: any · severity: P1
- symptom: launch fails with "Executable doesn't exist" naming a browser folder with a newer revision than the one in the browsers path
- cause: the project's Playwright version expects a different browser build than the container image provides
- rule: Point the run at the preinstalled binary through `E2E_BROWSER_PATH` (passed to `launchOptions.executablePath`) for the container only; do not change the project's Playwright version to match the image, since CI installs its own browser.
- check: review: `npx playwright install --dry-run chromium` matches expected revision; run with `E2E_BROWSER_PATH` set launches and passes
- source: research m2 container probe 2026-11-29 · https://playwright.dev/docs/browsers

### WCM-E2E-003 · OS dependencies installed in the session container
- applies: any · phase: P1, P4 · stack: any · severity: P2
- symptom: `install --with-deps` runs a package manager as root in the session, takes long, or fails on blocked mirrors
- cause: the CI install command was copied into the container workflow
- rule: Install browser OS dependencies only in CI (and in the environment's setup script if the user asks for it); the session uses what the image provides.
- check: review: `rg -n "with-deps|install-deps" package.json scripts .agents .claude` finds nothing outside CI workflow files
- source: research m2 container probe 2026-11-29 · https://playwright.dev/docs/ci

### WCM-E2E-004 · Headed launch in a container without a display
- applies: any · phase: P1, P4 · stack: any · severity: P1
- symptom: the browser fails to start with a missing X server or display error, or a debug flag hangs the run
- cause: `headless: false`, `--headed`, `--debug` or `--ui` used in a session with no display
- rule: Launch headless only in the container and in CI; debug with traces, screenshots and console output instead of a visible browser.
- check: review: `rg -n "headless:\s*false|--headed|--debug|--ui" playwright.config.* package.json` finds nothing
- source: research 01-existing-skills (webapp-testing)

### WCM-E2E-005 · Traces recorded on every run in the container
- applies: any · phase: P1, P4 · stack: any · severity: P3
- symptom: runs are slow and `test-results/` grows to hundreds of megabytes that nobody opens
- cause: `trace: "on"` or `retain-on-failure` left in the config for all runs; the container has no trace viewer for the user
- rule: Default to `--trace off`; enable traces only while debugging one failing test, or in CI on first retry as an artifact, and delete `test-results/` afterwards.
- check: review: `package.json` `e2e` script contains `--trace off`; `test-results/` stays small after a green run
- source: https://playwright.dev/docs/trace-viewer

### WCM-E2E-006 · E2E runs against the dev server
- applies: any · phase: P1, P4 · stack: any · severity: P1
- symptom: e2e is green but the preview shows a hydration error or a broken page that only the production build has
- cause: `webServer` starts the dev server, which differs from the build in rendering, bundling and error handling
- rule: Build first and let Playwright start the production server (`npm run build && npm run e2e`); in CI, the e2e job builds before testing.
- check: review: `webServer.command` in `playwright.config.ts` is the built-app start command and the CI e2e job runs `npm run build` before `playwright test`
- source: user guide g2 · https://playwright.dev/docs/test-webserver

### WCM-E2E-007 · Waiting for network idle
- applies: any · phase: P1, P4 · stack: any · severity: P1
- symptom: tests hang until timeout on pages with streaming, polling or analytics, or pass before the content rendered
- cause: `waitForLoadState("networkidle")` used as the readiness signal
- rule: Wait for what the user waits for: a web-first assertion on a visible landmark or text (`await expect(locator).toBeVisible()`); use network idle only in throwaway exploration scripts.
- check: grep: no-playwright-networkidle; no `networkidle` wait in Playwright e2e tests
- source: research 01-existing-skills (webapp-testing) · https://playwright.dev/docs/best-practices

### WCM-E2E-008 · Fixed sleeps in tests
- applies: any · phase: P1, P2, P4 · stack: any · severity: P1
- symptom: tests pass locally and fail in CI, or the suite gets slower with every fix
- cause: `waitForTimeout` or `setTimeout` used to wait for rendering, animations or requests
- rule: Replace every sleep with an assertion that retries, `waitForResponse` on the request that matters, or the clock API for time-based UI.
- check: review: `rg -n "waitForTimeout|setTimeout\(" e2e` finds nothing
- source: https://playwright.dev/docs/best-practices

### WCM-E2E-009 · Console errors and uncaught exceptions do not fail tests
- applies: any · phase: P1, P2, P4 · stack: any · severity: P1
- symptom: the suite is green while the browser console shows hydration errors, failed effects or uncaught promise rejections
- cause: specs only assert on visible elements; nothing listens to `console` and `pageerror`
- rule: Use a shared auto fixture that fails every test on console errors and page exceptions, with a short allowlist where each entry has a reason.
- check: test: template:e2e/fixtures.ts.tmpl; auto fixture fails every e2e test on console errors and uncaught page exceptions; review `IGNORED_CONSOLE` reasons
- source: user guide g2 · research m2 container probe 2026-11-29

### WCM-E2E-010 · Only the page status is checked
- applies: any · phase: P1, P2, P4 · stack: any · severity: P1
- symptom: the page loads with 200 but a stylesheet, image or API call returns 404 or 500 and the page is half broken
- cause: the test checks `page.goto()`'s response and nothing else
- rule: Record every response from the app's origin and allowed hosts and fail on status 400 or above unless the test declared it as expected.
- check: test: template:e2e/fixtures.ts.tmpl; auto fixture fails every e2e test on HTTP >= 400 and failed requests from app origin and allowed hosts
- source: research m2 container probe 2026-11-29

### WCM-E2E-011 · Preview bypass secret sent to third parties
- applies: any · phase: P1, P4 · stack: any · severity: P0
- symptom: the protection-bypass value appears in requests to analytics, font or API hosts
- cause: the secret was put in `extraHTTPHeaders`, which applies to every request the browser makes
- rule: Add the bypass header in a route handler only for requests to the app's own origin, keep the value in a CI secret, and never print it.
- check: grep: playwright-extra-headers; no `extraHTTPHeaders` in `playwright.config.*` or `e2e/`; the bypass header is added only for the app's origin
- source: https://playwright.dev/docs/api/class-browser#browser-new-context-option-extra-http-headers

### WCM-E2E-012 · E2E calls the real model or third-party APIs
- applies: utility, data-app, ai-app · phase: P1, P2, P4 · stack: any · severity: P1
- symptom: e2e costs money per run, fails when the provider is slow, and fork PRs fail for lack of keys
- cause: the server under test talks to the real provider; the browser cannot intercept server-side calls
- rule: Give every external dependency a mock mode switched by an env var that the e2e server sets, with fixtures for success and each failure state; block and report any unmocked external browser request.
- check: test: `npm run e2e` passes with no API keys in the environment; a page fetching an unmocked external host fails naming that host
- source: user guide e4 · user guide 16

### WCM-E2E-013 · Mock mode reachable in production
- applies: utility, data-app, ai-app · phase: P2, P4 · stack: any · severity: P0
- symptom: production answers with fixture replies, or a request header switches a live deployment to canned data
- cause: the mock switch was guarded by `NODE_ENV`, which is `production` for test servers too, or the mock reads a request header without checking the environment
- rule: Read mock switches from env vars only at startup, and throw when one is set in a production deployment (identified by the hosting platform's environment variable; check current docs).
- check: test: unit test starting the model/API factory with the mock switch set and a production deployment env expects a throw
- source: research m2 container probe 2026-11-29

### WCM-E2E-014 · The user is sent to localhost
- applies: any · phase: P1, P4 · stack: any · severity: P1
- symptom: the agent asks the user to open `http://localhost:3000`, or counts its own localhost screenshots as the user's approval
- cause: local-machine habits carried into a cloud session, where localhost exists only inside the container
- rule: The user reviews on the preview URL; container runs and screenshots are the agent's own evidence, shared as CI artifacts, and the gate item is ticked only after the user confirms on the preview.
- check: owner: PR descriptions name the preview URL and pages to try; no `localhost` URL sent to the owner; preview gate ticked only after owner confirms
- source: research 02-taxonomy-phases-remote · user guide 15

### WCM-E2E-015 · Phone layout never tested
- applies: any · phase: P1, P4 · stack: any · severity: P1
- symptom: the site scrolls sideways or hides controls on a phone although e2e is green
- cause: all specs ran at the default desktop viewport
- rule: Run every smoke route in a phone project and a desktop project, and assert no horizontal page scroll in both.
- check: test: template:e2e/smoke.spec.ts.tmpl; runs every smoke route under phone (375 px) and desktop projects and asserts zero horizontal scroll
- source: research m2 container probe 2026-11-29

### WCM-E2E-016 · Smoke route list drifts from the pages
- applies: any · phase: P1, P2, P4 · stack: any · severity: P2
- symptom: a new page breaks on the preview although the smoke spec is green
- cause: the page was added without adding its route to `ROUTES`
- rule: Keep `ROUTES` in step with `SPEC.md`; add the route in the same PR as the page, and for file-based routers add a test that compares the route files with the list.
- check: test: automated test listing router page files (e.g. `app/**/page.*`) fails on any static path missing from `ROUTES` in `e2e/smoke.spec.ts`
- source: research m2 container probe 2026-11-29

### WCM-E2E-017 · Retries hide flaky tests
- applies: any · phase: P1, P2, P4 · stack: any · severity: P2
- symptom: CI is green but the report lists flaky tests, and the same ones fail on main every few days
- cause: retries were raised until the suite passed, and flaky results were treated as passes
- rule: Allow at most one retry in CI and none locally; treat each flaky result as a bug: fix it in the PR or open an issue with the trace; verify fixes with `--repeat-each` on that test.
- check: review: `retries` in `playwright.config.ts` is `isCI ? 1 : 0`; CI report shows zero flaky tests on main
- source: https://playwright.dev/docs/test-retries

### WCM-E2E-018 · Tests depend on each other or on shared data
- applies: utility, data-app, ai-app · phase: P1, P2, P4 · stack: any · severity: P2
- symptom: tests pass alone and fail in the full parallel run, or fail when the order changes
- cause: tests share an account, a record or global state, or one test creates the data the next one reads
- rule: Each test creates its own data with unique names and cleans up or uses a throwaway store; run fully parallel so order dependence shows up early.
- check: test: `npx playwright test --repeat-each 3 --workers 4` passes with no order or shared-data failures
- source: user guide 16 · https://playwright.dev/docs/best-practices

### WCM-E2E-019 · Service worker requests bypass the mocks
- applies: content, utility, data-app, ai-app · phase: P1, P4 · stack: any · severity: P2
- symptom: an installed service worker serves cached or real responses and the route mocks and guards never see them
- cause: requests made by a service worker are not routed through `page.route` by default
- rule: Block service workers in the e2e config and test offline or caching behaviour in a separate spec that allows them.
- check: review: `serviceWorkers: "block"` is set in `playwright.config.ts`
- source: https://playwright.dev/docs/api/class-browser#browser-new-context-option-service-workers

### WCM-E2E-020 · Browser cache key ignores the Playwright version
- applies: any · phase: P1, P4 · stack: any · severity: P2
- symptom: CI fails to launch the browser after a dependency update, or downloads it on every run
- cause: the browser cache key is static or keyed on the whole lockfile, and OS dependencies were expected in the cache
- rule: Key the browser cache on the exact installed Playwright version; on a hit still install the OS dependencies.
- check: ci: Cache Playwright browsers; `e2e-ci.yml` keys the cache on `@playwright/test` version and runs Install OS dependencies only on cache hit
- source: https://playwright.dev/docs/ci

### WCM-E2E-021 · Pixel baselines made in another environment
- applies: any · phase: P1, P4 · stack: any · severity: P2
- symptom: `toHaveScreenshot` fails in CI on every run, or baselines are re-generated until they pass
- cause: baselines were made in the container or on a laptop; fonts, GPU and anti-aliasing differ from CI
- rule: Use screenshots for human review; add pixel assertions only with baselines generated and updated in the CI image, in a dedicated PR.
- check: review: `rg -n "toHaveScreenshot" e2e` reviewed; pixel baseline images change only in PRs whose CI job generated them
- source: research 03-atlas-lessons #19 · https://playwright.dev/docs/test-snapshots

### WCM-E2E-022 · Preview e2e runs before the deployment is ready
- applies: any · phase: P1, P4 · stack: any · severity: P2
- symptom: the preview job fails on the old deployment or on a 404, then passes on a re-run
- cause: the job started on push with a sleep instead of waiting for the platform's success status, or read the production URL
- rule: Trigger preview e2e on the platform's successful deployment status and read the URL from it; skip production environments in that job.
- check: ci: Smoke e2e against the preview URL; `e2e-preview` job triggers on `deployment_status` success (non-Production) with no sleep
- source: https://docs.github.com/en/actions/writing-workflows/choosing-when-your-workflow-runs/events-that-trigger-workflows#deployment_status
