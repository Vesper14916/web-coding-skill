# P2 Backend

## Purpose

Replace the DAL's fixture implementation with real storage, add writes, auth and env
validation, all to the frozen contract. The UI does not change when the DAL implementation
changes: the same pages, the same props, the same e2e specs. The fixtures that fed the UI
now test the real implementation, so a mismatch fails CI instead of surfacing on the
preview. For trait `ai` and sites that depend on a third-party API, a short **P2 spike**
runs before P1a to prove the external service works at an acceptable cost.

## Inputs

- P1b gate passed: contract frozen at v1, pages on the fixture DAL, smoke e2e green.
- Data model with the permission model; for L3–L4 the first migration and generated types.
- `.env.example` with the planned names; hosts allowed in the cloud environment.

## Steps

1. **One env module, validated at startup.** Read every env var in one server-only module
   (`server/env.ts`) and parse it with a zod schema: trim values, treat empty or
   whitespace as unset, and fail the build or the first request when a required var is
   missing. Branch the schema on the deployment environment where it matters: Preview
   must not hold a production-only secret, Production must hold every required var. No
   other file reads `process.env` directly. `NEXT_PUBLIC_*` variables hold only public
   values and are frozen at build time.
2. **Server-only boundary.** Every module that touches secrets, storage or auth starts with
   `import "server-only"`. Data shared across requests is deep-frozen.
3. **Real DAL reads.** Implement each DAL function against real storage behind the same
   interface: JSON or Markdown in git for L1 (see
   [../json-in-git/README.md](../json-in-git/README.md)), Supabase for L3–L4 (server
   client, typed with the generated types). Every result parses with the contract's output
   schema before it leaves the DAL. Keep the fixture implementation selectable for tests
   and previews. The swap PR touches `server/` and tests, not `ui/`.
4. **Writes.** Server Actions for forms in the site's own pages; Route Handlers for callers
   outside the page (agents, scripts, webhooks, client fetches). Both call the DAL. For
   each, one PR per resource or flow (`P2: …`):
   - parse every input with the contract (`.strict()`, length and size limits, limit
     before trimming); reject with 400 and a safe message;
   - check the body size from the bytes read, not only `Content-Length`;
   - set `Cache-Control: no-store` (or `private`) on personal and auth responses;
   - redact secrets from upstream errors before they reach the client;
   - write requests check same origin (`Origin`, `Sec-Fetch-Site`; reject `"null"` and
     unparsable values with 403, never 500) and, for JSON APIs, `Content-Type` (415).
     Order: origin → rate limit → credential check; wrong guesses count against the limit.
5. **Auth, when the `auth` trait is on.** Choose the method in the category file: an
   access gate for `personal-system`, Supabase Auth for `multi-user`. The edge layer
   (`proxy.ts` or `middleware.ts`, by installed Next.js major) only redirects; **every**
   DAL function, Server Action and Route Handler that touches private data calls one
   server-side session check itself, using the call that verifies the user, not one that
   only decodes a cookie. Exempt only routes that exist (login, logout). Compare secrets
   in constant time after hashing both sides. Redirect targets: reject backslashes and
   control characters, resolve against a fixed base, compare origins.
6. **Rate limits** on login and every write or cost-bearing endpoint. In-memory counters
   hold only within one instance; on Vercel use a central store or the platform firewall
   (check current docs). Export a reset function for tests. Take the client IP from the
   platform's trusted header, not the first `X-Forwarded-For` hop.
7. **Contract and route tests.** Run the P0 fixtures through the real DAL (round trip) and
   the handlers: valid fixtures give valid responses, invalid fixtures give 400. Route
   tests call handlers directly for 401, 403, 415, 429 and redirects.
8. **Preview environment.** For every var in `.env.example`: set it for Preview (and for
   Production only where needed; write-capable and production secrets go to Production
   only). Env changes do not reach existing deployments: **redeploy** the preview, then
   exercise the feature on it. Put the preview URL and what you exercised in the PR.
9. **Show the owner.** The owner repeats the P1b click-through against real data on the
   preview. Only after they confirm a feature, harden its edges (retries, timeouts,
   unusual inputs).

### P2 spike (trait `ai`, third-party APIs), before P1a

One route, one provider call, the evaluation set from P0, streaming that reports errors
before the first token, measured latency and cost per call, a time budget below the
platform's function limit (check current docs). Done when the evaluation set meets its
acceptance rules (results table in the PR), the reviewer has checked the results against
the rules, and the owner accepts the cost and the wait in plain words ("about this much per
answer, about this many seconds"). Record it in `state.md` (`phase: P2-spike`); the full P2
gate runs after P1b.

### Trait `ai` in the full P2

- Keys live only in the env module on the server; never in client code, prompts, logs or
  errors.
- Stream responses; pass the request's abort signal to every upstream call; one total time
  budget across retries and fallbacks; an empty or whitespace-only first chunk is a
  failure.
- Parse structured model output with the contract before storing or rendering it.
- **Mocks for e2e and CI**: a fake provider with recorded streams (success, empty first
  chunk, mid-stream error, truncation). CI never calls a real provider and holds no
  provider key; mock mode refuses to start in a production deployment. Live evaluation
  runs on demand with a budget, outside the required check.

## Outputs

- Env module validated at startup; `.env.example` in sync.
- Real DAL implementation behind the unchanged interface; fixture implementation kept for
  tests.
- Server Actions and Route Handlers with strict input validation, origin and content-type
  checks, rate limits.
- Server-side session check in every private entry point (trait `auth`).
- Contract round-trip tests and route tests, including negative cases.
- Preview environment configured, redeployed and exercised.

## Pitfalls to load

```
node .agents/skills/web-coding/scripts/pitfalls.mjs query --category <c> --phase P2 --stack <s1,s2> .web-coding
```

Add `--files <changed paths>` before each PR; auth and the contract are the strict zone,
so rerun with `--all` if entries were omitted. Topics:
[../pitfalls/backend-api.md](../pitfalls/backend-api.md),
[../pitfalls/auth-security.md](../pitfalls/auth-security.md),
[../pitfalls/ai-integration.md](../pitfalls/ai-integration.md) (trait `ai`),
[../pitfalls/deploy.md](../pitfalls/deploy.md) (preview env vars, redeploy),
[../pitfalls/ci-testing.md](../pitfalls/ci-testing.md) (route tests, env stubbing).

## Category notes

- **showcase, content**: no P2. A contact form or newsletter uses a third-party service.
  If one server route is unavoidable (a form proxy), apply steps 1, 2, 4 and 6 to it and
  record the exception under `## Decisions`.
- **utility**: no P2 unless it gains `user-data`. A paid API key makes it ai-like: one
  route, key server-side, rate limit and cost ceiling, as a recorded exception.
- **data-app**: full P2. `personal-system`: the access gate, DAL reads from JSON in git,
  and write endpoints for agents or shortcuts (bearer token or signature, idempotency key,
  schema check, quick return). `multi-user`: Supabase Auth's verifying user call in every
  entry point; the database policies come in P3. See
  [../categories/data-app.md](../categories/data-app.md).
- **trait `ai`**: spike before P1a, full P2 after P1b (section above).
- **trait `payments`**: verify webhook signatures on the raw body with a timestamp window,
  make handlers idempotent, use the provider's test keys on previews.

## Gate

- [ ] **G-P2-01** (CI) Contract round-trip tests pass: the fixtures run through the real DAL implementation, and every result parses with the contract's output schema.
- [ ] **G-P2-02** (CI) Negative tests pass for every write: extra field, over-limit value and wrong type return 400.
- [ ] **G-P2-03** (CI, one-way) Trait `auth`: every private DAL function, Server Action and Route Handler rejects a request without a valid session (route tests assert 401 or the login redirect).
- [ ] **G-P2-04** (CI, one-way) Writes reject cross-origin requests (403) and wrong content types (415); a redirect test with `/\evil.com` and `//evil.com` stays on the site.
- [ ] **G-P2-05** (CI, preview) The preview of the PR's last commit deployed with the env module's startup validation passing (a missing required var fails that deployment), and the preview e2e job passed against it. After an env var change, redeploy first, so this check runs on the new values.
- [ ] **G-P2-06** (CI, one-way) The client bundle scan finds no secrets; every server module that reads secrets imports `server-only`.
- [ ] **G-P2-07** (CI) Login and every write or cost-bearing endpoint return 429 past the limit (the test uses the reset function, not spoofed IPs).
- [ ] **G-P2-08** (CI) Only the env module reads `process.env`, and its tests show a missing required var fails and a production-only secret is refused on Preview.
- [ ] **G-P2-09** (owner, preview) You used the site on the preview with real data, on your phone and on a computer, and each flow does what you asked for.
- [ ] **G-P2-10** (CI, reviewer) The UI did not change for the DAL swap: the swap PR touches no file under `ui/`, and the P1b e2e specs pass unchanged.
- [ ] **G-P2-11** (CI, reviewer) Trait `ai`: route tests and e2e use the fake provider and recorded streams; the CI workflow holds no provider key.

## ID changes from earlier versions

| Old (v0.2) | Now | Change |
|---|---|---|
| G-P2-01 to -04, -06 to -08 | same IDs | wording follows the DAL; G-P2-03, -04, -06 marked `one-way` |
| G-P2-05 | G-P2-05 | `agent, preview` → `CI, preview` (startup env validation plus preview e2e) |
| G-P2-09 | G-P2-09 | `user` → `owner` |
| — | G-P2-10, -11 | new: unchanged UI on the DAL swap; AI mocks in CI |
