# Deploy pitfalls

Builds, environments, previews, environment variables, migrations at deploy time, rollback,
domains and monitoring. Platform limits and prices change: check current platform docs.
Entry format: see `README.md`.

### WC-DEP-001 · Invalid data reaches production
- applies: content, data-app · phase: P0, P3, P4 · stack: json-in-git · severity: P0
- symptom: a bad data commit breaks the live site
- cause: the build did not validate data first
- rule: Make the build script run data validation before the framework build (`build = validate && <framework> build`), so a failed validation keeps the previous good deployment live.
- check: grep: build-validates-first; `scripts.build` starts with `npm run validate &&` and `vercel.json` does not override it; a corrupt fixture makes `npm run build` fail
- source: Atlas db5670f (lesson 63)

### WC-DEP-002 · Bundled data does not update until redeploy
- applies: content, data-app · phase: P2, P3, P4 · stack: json-in-git · severity: P1
- symptom: data changed but the site and API still show old values
- cause: data is bundled at build time; after moving to runtime storage, pages were still statically rendered
- rule: Document that bundled data needs a redeploy; when switching to runtime storage, render dynamically or with revalidation and revalidate affected paths or tags after each write.
- check: test: e2e test on the preview after storage switch: write then read returns new value; docs state redeploy path for bundled data
- source: Atlas lesson 64 (architecture.md) · WCS-05 1.1

### WC-DEP-003 · Large binaries committed to the repository
- applies: any · phase: any · stack: any · severity: P2
- symptom: clones and deploys get slow; pushes are rejected; compressing later does not shrink history
- cause: screenshots, raw data, model weights or PDFs committed as is
- rule: Compress images before committing (lossless optimiser, modern formats) under a per-file size cap set for the project, keep raw data, weights and large documents out of git (record path and checksum instead), and avoid Git LFS unless the host and deploy platform both support it.
- check: review: `git ls-files -z | xargs -0 du -k | awk '$1 > <cap_kb>'` prints nothing; images compressed under the project cap
- source: Atlas audit TD-11 (lesson 65) · research 02 C7#9

### WC-DEP-004 · Platform limits assumed instead of checked
- applies: any · phase: P0, P4 · stack: any · severity: P1
- symptom: a cron job runs less often than planned, a function times out, uploads fail at a size limit
- cause: limits taken from memory or old blog posts; they differ by plan and change over time
- rule: List every platform limit the design relies on (duration, body size, cron frequency, quotas, commercial-use terms) with a link to the current official page and the date checked, and test the critical ones on a preview; mark anything you could not verify as unverified.
- check: review: P0 `SPEC.md` has a platform limits table with doc links and dates checked; critical limits exercised on a preview
- source: Atlas lesson 66 · WCS-03 §C.2

### WC-DEP-005 · Deployment protection used as the access control
- applies: data-app, ai-app, auth · phase: P2, P4 · stack: vercel · severity: P0
- symptom: the production domain is publicly reachable although previews ask for login
- cause: the platform's default protection may cover previews only, not the production domain (check current docs)
- rule: Implement access control in the app itself; treat platform deployment protection as an extra layer, and confirm which domains it covers.
- check: owner: open the production domain in a private window without a session; confirm the app's login gate appears, not data
- source: Atlas lesson 66 · WCS-03 §C.2

### WC-DEP-006 · Previews public or indexed
- applies: any · phase: P1, P4 · stack: vercel, cloudflare · severity: P1
- symptom: unfinished work or test data is reachable by anyone with the URL, or appears in search results
- cause: previews public by default on some hosts; custom preview domains lose the automatic `noindex`
- rule: Protect previews that show non-public data, and make sure every non-production domain sends `X-Robots-Tag: noindex`.
- check: review: `curl -sI <preview-url>` shows a protection redirect or `x-robots-tag: noindex`
- source: research 02 C4 · WCS-01 §3.6

### WC-DEP-007 · Production credentials available to previews
- applies: data-app, ai-app, +commerce, payments · phase: P2, P4 · stack: vercel, json-in-git · severity: P0
- symptom: a PR preview writes to the production repository, sends real email or takes real payments
- cause: write-scoped tokens and live keys enabled for all environments; a project's first deploy counted as production
- rule: Scope repository write tokens to contents on the single repo and read them in one server-only module; scope write tokens and live payment or email keys to Production only, mark them sensitive, and give previews test keys.
- check: owner: list environment variables per environment in the hosting dashboard or CLI; no repository write token or live payment/email key in Preview
- source: Atlas lesson 67 · WCS-02 topic 8

### WC-DEP-008 · Preview connected to the production database
- applies: data-app, ai-app · phase: P3, P4 · stack: supabase, vercel · severity: P0
- symptom: testing a PR changes or deletes production data
- cause: one database URL shared by all environments
- rule: Give previews their own database or branch with seed data, and make the production URL available to production only.
- check: review: authenticated diagnostics call on the preview reports a non-production database identifier
- source: research 02 C7#13 · WCS-02 topic 1 · WCS-02 topic 8

### WC-DEP-009 · Env var changed but the deployment still uses the old value
- applies: any · phase: P2, P4 · stack: vercel, nextjs · severity: P1
- symptom: the new key is set in the dashboard but the preview still fails; a public variable reads `undefined` in the browser
- cause: env changes apply only to new deployments; public variables are inlined at build time and dynamic lookups are not replaced
- rule: Redeploy after every env change and exercise the feature on the new deployment; reference public variables only by their literal name (`process.env.NEXT_PUBLIC_X`), never by dynamic index.
- check: review: deployment timestamp is newer than the env change, feature exercised on the redeployed preview, and `rg -n "process\.env\[" src app` prints nothing in client code
- source: research 02 C7#3 · WCS-02 topic 8 · WCS-03 §C.2

### WC-DEP-010 · `.env.example` missing or holding values
- applies: any · phase: P0 · stack: any · severity: P1
- symptom: new environments miss variables, or real values leak through the example file
- cause: the variable list lives only in a dashboard; the example was copied from a real `.env`
- rule: Commit `.env.example` with every variable name and an empty value, and note which are needed locally, in CI and per environment.
- check: grep: env-example-values; `.env.example` contains variable names with empty or placeholder values only, no real secrets
- source: Atlas lesson 67 · research 02 C7#3

### WC-DEP-011 · Environment not validated at build or start
- applies: any · phase: P0, P2 · stack: any · severity: P1
- symptom: a missing variable surfaces as a runtime crash on the first request that needs it
- cause: env read lazily and unchecked; empty strings treated as values
- rule: Validate the environment with a schema at build or startup, treat empty strings as unset, and keep server and client variable schemas separate.
- check: test: build/startup test with one required env variable removed fails with a clear message naming it
- source: WCS-02 topic 8

### WC-DEP-012 · Slow routes rely on the default timeout and region
- applies: ai-app, data-app · phase: P2, P4 · stack: vercel · severity: P1
- symptom: long requests return 504 in production; every query pays a cross-region round trip
- cause: runtime, maximum duration and region left at defaults
- rule: Set the runtime and maximum duration explicitly on slow routes, and align function region with the database (or with provider restrictions); verify the deployed values with the platform CLI (check current limits).
- check: review: inspect deployed function timeout and region config with the platform CLI and compare with route exports
- source: user guide h2 · Atlas audit BE-07

### WC-DEP-013 · Migrations run inside the platform build
- applies: data-app, ai-app · phase: P3, P4 · stack: supabase, vercel · severity: P0
- symptom: a preview build migrates the production database, or a failed build leaves it half migrated
- cause: the migrate or push command placed in the build command
- rule: Run migrations from a separate CI job after merge to the main branch (or the provider's Git integration), never from the hosting build.
- check: grep: migrations-not-in-build; no migration or `db push` in build, install or `vercel.json` build commands
- source: WCS-02 topic 10

### WC-DEP-014 · Destructive migrations make rollback impossible
- applies: data-app, ai-app · phase: P3, P4 · stack: any · severity: P0
- symptom: after an instant rollback the old code fails because a column is gone or the env changed
- cause: rollback restores the build only, not the database or environment variables; schema changes removed what old code needs
- rule: Ship breaking schema changes in expand → migrate → contract steps, keep the previous release compatible with the current schema, and write down that rollback does not revert data or env.
- check: review: migration diff has no column/table drop or rename in the same release as code stopping use; rollback steps in README tested on a preview
- source: WCS-02 topic 10

### WC-DEP-015 · Launch declared without a production smoke test
- applies: any · phase: P4 · stack: any · severity: P1
- symptom: production is broken (wrong model ID, missing variable) while the preview worked
- cause: nobody exercised the production deployment after release
- rule: After each production deploy run a short smoke test of key pages and APIs (including an authenticated configuration check) and record the result in the PR or release notes.
- check: review: post-deploy smoke check run against the production URL and result linked in the PR or release notes
- source: Atlas lesson 68 · research 02 C7#15

### WC-DEP-016 · Emergency changes pushed everywhere at once
- applies: data-app, ai-app · phase: P4 · stack: any · severity: P1
- symptom: a quick kill-switch or config fix takes the whole service down
- cause: global, instant rollout with no canary or health check
- rule: Roll out configuration and feature-flag changes gradually with health checks, including emergency ones, and keep a tested way to revert.
- check: review: runbook lists staged rollout and revert steps; feature-flag canary path verified on preview
- source: WCS-01 §3.6

### WC-DEP-017 · Staging does not look like production
- applies: data-app, ai-app · phase: P4 · stack: any · severity: P2
- symptom: a change that passed staging fails in one production region or configuration
- cause: staging covers fewer regions or a different topology than production
- rule: Keep preview and staging topology (regions, runtimes, integrations) aligned with production for the parts a change touches.
- check: owner: compare region, runtime, and integration settings between preview/staging and production in hosting settings before launch
- source: WCS-01 §3.6

### WC-DEP-018 · Runtime logs expire before anyone reads them
- applies: data-app, ai-app · phase: P4 · stack: vercel · severity: P2
- symptom: an incident from yesterday cannot be investigated
- cause: platform log retention is short on some plans (check current docs); no log export
- rule: Configure log export to an external store for production and check how long logs are kept on your plan.
- check: owner: confirm production log export is configured in hosting settings and a test log line appears in the external store
- source: WCS-01 §3.6 · WCS-02 topic 7

### WC-DEP-019 · Error monitoring silently not initialised
- applies: any · phase: P1, P4 · stack: nextjs · severity: P2
- symptom: no browser errors arrive in the monitoring tool after a framework or bundler upgrade
- cause: the SDK's client init file is no longer picked up (check current SDK docs for the file convention)
- rule: After setup and after every framework upgrade, trigger a test error on the preview from browser and server and confirm both arrive.
- check: review: trigger a test error on the preview from both browser and server after setup or framework upgrade and confirm both arrive in error monitoring
- source: WCS-02 topic 7

### WC-DEP-020 · Monitoring collects personal data by default
- applies: any · phase: P2, P4 · stack: any · severity: P1
- symptom: monitoring events contain cookies, request bodies, user details or AI prompts
- cause: SDK defaults send more data than intended (check current SDK defaults after upgrades)
- rule: Configure monitoring data collection explicitly (no cookies, bodies, user info or AI inputs/outputs unless required) and scrub events before sending.
- check: review: inspect a test monitoring event from the preview; confirm zero cookies, request bodies, PII, or AI prompts
- source: WCS-02 topic 7

### WC-DEP-021 · Custom domain fails certificate issuance
- applies: any · phase: P4 · stack: vercel, cloudflare · severity: P2
- symptom: the domain stays "invalid configuration" or the certificate times out
- cause: records copied from another project, a stale `AAAA` record, a CAA record that excludes the host's certificate authority, or a CDN proxy in front intercepting validation
- rule: Use the DNS records the host shows for this project, remove stale records, allow the host's certificate authority in CAA, and set external DNS to DNS-only for the host's records (check current host docs).
- check: owner: verify `dig +short` A, AAAA, CNAME, and CAA records match host instructions and TLS certificate issues cleanly
- source: WCS-02 topic 10

### WC-DEP-022 · Auth redirects fail on preview URLs
- applies: data-app, ai-app, auth · phase: P2, P4 · stack: supabase, vercel · severity: P1
- symptom: login works in production but redirects to an error on every preview
- cause: preview domains are not in the auth provider's redirect allowlist
- rule: Add the preview domain pattern to the auth provider's redirect allowlist (as narrowly as the provider allows) when previews use real auth.
- check: test: e2e login on a fresh preview URL succeeds without redirect-allowlist error
- source: WCS-02 topic 1

### WC-DEP-023 · Long-lived pages call a newer deployment
- applies: data-app, ai-app · phase: P4 · stack: vercel, nextjs · severity: P2
- symptom: after a deploy, users with an open tab get errors on form submit or custom fetches
- cause: old client code talks to new server code; version skew protection does not cover every request type
- rule: Enable the platform's skew protection, and make custom fetches and long forms tolerate a version change (retry after reload, or pin the deployment) (check current docs).
- check: review: keep a preview tab open across a redeploy and submit a form; succeeds or prompts reload cleanly
- source: WCS-02 topic 10

### WC-DEP-024 · Image optimisation quota exhausted
- applies: showcase, content · phase: P4 · stack: vercel, nextjs · severity: P2
- symptom: new images stop loading with an error status once a monthly quota is reached
- cause: image transformations and cache writes count against plan limits (check current limits)
- rule: Estimate image transformations before launch, serve pre-optimised static images where possible, and monitor usage.
- check: owner: review image optimisation usage dashboard at launch and one week later
- source: WCS-02 topic 5

### WC-DEP-025 · Commercial project on a non-commercial plan
- applies: any · phase: P0, P4 · stack: vercel · severity: P2
- symptom: the account is flagged or the site suspended for terms violations
- cause: hobby or free plans may be limited to personal, non-commercial use (check current terms)
- rule: Record at P0 whether the site is commercial and check the hosting plan's current terms before launch.
- check: owner: P0 routing decision records commercial status and hosting plan terms; re-confirmed at P4
- source: WCS-03 §C.2
