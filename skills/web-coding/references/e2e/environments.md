# Where e2e runs: container, CI, preview

Three places run the same specs. Each has different rules for the browser, the target and
what the user sees.

| Place | Browser | Target | Who looks at the result |
|---|---|---|---|
| Cloud container (the agent's session) | Preinstalled, headless | Built app started by Playwright on `127.0.0.1` | The agent (reads output and screenshots) |
| CI on every PR | Installed by CI, cached per Playwright version | Built app started by Playwright | CI is the referee; report and screenshots as artifacts |
| CI after a preview deploy | Installed by CI | `E2E_BASE_URL` = preview URL | The user, through screenshots and the preview itself |

`localhost` inside the container is reachable by Playwright in the same container and by
nobody else. Never ask the user to open a `localhost` URL; the user checks the preview URL.

## 1. Container: find the browser before anything else

Run these read-only checks first and keep the output for the PR description:

```bash
echo "PLAYWRIGHT_BROWSERS_PATH=$PLAYWRIGHT_BROWSERS_PATH"
echo "PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=$PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD"
ls "${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}" 2>/dev/null
npx playwright --version
npx playwright install --dry-run chromium   # prints where this version expects its browser; downloads nothing
```

Decide:

1. **The expected install location exists.** Run the tests; nothing else to do.
2. **A browser is preinstalled but under another revision** (the dry run names a folder that
   does not exist, while the browsers path holds a different one). Point the config at the
   preinstalled binary for this session only:
   `E2E_BROWSER_PATH=<path to the preinstalled chromium or chrome binary> npm run e2e`.
   The environment often exposes such a path in a variable (look for `CHROME_PATH`,
   `CHROME_BIN` or a link in the browsers folder; check current docs for your environment).
   Do not change the project's Playwright version to match the container: CI installs its own
   browser, and the container image changes on its own schedule.
3. **No browser at all.** Ask the user before downloading one. If they agree and the network
   allows it, `npx playwright install chromium` (no `--with-deps`); otherwise rely on CI and
   say so in the PR.

Never run `npx playwright install` when a browser is preinstalled or when
`PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD` is set, and never run `install --with-deps` or
`install-deps` in the container: it installs OS packages with root rights and belongs to CI.

Launch headless only. There is no display; do not reach for `xvfb-run` or headed mode. A
minor mismatch between the preinstalled browser and the Playwright client usually works; if
the launch fails on protocol errors, say so and rely on CI.

Run with `--trace off` (the `e2e` script in the config template does). Traces are large and
there is no trace viewer the user can open from the container; turn them on with
`E2E_TRACE=retain-on-failure` only while debugging one failing test, then delete
`test-results/`.

## 2. Container: start the app in the same command

Playwright's `webServer` starts the built app and stops it when the run ends, so no server
keeps running between turns and no port is left busy. Build first:

```bash
npm run build && npm run e2e
```

Use the production start command, not the dev server: dev mode adds overlays, slower first
loads and console noise, and hides errors that only the production build has. When the app
needs a second process (an API, a stub server), give `webServer` an array of servers; check
current docs for the option shape.

## 3. CI: install, cache, run

See `assets/e2e-ci.yml.tmpl`. The rules behind it:

- Cache the browser folder keyed by the exact Playwright version from the lockfile. A cache
  key without the version restores a browser the new client cannot launch.
- On a cache miss install the browser with its OS dependencies; on a hit install only the OS
  dependencies (they live outside the cache). Check current docs for the install flags,
  including the option that installs only the headless shell.
- `forbidOnly` and retries only in CI (the config does both). A test that passed on retry is
  reported as flaky: open an issue or fix it in the same PR.
- Upload `playwright-report/` and `test-results/` with `if: !cancelled()`, so failures keep
  their screenshots and traces.
- The e2e gate passes with no secrets: the app runs in mock mode
  ([mocking.md](mocking.md)).

## 4. Preview: run against the deployed URL

The preview is what the user approves, so the smoke spec runs against it too.

- **Getting the URL.** With a Git-integrated host, the platform posts a deployment status to
  GitHub; the template's `e2e-preview` job reads `deployment_status.environment_url`. Check
  current docs for your platform: event support, environment names, and whether statuses
  arrive for every branch. Otherwise pass the URL by hand:
  `E2E_BASE_URL=https://<preview-host> npm run e2e:preview`.
- **Wait for the deployment**, not for a fixed time: run on the success status, or poll the
  URL until it answers 200 with the expected commit (for example a build id in a meta tag).
- **Protected previews.** Set `E2E_BYPASS_HEADER` (a repository variable) and
  `E2E_BYPASS_VALUE` (a secret). The fixture sends the header only to the app's own origin.
  Do not use Playwright's `extraHTTPHeaders` for it: that sends the secret to every host the
  page loads from. Never print the value.
- **From the container.** The container's network policy may not allow the preview host.
  If a request is refused by the proxy, do not work around it; let the CI job run it and link
  its result.
- **Scope.** Against a deployment run the smoke spec and read-only flows. Routes and flows
  that call the real model or write real data stay local-only (`localOnly: true` in the
  smoke config, or a separate spec run only without `E2E_BASE_URL`).
- **Production.** After launch the same smoke spec runs against the production URL (core
  phase P4), read-only.

## 5. Screenshots for the user

Screenshots support the user's review; they do not replace it.

1. `E2E_SCREENSHOTS=1` saves a full-page screenshot per route and viewport under
   `test-results/screenshots/<project>/`.
2. Look at them yourself first (open the image files). Check for missing glyphs, cut-off
   layouts and empty states before sharing. If the site uses CJK or emoji, install the fonts
   in the screenshot environment first (core pitfall WC-FE-025).
3. Share them as the CI artifact link in the PR description, or attach the few that matter to
   a PR comment. Do not commit them to the repository or into the build output; if a design
   exploration needs them in git, compress them first (core deploy pitfalls).
4. Ask the user to confirm on the preview URL, on their phone and on a desktop, naming the
   pages and states to try. Their confirmation on the preview ticks the gate, not the
   screenshot.

Pixel-comparison assertions (`toHaveScreenshot`) only make sense when the baselines are made
in the same image that compares them, usually CI. Fonts and GPU differ between the container
and CI, so do not generate baselines in the container.

## WebGL in headless browsers

Headless Chromium has no GPU and may disable WebGL, so a page with a WebGL effect silently
runs its fallback in tests. Launch with software rendering, for example in
`playwright.config.ts`: `launchOptions: { args: ["--use-angle=swiftshader",
"--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }`, and assert in one test that the
WebGL path is active (and in another that the fallback works). Check current Chromium docs
for the flags. Give these flags only to a dedicated project for the WebGL test: they route
all compositing through software GL, so a whole suite with them can stall a CI runner
(seen on the first real site: 20 minutes and timeouts vs 3 minutes without them).
