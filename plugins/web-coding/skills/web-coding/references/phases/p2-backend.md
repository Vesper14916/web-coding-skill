# P2 Backend

## Purpose

Implement the server side to the frozen contract: API routes or server actions, auth, input
validation, rate limits and environment variables, then switch the UI from fixtures to the
real API. The same fixtures that fed the UI in P1 now test the API, so a mismatch between
frontend and backend fails CI instead of surfacing on the preview. For ai-app and
third-party-API-heavy sites, a short P2 **spike** runs before P1 to prove the external
service works at an acceptable cost.

## Inputs

- P1 gate passed: contract frozen at v1, pages on fixtures, smoke e2e green.
- Data model with the permission model (who reads, who writes).
- `.env.example` with the planned variable names; hosts allowed in the cloud environment.
- Modules for `stack:<backend>`, `concern:security` (or fallbacks).

## Steps

1. **One env module.** Read and validate every env var in one server-only module with a zod
   schema (trim values; empty or whitespace means unset; fail the build when a required var
   is missing). No other file reads `process.env` directly. Client-exposed variables
   (`NEXT_PUBLIC_*` and the like) hold only public values and are frozen at build time.
2. **Server-only boundary.** Every server module that touches secrets, storage or auth
   starts with `import "server-only"` (or the stack's equivalent). Shared data that lives
   across requests is deep-frozen.
3. **Implement each endpoint to the contract**, one PR per resource or flow (`P2: …`):
   - parse every input with the contract schema (`.strict()`, length and size limits,
     limit before trimming); reject with 400 and a safe message;
   - check the request body size from the actual bytes, not only `Content-Length`;
   - return data that parses with the contract's output schema;
   - set `Cache-Control: no-store` (or `private`) on personalised and auth responses;
   - redact secrets from every upstream error before it reaches the client.
4. **Auth in depth.** Choose the auth method from the category file (access gate for a
   personal system, a hosted auth provider for multi-user). The edge layer (proxy or
   middleware) may only redirect; **every** route handler, server action and server
   component that reads private data calls one server-side session check itself. Exempt
   only routes that exist (login, logout). Compare secrets in constant time after hashing
   both sides to equal length.
5. **Write requests.** Check same origin (`Origin`, `Sec-Fetch-Site`; reject `"null"` and
   unparsable values with 403, never 500), require `Content-Type: application/json` for JSON
   APIs (415 otherwise), and keep the order: origin → rate limit → credential check. Wrong
   guesses count against the limit.
6. **Rate limits.** Limit login and every write or cost-bearing endpoint. In-memory
   counters work only within one instance; on serverless hosting use a central store or the
   platform's firewall rules. Export a reset function for tests instead of spoofing IPs.
   Take the client IP from the platform's trusted header, not the first `X-Forwarded-For` hop.
7. **Redirect targets.** Any `next` or return URL: reject backslashes and control characters,
   resolve against a fixed base, compare origins. Test with `/\evil.com`, `//evil.com`.
8. **Contract tests.** Import the P0/P1 fixtures in API tests: valid fixtures produce valid
   responses, invalid fixtures produce 400. Add route tests that call the handlers directly
   for 401, 403, 415, 429 and redirects.
9. **Switch the UI to the API.** Replace the fixture branch of the data-access function with
   the real call. The fixture switch stays for tests and previews.
10. **Configure the preview environment.** For every var in `.env.example`: set it for
    Preview (and Production only where needed; write-capable or production secrets go to
    Production only), **redeploy** the preview (env changes do not reach existing
    deployments), then exercise the feature on the preview. Record the preview URL and what
    you exercised in the PR description.
11. **Show the user on the preview.** The user repeats the click-through from P1 against the
    real backend. Only after they confirm a feature, harden its edges (retries, timeouts,
    unusual inputs).

**P2 spike (ai-app, third-party APIs), before P1:** one route, one provider call, the
evaluation set from P0, measured latency and cost per call, timeout budget below the
platform's function limit (check current docs), streaming that reports errors before the
first token. The spike is done when the evaluation set meets its acceptance rules (results
in the PR), G-P2-05 holds for the spike route, and the user accepts the measured cost and
latency. Record this in `state.md`; the full P2 gate runs after P1.

## Outputs

- Server-only env module and `.env.example` in sync.
- API routes or server actions implementing the contract, with strict input validation.
- Server-side session check called by every private entry point.
- Same-origin and content-type checks, rate limits, safe redirects.
- Contract tests and route tests (including negative cases).
- UI reading from the API; fixture switch kept for tests.
- Preview environment configured and exercised.

## Pitfalls to load

```
node <skill-dir>/scripts/pitfalls.mjs query --category <c> --phase P2 --stack <s> .web-coding
```

Add each active module's `references/` directory. Topics:

- [../pitfalls/backend-api.md](../pitfalls/backend-api.md): body limits, strict schemas,
  redaction, cache headers, abort signals, time budgets.
- [../pitfalls/auth-security.md](../pitfalls/auth-security.md): auth only at the edge,
  open redirects, CSRF, cookie format, constant-time compare, rate-limit bypass.
- [../pitfalls/ai-integration.md](../pitfalls/ai-integration.md) for ai-app: streaming,
  fallback providers, empty answers, total time budget, model IDs in env vars.
- [../pitfalls/deploy.md](../pitfalls/deploy.md): preview env vars, redeploy after change,
  secrets scoped to the wrong environment.
- [../pitfalls/ci-testing.md](../pitfalls/ci-testing.md): route tests, env stubbing,
  tests that assert a bug.

## Category notes

- **showcase, content**: usually no P2. A contact form or newsletter uses a third-party
  service. If one server route is unavoidable (a form proxy), apply steps 1, 3, 5 and 6 to
  it and record the exception in `state.md`.
- **utility**: usually no P2. If the tool calls a paid API, it becomes ai-app-like: keys
  server-side, one route, rate limit and cost ceiling.
- **data-app**: full P2. For the `personal-system` profile the backend is small: the access
  gate, read endpoints for content that must not be inlined in page HTML, and any write
  endpoints for agents or shortcuts (idempotency key, schema check, append to an inbox,
  return quickly). For multi-user, the auth provider's server-side user check (one that
  verifies the token, not one that only decodes the session) runs in every entry point.
  See [../categories/data-app.md](../categories/data-app.md).
- **ai-app**: spike first, then the full P2 after P1. Pass the request's abort signal to
  every upstream call, share one total time budget across retries and fallbacks, treat an
  empty or whitespace-only first chunk as a failure, parse every structured model output
  with the zod schema before storing it, keep prompts built from data (never stale literal
  state), escape user content embedded in prompts, put model IDs in env vars with a
  diagnostic check after deploy.
- **+commerce**: verify webhook signatures on the raw body with a timestamp window, make
  handlers idempotent, use the provider's test keys on previews.

## Gate

- [ ] **G-P2-01** (CI) Contract tests pass: the same fixtures that feed the UI test the API, and every response parses with the contract's output schema.
- [ ] **G-P2-02** (CI) Negative tests pass for every endpoint: extra field, over-limit value and wrong type return 400.
- [ ] **G-P2-03** (CI) Every private entry point rejects a request without a valid session (route tests assert 401 or the login redirect).
- [ ] **G-P2-04** (CI) Write endpoints reject cross-origin requests (403) and wrong content types (415); a redirect test with `/\evil.com` and `//evil.com` stays on-site.
- [ ] **G-P2-05** (agent, preview) Every var in `.env.example` is set for Preview, the preview was redeployed after the last change, and the feature was exercised on it (URL and time in the PR).
- [ ] **G-P2-06** (CI) The client bundle scan finds no secrets; every server module that reads secrets imports `server-only`.
- [ ] **G-P2-07** (CI) Login and every write or cost-bearing endpoint return 429 past the limit (test uses the reset function, not spoofed IPs).
- [ ] **G-P2-08** (CI) Only the env module reads `process.env` (a lint rule or grep step in `npm run check` fails on any other read).
- [ ] **G-P2-09** (user, preview) The user repeated the click-through against the real backend on the preview and confirmed each flow.
