# Backend and API pitfalls

Route handlers, server actions, request and response handling, server module boundaries,
caching and outbound calls. Entry format: see `README.md`.

### WC-API-001 · Request body read with no byte limit
- applies: utility, data-app, ai-app · phase: P2 · stack: any · severity: P1
- symptom: a large or endless request body exhausts memory; checking `Content-Length` alone is bypassed by chunked or forged requests
- cause: `await req.json()` or `await req.text()` reads the whole body before any limit applies
- rule: Reject early when `Content-Length` exceeds the cap, then read the body as a stream with a running byte count and abort with 413 as soon as the cap is passed; only then parse JSON and validate. Use Web APIs (`TextDecoder`, `Uint8Array`) so the same code runs on Edge.
- check: test: route tests for (a) `Content-Length` over cap, (b) chunked body over cap with no `Content-Length`, (c) small forged `Content-Length` with large body; all return 413
- source: Atlas audit BE-14 · user guide b1 · user guide erratum 4

### WC-API-002 · Non-ASCII value in a response header crashes the server
- applies: any · phase: P2 · stack: any · severity: P1
- symptom: the Node process throws when a header value contains characters outside Latin-1
- cause: user or model text copied into a header unfiltered
- rule: Reduce header values to printable ASCII (or encode them) before setting them.
- check: test: unit test setting a header from a string with CJK characters and an emoji; response succeeds
- source: Atlas audit BE-14

### WC-API-003 · Misspelled configuration falls back silently
- applies: any · phase: P2 · stack: any · severity: P2
- symptom: a typo in a config value quietly selects a default, and nobody notices for days
- cause: config parsing swallowed invalid values
- rule: Make config parsing return warnings for unknown or invalid values and surface them in logs and in an authenticated diagnostics view.
- check: test: unit test parsing a config with a misspelled value returns a warning naming it
- source: Atlas audit BE-15

### WC-API-004 · Upstream error details returned to the client
- applies: any · phase: P2 · stack: any · severity: P0
- symptom: an error message from a provider, including the API key or internal URLs, appears in the browser
- cause: `String(err)` or the full error object forwarded or logged without redaction
- rule: Pass every error that leaves the server, and every log line, through one redaction function that removes keys, tokens, cookies and `authorization` headers; send clients a fixed error code and log only `name`, `message` and code.
- check: test: unit test where the upstream error contains the configured key asserting neither response nor log contains it; review `rg -n "console\.error\(err\)|String\(err\)"`
- source: Atlas audit BE-15 · user guide c4 · user guide rule 10

### WC-API-005 · Shared module-level data mutated in place
- applies: any · phase: P2 · stack: any · severity: P1
- symptom: one request changes cached data that later requests see
- cause: a module-scope snapshot handed out by reference
- rule: Deep-freeze data shared across requests at module scope, read it through one accessor once per render, and return copies where callers need to modify.
- check: test: unit test attempting to mutate the returned snapshot expects a `TypeError` in strict mode
- source: Atlas audit BE-16

### WC-API-006 · Server-only modules importable from client code
- applies: utility, data-app, ai-app, auth · phase: P2 · stack: nextjs · severity: P1
- symptom: a client component imports a storage or AI module; private env vars become empty strings in the bundle or the build pulls server code into the client
- cause: no `import "server-only"` at the top of server modules
- rule: Start every server module (storage, data access, AI, auth, gate) with `import "server-only"`; remember it is a build-time boundary, not authorisation.
- check: grep: server-only-import; every non-test module under `server/` or `src/server/` starts with `import "server-only"`
- source: Atlas audit BE-16 · user guide f1 · user guide rule 2 · user guide erratum 1

### WC-API-007 · Layer boundaries not enforced by tooling
- applies: utility, data-app, ai-app · phase: P0, P2 · stack: any · severity: P2
- symptom: components import storage directly; a "pure" core imports Node or framework modules
- cause: layering lived in a diagram, and lint rules missed aliases, barrels, relative paths or dynamic `import()`
- rule: Enforce layer boundaries with lint rules that cover alias paths, relative paths, barrel imports, Node built-ins (with and without `node:`) and dynamic imports.
- check: review: verify ESLint boundary rules reject both a forbidden static import and a forbidden `await import(...)`
- source: Atlas 5834e94 · user guide f2

### WC-API-008 · Barrel files pull server code into the client bundle
- applies: utility, data-app, ai-app · phase: P2 · stack: nextjs · severity: P1
- symptom: the client bundle grows or the build fails on a Node module after importing one small helper
- cause: an `index.ts` re-exports both client helpers and server modules
- rule: Do not mix client and server exports in one barrel; keep client and server code in separate directories and import by file path.
- check: review: `rg -n "export \* from" src` reviewed for mixed barrels; bundle analyser shows no server modules in client chunks
- source: user guide f3

### WC-API-009 · Node-only APIs used in Edge or shared code
- applies: utility, data-app, ai-app, auth · phase: P2 · stack: nextjs, vercel · severity: P1
- symptom: the route works locally and fails on the platform, or a database driver or auth helper breaks an Edge route or middleware
- cause: database drivers, `node:crypto`, `Buffer`, `eval` or very new typed-array helpers in code that runs on the Edge runtime or is shared by Edge and Node
- rule: Keep database drivers and Node built-ins in Node-runtime routes and server modules; shared auth and Edge modules must use Web Crypto and standard typed arrays only (avoiding very new typed-array helpers such as `fromHex`) and be tested in an Edge-like environment; write built-ins with the `node:` prefix so they are easy to find.
- check: test: Edge-runtime unit test for shared auth/Edge modules; review `rg -l "runtime\s*=\s*['\"]edge"` for `node:`, `Buffer`, or `fromHex` usage
- source: Atlas audit BE-05 · Atlas patch E · user guide a6 · user guide f4

### WC-API-010 · Validation errors expose internal structure
- applies: utility, data-app, ai-app · phase: P2 · stack: any · severity: P2
- symptom: a 400 response lists schema paths and internal field names
- cause: `err.issues` returned as is
- rule: Validate with `safeParse` at every boundary and return a fixed error code with at most a short sanitised summary.
- check: test: route test with invalid input asserting the 400 response body has no `issues` or `path` keys
- source: user guide b6

### WC-API-011 · Server fetches user-supplied URLs
- applies: utility, data-app, ai-app · phase: P2 · stack: any · severity: P0
- symptom: the server can be made to call internal addresses or cloud metadata endpoints
- cause: outbound `fetch` to a URL taken from input, with redirects followed automatically
- rule: Call known destinations from an exact allowlist; for arbitrary URLs (webhooks, previews) resolve the host, require a public IP, disable automatic redirects, re-check after DNS resolution, and reject ambiguous URLs; keep image optimisers from fetching private addresses.
- check: test: unit tests with `http://169.254.169.254/`, `http://localhost`, `http://[::1]`, a decimal IP, and a public URL redirecting to a private IP; all rejected
- source: WCS-01 §3.2

### WC-API-012 · File uploads trusted by name and Content-Type
- applies: utility, data-app, ai-app · phase: P2, P3 · stack: any · severity: P0
- symptom: a script disguised as `.png`, or an SVG with `<script>`, is stored and served as an executable page
- cause: extension and `Content-Type` come from the client; SVG is executable XML; the original filename is kept
- rule: Allow-list extensions after decoding the name, check magic bytes, re-encode images, refuse SVG unless sanitised, generate the stored name server-side, store outside the web root or on a separate domain, serve with `Content-Disposition: attachment` where possible, and cap file and unpacked archive size.
- check: test: upload tests with a `.png` containing `<svg><script>alert(1)</script></svg>`, a `.jpg.php` filename, and an oversize file; all rejected or served as attachment
- source: WCS-01 §3.2 · WCS-02 topic 9

### WC-API-013 · Large uploads sent through the function body
- applies: utility, data-app, ai-app · phase: P2 · stack: vercel, supabase · severity: P1
- symptom: uploads fail with 413 at a few megabytes in production but work locally
- cause: serverless platforms cap request body size (check current platform limits)
- rule: Authorise the upload on the server, issue a short-lived signed upload URL, and upload directly from the browser to object storage; set per-bucket size and MIME limits.
- check: test: e2e test uploading a file larger than the platform function body limit directly to object storage on the preview
- source: WCS-02 topic 9

### WC-API-014 · Webhook signature check fails after parsing
- applies: data-app, ai-app, +commerce, payments · phase: P2 · stack: any · severity: P1
- symptom: every webhook is rejected as having an invalid signature
- cause: the body was parsed as JSON and re-serialised before the HMAC was computed
- rule: Read the raw body (`await request.text()`) first, verify the signature over those exact bytes with a constant-time comparison, then parse.
- check: test: route test replaying a recorded webhook fixture with a known HMAC signature over the raw body expects 200
- source: WCS-02 topic 9

### WC-API-015 · Webhook replays and duplicates processed twice
- applies: data-app, +commerce, payments · phase: P2, P3 · stack: any · severity: P0
- symptom: a retried event creates a second order or charge
- cause: no timestamp tolerance check and no idempotency record
- rule: Reject events outside the provider's timestamp tolerance, and record the event ID under a unique constraint in the same transaction as the business write (`ON CONFLICT DO NOTHING`); return 2xx for duplicates.
- check: test: route test sending the same webhook event twice and an event with an old timestamp; state changes once and stale event is rejected
- source: WCS-02 topic 9

### WC-API-016 · Slow webhook processing times out and triggers retries
- applies: data-app, +commerce, payments · phase: P2 · stack: any · severity: P2
- symptom: the provider retries because the handler takes too long, causing more load
- cause: heavy work done before the response
- rule: Verify and record the event, return 2xx quickly, and run slow work after the response or in a queue (check current framework docs for post-response hooks).
- check: test: route test asserting the 2xx response is sent before the slow post-response task completes
- source: WCS-02 topic 9

### WC-API-017 · Auth and quota checks fail open on errors
- applies: utility, data-app, ai-app, auth · phase: P2 · stack: any · severity: P0
- symptom: when the rate-limit store or permission lookup throws, the request is allowed
- cause: `try { check() } catch { /* continue */ }` around a guard
- rule: Make authentication, authorisation, rate-limit and quota checks fail closed, and catch exceptions on hot paths so the process does not crash.
- check: test: unit test where the auth, rate-limit, or quota dependency throws expects 401/403/429/503, never 200
- source: WCS-01 §3.2

### WC-API-018 · Internally generated config trusted without bounds
- applies: data-app, ai-app · phase: P2 · stack: any · severity: P1
- symptom: a generated feature or config file grows past what consumers expect and crashes them
- cause: files produced by your own pipeline were treated as trusted input
- rule: Validate internally generated config and data like external input, including size and count limits, before loading it.
- check: test: unit test loading a generated config file with one entry over the limit rejects it with an error, not a crash
- source: WCS-01 §3.2

### WC-API-019 · Private data stored in a shared cache
- applies: utility, data-app, ai-app, auth, multi-user · phase: P1, P2 · stack: nextjs · severity: P0
- symptom: user B sees user A's data, or caching code fails with request-API-in-cache errors and is "fixed" by removing cookies
- cause: a shared cache scope wraps code that reads cookies or headers, or a session-aware client is created inside the cache
- rule: Keep shared caches for public data; for private data authenticate outside the cache and pass only an opaque user ID (never tokens or PII, since cache keys may be stored in plain text), or use a per-user cache scope (check current framework docs).
- check: test: integration/e2e test requesting the same private URL as user A, user B, and anonymous; responses never contain another user's identifiers
- source: WCS-02 topic 4

### WC-API-020 · Cache keys omit tenant or locale
- applies: data-app, ai-app, +community, user-content, multi-user · phase: P2 · stack: nextjs · severity: P0
- symptom: data from one tenant or locale appears for another, often only after a cold start
- cause: two caching mechanisms mixed for the same data, or a cached function that reads tenant or locale implicitly
- rule: Use one caching mechanism per data set and pass every value the result depends on (tenant, user scope, locale) as an explicit argument; check current advisories for your framework's cache APIs.
- check: test: unit/integration test calling the cached function for two tenants in a fresh process asserting distinct results
- source: WCS-01 §3.2 · WCS-02 topic 4

### WC-API-021 · Personalised or authenticated responses cacheable by a CDN
- applies: utility, data-app, ai-app, auth · phase: P2, P4 · stack: any · severity: P0
- symptom: a CDN serves one user's response to another, or auth responses are reused after logout
- cause: `s-maxage` on private endpoints, no `private`/`no-store`, or reliance on `Vary: Cookie`
- rule: Send `Cache-Control: no-store` on auth and API responses with private data (`private, max-age=0` at minimum), and never rely on `Vary: Cookie` for isolation.
- check: review: `curl -sI <preview>/api/<private-endpoint>` shows `Cache-Control: no-store` or `private`, and platform cache status is not a hit
- source: Atlas audit BE-13 · WCS-02 topic 4

### WC-API-022 · Database connections exhausted from serverless functions
- applies: data-app, ai-app · phase: P2, P3 · stack: supabase, vercel · severity: P1
- symptom: "too many connections" under modest load; queries hang
- cause: a new client per request or a large per-instance pool, connecting directly instead of through a pooler
- rule: Create the database client at module scope, keep the per-instance pool tiny, connect serverless functions through the transaction-mode pooler, and disable prepared statements where that pooler requires it (check current provider docs).
- check: review: review module-scope DB client init and transaction-mode pooler config; short load test on preview watching connection count
- source: WCS-02 topic 1

### WC-API-023 · Session-level SQL features through a transaction pooler
- applies: data-app, ai-app · phase: P2, P3 · stack: supabase · severity: P1
- symptom: `SET` settings leak across requests or vanish; temp tables, advisory locks or `LISTEN` fail; prepared statement errors
- cause: a transaction-mode pooler reuses connections between transactions
- rule: Do not use session state through a transaction pooler; set timeouts per role or function, and use a session-mode or direct connection for migrations and session features.
- check: review: `rg -n "SET (SESSION|statement_timeout)|LISTEN|pg_advisory_lock|CREATE TEMP" src` reviewed against connection pooler mode
- source: WCS-02 topic 1

### WC-API-024 · Diagnostics endpoint leaks configuration
- applies: data-app, ai-app · phase: P2, P4 · stack: any · severity: P1
- symptom: a health or check endpoint prints env values, keys or full upstream errors
- cause: diagnostics added for debugging and left public
- rule: Put diagnostics behind the same authentication as the app and report names, statuses and warnings, never values.
- check: test: route test asserting diagnostics endpoint returns 401 without a session and contains no secret values with a session
- source: Atlas b5d69be · Atlas audit BE-15
