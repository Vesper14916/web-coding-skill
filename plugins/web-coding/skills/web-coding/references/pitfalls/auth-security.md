# Auth and security pitfalls

Authentication, sessions, CSRF, redirects, rate limiting, secrets and security headers.
Entry format: see `CONTRIBUTING.md`.

### WC-SEC-001 · Redirect target accepts backslash and protocol-relative paths
- applies: utility, data-app, ai-app, auth · phase: P2 · stack: any · severity: P0
- symptom: `/\evil.com` or `/\t/evil.com` passes the `next` check and the browser redirects off-site
- cause: a prefix check on the raw string; browsers normalise `\` to `/`
- rule: Reject backslashes, control characters and leading `//` in `next`, resolve it with `new URL(raw, fixedOrigin)`, require the same origin and no username or password, and return only path, search and hash; never interpolate request input into framework redirect or rewrite rules.
- check: table test (`it.each`) with `//evil.com`, `/\evil.com`, `/\t/evil.com`, `https://evil.com`, `javascript:alert(1)`, `https://app.example.com@evil.com`; all fall back to `/`
- source: Atlas audit BE-01 · user guide a7 · WCS-01 §3.2

### WC-SEC-002 · Middleware or layout is the only authentication check
- applies: utility, data-app, ai-app, auth · phase: P2 · stack: nextjs · severity: P0
- symptom: protected data is reachable by calling a route handler or server action directly, by a forged internal header on self-hosted deployments, or after client-side navigation that skips the layout
- cause: auth enforced once in middleware/proxy or a layout, with no check where data is read
- rule: Treat middleware/proxy and cookie-presence checks as optimistic redirects only; verify the session inside every route handler, server action and data-access function; behind your own reverse proxy strip internal framework headers; check current framework security advisories.
- check: tests that call each route handler and server action without a session and expect 401/403; on self-hosted staging, `curl -i -H "x-middleware-subrequest: <value from the advisory>" <staging>/<protected>` is still rejected
- source: Atlas audit BE-06 · user guide a1 · user guide rule 1 · WCS-01 §3.3 · WCS-02 topic 3

### WC-SEC-003 · Server actions treated as private functions
- applies: utility, data-app, ai-app, auth, multi-user · phase: P2 · stack: nextjs · severity: P0
- symptom: any visitor can invoke an exported server action with arbitrary arguments
- cause: an exported `"use server"` function is a public POST endpoint, but it was written as an internal helper
- rule: In every exported server action, authenticate, check ownership of the resource, and validate arguments with a schema before doing anything.
- check: `rg -l "^['\"]use server['\"]"` lists files; each exported function has a session check and `safeParse` (review); tests call actions with another user's ID and expect refusal
- source: WCS-01 §3.2

### WC-SEC-004 · Middleware exempts routes that do not exist
- applies: data-app, ai-app, auth · phase: P2 · stack: nextjs · severity: P1
- symptom: an exemption such as `/api/cron/*` sits in the matcher with no route behind it, waiting for someone to add one
- cause: allowlist written ahead of the code
- rule: Exempt only routes that exist and must be public (login, logout, health); review the exemption list whenever routes change.
- check: compare the matcher exemptions with `rg --files -g '**/route.ts' app`; every exemption maps to an existing public route
- source: Atlas audit BE-06

### WC-SEC-005 · Secrets read differently in different modules
- applies: any · phase: P2 · stack: any · severity: P0
- symptom: with a trailing space in an env var, login never succeeds, or one feature works while another returns 401
- cause: one module trimmed the value, another read `process.env.X` raw
- rule: Read each secret through one accessor that trims, treats whitespace-only as unset, and is the only place that touches `process.env` for it.
- check: unit test with `" value "` and `"   "`; `rg -n "process\.env\.<NAME>"` finds only the accessor module
- source: Atlas audit BE-02

### WC-SEC-006 · Rate limiting spoofable or unbounded
- applies: utility, data-app, ai-app, auth · phase: P2 · stack: any · severity: P1
- symptom: changing `X-Forwarded-For` resets the limit; the limiter's map grows forever; limits do nothing across serverless instances
- cause: client IP taken from the first XFF hop; no eviction; per-process memory used on a multi-instance platform
- rule: Take the client IP from the platform's trusted header, else the right-most XFF hop; evict entries and cap the key count; use a shared store for login and AI endpoints on serverless, and document that in-memory limits only hold within one instance.
- check: unit tests with a spoofed first XFF hop (still limited) and with more keys than the cap (memory bounded)
- source: Atlas audit BE-03 · user guide a5

### WC-SEC-007 · Guess counting skipped or in the wrong order
- applies: data-app, ai-app, auth · phase: P2 · stack: any · severity: P1
- symptom: an attacker can brute-force an access code because failed guesses are not counted, or cross-site requests consume the victim's limit
- cause: checks run as compare → rate limit, or the limiter only counts successes
- rule: Order login checks as same-origin → rate limit → compare, and count every attempt, including wrong guesses.
- check: test sending N wrong codes then the right one within the window; the last request gets 429
- source: Atlas lesson 2.6 gate pattern (ada8e72)

### WC-SEC-008 · Cross-site requests can trigger state changes
- applies: utility, data-app, ai-app, auth · phase: P2 · stack: any · severity: P0
- symptom: a form on another site posts `text/plain` to a JSON endpoint and succeeds; login has no origin check
- cause: no Origin or Fetch Metadata check, no content-type enforcement, and trust in SameSite or CORS to stop CSRF
- rule: For every cookie-authenticated mutation, allow only `Sec-Fetch-Site: same-origin` (or `none`), otherwise require `Origin` to equal the allowed origin exactly; reject `"null"` and unparseable origins with 403, not 500; return 415 when a JSON endpoint gets another content type; do not rely on built-in action CSRF checks alone (check current framework docs).
- check: `curl -X POST` with `Origin: https://evil.example` (403), `Origin: null` (403), `Origin: %%%` (403), `Content-Type: text/plain` (415)
- source: Atlas audit BE-04 · Atlas patch D · user guide a4 · WCS-01 §3.3

### WC-SEC-009 · GET requests change state
- applies: utility, data-app, ai-app, auth · phase: P2 · stack: any · severity: P1
- symptom: link prefetching, an `<img>` tag or a crawler triggers deletes or updates
- cause: mutations exposed on GET routes
- rule: Make GET handlers read-only; put every state change behind POST/PUT/PATCH/DELETE with CSRF protection.
- check: review every `export async function GET` and every GET route; test that GET leaves the data unchanged
- source: user guide a4 · WCS-01 §3.3

### WC-SEC-010 · No logout, or logout leaves the session valid
- applies: data-app, ai-app, auth · phase: P2 · stack: any · severity: P2
- symptom: users cannot end a session on a shared device, or the old cookie still works after logout
- cause: logout not implemented, or it only deleted the cookie client-side
- rule: Provide logout that invalidates the session server-side, clears the cookie and responds with `Cache-Control: no-store`.
- check: e2e test: log out, replay the old cookie with curl, expect 401
- source: Atlas audit BE-04 · WCS-01 §3.3

### WC-SEC-011 · Weak session tokens
- applies: data-app, ai-app, auth · phase: P2 · stack: any · severity: P0
- symptom: the cookie never expires server-side, is a static unsalted hash of the access code, or can be compared byte by byte
- cause: hand-rolled session value without signature, expiry or format check
- rule: Use a signed token with a server-side expiry (for example `exp.HMAC(exp)`), validate its format with a regex before anything else (old formats count as invalid, never throw), check `exp` is a safe integer in the future, and derive the key so that rotating the access code or secret invalidates every session.
- check: unit tests with expired, tampered, legacy-format, empty and very long cookies; all invalid, none throw
- source: Atlas audit BE-05 · Atlas patch E

### WC-SEC-012 · Secret comparison leaks timing or crashes on length
- applies: any · phase: P2 · stack: any · severity: P1
- symptom: comparing tokens with `===` leaks timing; `timingSafeEqual` throws on unequal lengths and returns 500
- cause: direct comparison, or constant-time comparison on unvalidated input
- rule: Compare secrets in constant time after hashing both sides to a fixed length (or after validating format and equal byte length); on Edge use `crypto.subtle.verify` for HMACs.
- check: unit test with `""`, `"abc"` and `"a".repeat(200)`; each returns false without throwing
- source: Atlas audit BE-05 · user guide a3 · user guide rule 8

### WC-SEC-013 · Auth code shared by Edge and Node uses Node APIs
- applies: data-app, ai-app, auth · phase: P2 · stack: nextjs · severity: P1
- symptom: the gate works in route handlers and breaks in middleware, or the reverse
- cause: `Buffer`, `node:crypto` or very new typed-array helpers in a module both runtimes import
- rule: Write modules imported by both Edge and Node with Web Crypto and standard typed arrays only.
- check: `rg -n "Buffer\.|node:crypto|fromHex" <shared-auth-module>` prints nothing; a test runs the module in an Edge-like environment
- source: Atlas audit BE-05 · Atlas patch E · user guide a6

### WC-SEC-014 · Session cookie attributes incomplete
- applies: data-app, ai-app, auth · phase: P2 · stack: any · severity: P1
- symptom: the session cookie is readable by script, sent to subdomains, or behaves differently across browsers
- cause: missing `HttpOnly`/`Secure`, a `Domain` attribute, or relying on browser SameSite defaults
- rule: Set session cookies with `HttpOnly`, `Secure`, `Path=/`, an explicit `SameSite` (`Lax` or `Strict`), no `Domain`, and preferably the `__Host-` prefix; behind a proxy decide HTTPS from the trusted forwarded-proto header.
- check: `curl -si -X POST <preview>/api/login ...` and inspect `Set-Cookie`
- source: Atlas audit BE-05 · user guide a2 · WCS-01 §3.3 · WCS-02 topic 3

### WC-SEC-015 · `__Host-` cookie dropped in development
- applies: data-app, ai-app, auth · phase: P2 · stack: any · severity: P2
- symptom: login works on the preview but not on `http://localhost`
- cause: a `__Host-` cookie set with `secure: false` in development; browsers reject `__Host-` cookies without `Secure`
- rule: Never drop `Secure` from a `__Host-` cookie; in development either serve localhost over HTTPS or use a different cookie name without the prefix.
- check: unit test that the cookie name has the `__Host-` prefix only when `secure` is true; e2e login on the dev server
- source: user guide erratum 3

### WC-SEC-016 · Session tokens stored in browser storage
- applies: data-app, ai-app, auth · phase: P2 · stack: any · severity: P1
- symptom: any XSS can read the session or refresh token
- cause: JWT or refresh token kept in `localStorage` or `sessionStorage`
- rule: Keep session and refresh tokens in `HttpOnly` cookies, never in script-readable storage.
- check: `rg -n "(local|session)Storage\.setItem\([^)]*(token|jwt|session)" -i` prints nothing
- source: WCS-01 §3.3

### WC-SEC-017 · Session ID kept across login or privilege change
- applies: data-app, ai-app, auth · phase: P2 · stack: any · severity: P1
- symptom: session fixation: a session set before login stays valid after it
- cause: the same session identifier reused when the user authenticates or gains rights
- rule: Issue a new session identifier on login and on every privilege change.
- check: e2e test comparing the session cookie before and after login; values differ
- source: WCS-01 §3.3 · WCS-02 topic 3

### WC-SEC-018 · Password policy that weakens passwords
- applies: data-app+community, ai-app+community, user-content, multi-user, auth · phase: P0, P2 · stack: any · severity: P1
- symptom: users must use symbols and change passwords regularly, yet breached passwords are accepted
- cause: legacy composition and rotation rules; no breached-password check
- rule: Follow current OWASP ASVS authentication guidance: minimum length, a breached-password check, no forced composition rules or periodic rotation, and MFA for higher assurance levels (check current ASVS for the numbers).
- check: unit test rejecting a known breached password and accepting a long passphrase without symbols
- source: WCS-01 §3.3

### WC-SEC-019 · Passwords hashed with a fast hash
- applies: data-app+community, ai-app+community, user-content, multi-user, auth · phase: P2 · stack: any · severity: P0
- symptom: a leaked user table can be cracked quickly
- cause: SHA-256, MD5 or a low work factor used for passwords
- rule: Prefer a managed auth provider; if you store passwords, use a memory-hard password hash such as Argon2id with parameters from the current OWASP Password Storage Cheat Sheet.
- check: `rg -n "createHash\(['\"](md5|sha1|sha256)" src` not used on passwords; unit test that the stored hash has the Argon2id prefix and configured parameters
- source: WCS-02 topic 3

### WC-SEC-020 · OAuth flow without PKCE and state
- applies: data-app, ai-app, auth · phase: P2 · stack: any · severity: P0
- symptom: authorization codes can be intercepted or injected; mix-up attacks between providers
- cause: implicit flow, or authorization code flow without PKCE and a one-time `state`
- rule: Use the authorization code flow with PKCE (`S256`), a one-time `state`, and issuer validation (or a separate callback per issuer).
- check: inspect the authorize URL for `code_challenge_method=S256` and `state`; test that the callback rejects a reused or missing `state`
- source: WCS-02 topic 3

### WC-SEC-021 · Server trusts an unverified session read
- applies: data-app, ai-app, auth · phase: P2 · stack: supabase · severity: P0
- symptom: authorisation can be bypassed with a tampered cookie
- cause: the server used a client method that reads the session from the cookie without verifying the JWT
- rule: On the server verify the token (claims verified against the signing keys, or a user lookup when revocation must be current); never authorise from an unverified session read (check current provider docs for the method names).
- check: grep: supabase-getsession-server; no `auth.getSession(` in server modules, route handlers, middleware or proxy, server components or `"use server"` files
- source: WCS-02 topic 3

### WC-SEC-022 · Token refresh drops cookies and logs users out
- applies: data-app, ai-app, auth · phase: P2 · stack: supabase, nextjs · severity: P1
- symptom: users are logged out at random during normal use
- cause: middleware/proxy refreshed the token but returned a new response without copying cookies, triggering refresh-token reuse detection
- rule: Follow the provider's server-side template exactly: write refreshed cookies to both request and response and return the same response object.
- check: e2e test that keeps a session open past the access-token lifetime and keeps working
- source: WCS-02 topic 3

### WC-SEC-023 · MFA enforced only in the UI
- applies: data-app+community, ai-app+community, user-content, multi-user · phase: P2, P3 · stack: supabase · severity: P1
- symptom: a user who skipped the second factor can still read sensitive rows through the API
- cause: the assurance level was checked in the UI but not in database policies
- rule: Enforce the required assurance level (for example `aal2`) in a restrictive row-level policy on sensitive tables, not only in the UI.
- check: SQL test querying the table with an `aal1` JWT returns no rows
- source: WCS-02 topic 3

### WC-SEC-024 · Accounts from different identity providers collide
- applies: data-app+community, ai-app+community, user-content, multi-user · phase: P2 · stack: any · severity: P1
- symptom: signing in with a second provider that reports the same email takes over an existing account
- cause: users keyed by email instead of provider and subject
- rule: Key external identities by provider ID plus subject, and link accounts only after the user proves control of both.
- check: test signing in through two providers with the same email; two separate identities until explicitly linked
- source: WCS-01 §3.3

### WC-SEC-025 · Magic links consumed by mail scanners
- applies: data-app, ai-app, auth · phase: P2 · stack: supabase · severity: P2
- symptom: users click a fresh magic link and get "link expired"
- cause: corporate mail security scanners open the link first
- rule: Use one-time codes, or a landing page that requires a click to complete sign-in, instead of single-use links that sign in on GET.
- check: e2e test: fetching the link with curl first does not consume it
- source: WCS-01 §3.4

### WC-SEC-026 · ID checks stop path traversal but not access to other users' data
- applies: data-app, ai-app, auth, multi-user · phase: P2, P3 · stack: any · severity: P0
- symptom: changing an ID in the URL shows another user's record (IDOR), or `../` reaches files
- cause: IDs validated for format only, with no ownership condition in the query
- rule: Constrain ID format (UUID or a strict pattern) and include the session's user or tenant ID in every data-access query.
- check: route tests: `../secret` returns 400; another user's ID returns 403 or 404
- source: user guide b4 · WCS-01 §3.2

### WC-SEC-027 · Server secrets shipped in the client bundle
- applies: any · phase: P1, P2, P4 · stack: any · severity: P0
- symptom: a service-role key, private API key or token is visible in the browser's JavaScript
- cause: a secret given a public prefix (`NEXT_PUBLIC_`, `VITE_`, `PUBLIC_`), or a server module imported into client code
- rule: Never give a secret a public env prefix; after each build scan client output for secret patterns and fail the build on a match.
- check: grep: bundle-secrets, public-secret-names; CI runs wc-check after the build, so the client output in `.next/static` and `out` is scanned for key-shaped strings, and `NEXT_PUBLIC_` names that look secret fail
- source: research 02 C7#14 · WCS-01 §3.3 · WCS-02 topic 8 · WCS-03 §A.2

### WC-SEC-028 · Secrets written into source, images or tool config
- applies: any · phase: any · stack: any · severity: P0
- symptom: keys appear in the repository, a Dockerfile `ENV`, an MCP config file, logs or chat
- cause: quick-start instructions that inline keys; no secret manager in the workflow
- rule: Keep secrets only in the platform's secret store or environment settings (marked sensitive where supported), commit only `.env.example` with names, and never print secrets in logs or paste them into chat.
- check: grep: env-files, committed-secrets; no `.env*` other than `.env.example` and no key-shaped strings in repository files; a maintained secret scanner on the full diff is still recommended (WC-CI-030)
- source: WCS-01 §3.3 · WCS-03 §A.2 · research 02 C7#2

### WC-SEC-029 · Private content inlined in server-rendered HTML
- applies: data-app, ai-app, auth · phase: P1, P2 · stack: any · severity: P1
- symptom: private notes or prompt text are present in the page source of a page served before login, or cached in HTML
- cause: sensitive data rendered into the initial HTML for convenience
- rule: Fetch sensitive content and prompts on demand from a protected API instead of inlining them in server-rendered HTML.
- check: `curl -s <preview>/<page>` without a session does not contain a known private string from the fixture data
- source: Atlas ada8e72

### WC-SEC-030 · Security headers missing, or missing on API routes
- applies: any · phase: P1, P2, P4 · stack: any · severity: P1
- symptom: no `nosniff`, framing allowed, `X-Powered-By` exposed; pages have headers but `/api/*` does not
- cause: no header config, or headers set only in middleware whose matcher excludes `/api`
- rule: Set static security headers for all paths in the global config (`X-Content-Type-Options: nosniff`, `frame-ancestors`/`X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`), disable `X-Powered-By`, add CSP and HSTS in production only, and do not send deprecated headers such as `Public-Key-Pins` or an enabled `X-XSS-Protection`.
- check: `curl -sI <preview>/` and `curl -sI <preview>/api/health` both show the header set
- source: Atlas audit BE-13 · WCS-01 §3.6 · WCS-02 topic 2

### WC-SEC-031 · Nonce-based CSP silently disables static rendering
- applies: showcase, content · phase: P1, P4 · stack: nextjs · severity: P2
- symptom: after adding CSP, every page renders dynamically and CDN caching stops
- cause: per-request nonces force dynamic rendering
- rule: Decide per site between nonce CSP (dynamic) and hash-based or static CSP (keeps static output); for static sites prefer static headers (check current framework docs).
- check: build output lists the expected static routes after CSP is added; `curl -sI` shows a cache hit on the second request
- source: WCS-02 topic 2

### WC-SEC-032 · Framework running without current security patches
- applies: any · phase: P0, P4 · stack: any · severity: P0
- symptom: the app runs a framework release with a published critical advisory
- cause: versions pinned at project start and never compared with security releases
- rule: At project start and before each launch, check the framework's current security advisories and upgrade to the latest patched release; if an exposed version was deployed, rotate every secret it could read.
- check: `npm audit --omit=dev --audit-level=high` passes, and the framework version is compared with the current security release notes (record the date in the PR)
- source: user guide a1 · WCS-01 §3.3 · WCS-02 topic 4
