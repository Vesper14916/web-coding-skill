---
name: wc-e2e-headless
description: Headless browser testing with Playwright for websites built in cloud containers, where there is no display and the user cannot open localhost. Covers using the preinstalled browser, a smoke spec that opens every route at phone and desktop width and fails on console errors, uncaught exceptions and HTTP errors, screenshots for the user's review, runs against the preview URL, Playwright in CI, mocking the AI model and external APIs, and flaky-test rules. Use when a web-coding project fills the concern:e2e-testing slot, when writing or fixing e2e or smoke tests, when taking screenshots of a site from a cloud session, or when Playwright fails to launch in a container.
license: MIT
metadata:
  web-coding-module: "1"
  web-coding-slots: "concern:e2e-testing, phase:P1, phase:P4"
  web-coding-categories: "showcase, content, utility, data-app, ai-app"
---

# Headless e2e for cloud containers (web-coding module)

The agent works in a container with no screen; the user works on the preview URL. This
module makes browser checks fit that split: Playwright runs headless with the browser the
container already has, against a server started in the same command or against the
deployed preview, and CI is the referee. Screenshots are the agent's evidence; the user's
click-through on the preview is the approval.

The web-coding core calls this module for the `concern:e2e-testing` slot: in P1 (smoke e2e,
gate G-P1-04), when P2 adds flows that hit the server, and in P4 (smoke against production,
gate G-P4-02). It works on its own as well. Ideas adapted from Anthropic's `webapp-testing`
skill (Apache-2.0), rewritten for cloud sessions and TypeScript.

Files in this skill:

| File | Read when |
|---|---|
| [`references/environments.md`](references/environments.md) | Before the first run in a session; when the browser will not launch; before running against a preview |
| [`references/mocking.md`](references/mocking.md) | Before writing flows that touch the server, the model or a third-party API |
| [`references/pitfalls.md`](references/pitfalls.md) | At phase entry and before each PR that touches e2e, CI or mocks |
| `assets/playwright.config.ts.tmpl` | Setting up Playwright (copy to `playwright.config.ts`) |
| `assets/fixtures.ts.tmpl` | Setting up the guards every spec uses (copy to `e2e/fixtures.ts`) |
| `assets/smoke.spec.ts.tmpl` | Setting up the smoke spec (copy to `e2e/smoke.spec.ts`) |
| `assets/e2e-ci.yml.tmpl` | Adding e2e to CI and the preview job (copy to `.github/workflows/e2e.yml`) |

## Hard rules

1. **Use the preinstalled browser.** Check what the container has before installing
   anything (environments section 1). Do not run `playwright install` when a browser is
   preinstalled or a skip-download variable is set; never install OS dependencies in the
   container. If the revision does not match, set `E2E_BROWSER_PATH` for the session.
2. **Headless only.** No `--headed`, `--debug`, `--ui` or virtual displays in the container.
3. **`--trace off`** unless you are debugging one failing test; delete `test-results/` after.
4. **Test the built app**, started by Playwright's `webServer`, not the dev server and not a
   server left running in the background.
5. **The user never gets a localhost URL.** They verify on the preview URL, on a phone and a
   desktop. Screenshots and test output support their review; they do not replace it.
6. **No real model, no real third-party API, no secrets** in the e2e gate. Server-side
   dependencies run in mock mode; the browser fixture blocks and reports any unmocked
   external request.
7. **No sleeps, no network-idle waits.** Wait on what the user sees.
8. **Every test fails on console errors, uncaught exceptions and HTTP ≥ 400** from the app,
   through the shared fixture. Allowlist entries need a reason.

## 1. Load the pitfalls

Read every entry in `references/pitfalls.md` whose phase matches the current phase (or
`any`). With the core available, merge them into the query:

```
node <core-skill-dir>/scripts/pitfalls.mjs query --category <c> --phase <P> .web-coding <this-skill-dir>/references
```

Keep the IDs; they go into the PR description. The core's `ci-testing` and `frontend`
topics hold related entries (hydration errors, fonts in screenshots, contrast checks).

## 2. Check the browser (every new session)

Follow environments section 1: print the browsers path and the skip-download variable, run
`npx playwright install --dry-run chromium`, and pick one of the three outcomes (ready,
revision mismatch → `E2E_BROWSER_PATH`, no browser → ask the user). Put the outcome in one
line of the PR description, for example "e2e ran with the container's preinstalled
Chromium via E2E_BROWSER_PATH".

If Playwright is not yet a dev dependency, add `@playwright/test` (check current docs for
the version; do not pin to what the container has). Do not add a browser download to
`postinstall`.

## 3. P1: set up the smoke spec

One PR titled `P1: smoke e2e`:

1. Copy `assets/playwright.config.ts.tmpl` to `playwright.config.ts`. Edit only CONFIG:
   the start command of the built app, the port, the mock switches in `SERVER_ENV`, and the
   phone and desktop viewports from `SPEC.md` (the core's P1 gate uses 375 px for phones).
2. Copy `assets/fixtures.ts.tmpl` to `e2e/fixtures.ts`. Leave `MOCKS`, `ALLOWED_HOSTS` and
   `IGNORED_CONSOLE` empty until a test needs an entry.
3. Copy `assets/smoke.spec.ts.tmpl` to `e2e/smoke.spec.ts`. Fill `ROUTES` with every page in
   `SPEC.md` (with fixture ids for dynamic routes), keep the missing-page entry (it checks
   the custom 404), set `READY` to a landmark every page renders.
4. Scripts in `package.json`: `"e2e": "playwright test --trace off"` and
   `"e2e:preview": "playwright test --trace off"` (run with `E2E_BASE_URL`). Add
   `test-results/` and `playwright-report/` to `.gitignore`. Exclude `e2e/` and the config
   from the app's build but include them in typecheck and lint.
5. Decide with the user whether `npm run check` includes `npm run e2e` or CI runs it as a
   separate job (`assets/e2e-ci.yml.tmpl`). The separate job is the default: it caches
   browsers and uploads artifacts. Record the choice under `## Decisions` in `state.md`.
6. Run `npm run build && npm run e2e` in the container. Then prove the guards work: add a
   `console.error` to one page, run, expect a failure naming it; revert. Put both results in
   the PR description.
7. Open the PR; confirm the CI e2e job is green and its artifact has the screenshots.

## 4. Flows (P1 on fixtures, P2 against the server)

For each acceptance criterion in `SPEC.md`, write one flow spec that walks it as the user
would. Import `test` and `expect` from `./fixtures`, never from `@playwright/test` directly.

- **Locators**: roles and accessible names first (`getByRole`, `getByLabel`), then text,
  then test ids. CSS chains break on every redesign.
- **Exploring a page** you did not write: open it in a throwaway script or test, take a
  screenshot and read the accessibility tree or the rendered DOM, then write locators from
  what is rendered. Delete the exploration code; do not commit it.
- **States**: each data view's loading, empty and error states, through fixtures or the
  app's mock mode (mocking sections 1 and 3).
- **AI apps**: a streamed reply renders incrementally, stop keeps the partial text, each
  failure fixture shows its message, injection fixtures execute nothing.
- **Writes**: each test creates its own data; nothing depends on test order.
- **Accessibility**: where the core's P1 gate asks for it, run an axe scan in the same
  specs (check current docs for the Playwright integration).

## 5. Screenshots for review

1. Run with `E2E_SCREENSHOTS=1` (CI does by default). Files land in
   `test-results/screenshots/<phone|desktop>/<route>.png` and in the HTML report.
2. Open the images yourself before sharing. Check text renders (fonts), nothing is cut off,
   and the state shown is the intended one.
3. Share the CI artifact link or attach the key images to a PR comment. Never commit them
   into the build output.
4. Ask the user to confirm on the preview URL, naming the pages and states to try. Tick the
   user-verified gate items only after they confirm.

## 6. Against the preview and production

Follow environments section 4:

1. Get the preview URL from the platform's deployment status (the template's `e2e-preview`
   job) or from the user.
2. Protected previews: `E2E_BYPASS_HEADER` and `E2E_BYPASS_VALUE` from CI variables and
   secrets. The fixture sends the header only to the app's origin.
3. Run only the smoke spec and read-only flows; routes marked `localOnly` are skipped.
4. If the container cannot reach the preview host (refused by the network proxy), do not
   work around it; rely on the CI job and link it.
5. P4: run the same smoke spec against the production URL and link the output (G-P4-02).

## 7. CI

Use `assets/e2e-ci.yml.tmpl`, and see environments section 3. In short: `npm ci`, cache the
browser folder keyed by the Playwright version, install the browser with OS dependencies
only in CI, build, run, upload `playwright-report/` and `test-results/` even on failure.
Pin action references to commit SHAs per the core's CI pitfalls. The e2e job needs no
secrets; the preview job needs only the bypass secret.

## 8. Flaky tests

- No `waitForTimeout`, no `networkidle`; assertions that retry, `waitForResponse` for a
  specific request, the clock API for time.
- One retry in CI, none locally. A test that passes on retry is flaky: fix it in the PR or
  open an issue with the trace and the failing run linked. Never raise retries or timeouts
  to get green.
- Reproduce with `npx playwright test <file> --repeat-each 5` and verify the fix the same
  way.
- Fixed locale and time zone in the config; no shared accounts; unique test data.
- Do not quarantine with `test.skip` without an issue link in the skip reason, and never
  leave `test.only` (the config forbids it in CI).

## 9. Gate items this module adds

Add these to `## Gate progress` in `.web-coding/state.md` when the phase starts. They back
the core's G-P1-04 and G-P4-02; they do not replace them.

- [ ] **G-P1-E2E-01** (CI) The smoke spec lists every page in `SPEC.md` plus the missing-page route, and runs in the phone and desktop projects.
- [ ] **G-P1-E2E-02** (agent) A deliberate `console.error`, a missing asset and an unmocked external request each made the smoke spec fail (results in the PR description).
- [ ] **G-P1-E2E-03** (CI) The e2e job passes with no secrets in its environment and uploads the report and screenshots.
- [ ] **G-P1-E2E-04** (agent, user, preview) Phone and desktop screenshots were shared and the user confirmed the pages on the preview URL.
- [ ] **G-P2-E2E-01** (CI) Every server-side external dependency has a mock mode used by e2e, and a unit test shows mock mode refuses to start in a production deployment.
- [ ] **G-P4-E2E-01** (CI, agent) The smoke spec passed against the preview of the release commit and against the production URL.

## 10. Without the core

Used alone, skip the state-file steps: follow sections 2 to 8, treat the gate items as a
checklist in the PR description, and keep the pitfall IDs there.
