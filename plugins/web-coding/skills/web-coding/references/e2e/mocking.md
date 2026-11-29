# Mocking the model and external APIs in e2e

The e2e gate must be deterministic, free and runnable without secrets. Nothing in it may
call a real model or a real third-party API. There are two layers, because a browser test
can only intercept what the browser requests.

| What is called | Who calls it | Mock it with |
|---|---|---|
| Third-party API fetched by the page (maps, weather, analytics) | Browser | `MOCKS` in `e2e/fixtures.ts` (`page.route`) |
| The app's own API route (`/api/chat`, `/api/items`) | Browser | Not mocked in flow tests; the real route runs in mock mode. `page.route` only in UI-state tests (section 3) |
| The model provider, a payment API, email, any server-side SDK | Server | The app's mock mode, switched on by an env var in `SERVER_ENV` |

The fixture blocks and reports every external request that is neither mocked nor in
`ALLOWED_HOSTS`, so a new third-party call shows up as a test failure, not as flakiness.

## 1. Server-side mock mode

Put every external dependency behind one small interface, chosen at startup:

```ts
// lib/ai/model.ts (sketch; adapt names to the project)
export interface ChatModel {
  stream(input: ChatInput, signal: AbortSignal): AsyncIterable<string>;
}

export function getModel(): ChatModel {
  if (process.env.AI_MOCK === "1") {
    if (isProductionDeployment()) throw new Error("AI_MOCK must not be set in production");
    return mockModel; // replies from e2e/fixtures/ai/*.json
  }
  return realModel(); // reads the key here, server-only
}
```

Rules:

- **One switch per dependency**, named in `.env.example` and set in the config's
  `SERVER_ENV`. The template uses `AI_MOCK` and `EXTERNAL_API_MOCK` as examples.
- **Refuse in production.** `npm run start` usually runs with `NODE_ENV=production`, so that
  variable cannot tell a test server from a real deployment. Use the hosting platform's
  deployment-environment variable (check current docs for its name) and throw at startup
  when mock mode meets a production deployment. Add a unit test for the refusal.
- **Fixtures, not logic.** The mock returns recorded or hand-written replies selected by a
  fixture name (a header such as `x-e2e-fixture` that only the mock reads, or a keyword in
  the prompt). It does not imitate the model.
- **Stream like the real thing.** Emit the reply in several chunks, in the same wire format
  the real route sends, so the streaming UI, the stop button and partial rendering are
  exercised. No real delays; if a test needs a slow stream, the fixture says so and the
  test waits on the UI, not on time.
- **Cover the failure states** with their own fixtures: provider error, rate limited,
  timeout, empty reply, malformed structured output, a reply cut off mid-stream, a refusal.
  Each one has a test that asserts what the user sees.
- **Injection fixtures** for AI apps: model replies containing markup, `javascript:` links
  and image links that leak data; the test asserts nothing executes and nothing loads
  (core AI pitfalls).
- **Same contract.** The mock's replies pass through the same parsing and validation as real
  replies. If the contract changes, the fixtures fail first.

Record-and-replay (capture real responses once, replay in tests) is fine when the recording
is reviewed, stripped of keys and personal data, and committed as fixtures. Re-record on
purpose, never automatically in CI.

## 2. Browser-side mocks

For APIs the page calls directly, add entries to `MOCKS` in `e2e/fixtures.ts`:

```ts
const MOCKS: Mock[] = [
  { url: /^https:\/\/api\.example\.com\/v1\/weather\b/, json: { tempC: 21 } },
  { url: /^https:\/\/api\.example\.com\/v1\/weather\/fail\b/, status: 503, body: "" },
];
```

- Match on origin and path, anchored, so a mock never swallows another host.
- Mocked responses are exempt from the HTTP ≥ 400 check, so error-state mocks are allowed.
- Allow a host for real (`ALLOWED_HOSTS`) only for static assets that cannot break a test,
  such as a font CDN, and only if CI's network reaches it.
- Service workers are blocked in the config, because their requests bypass `page.route`.
  A PWA's offline behaviour needs its own spec with workers allowed.

## 3. UI-state tests with route mocks

To show a loading, empty or error state quickly, a spec may override the app's own API in
that one test:

```ts
test("chat shows the rate-limit message", async ({ page, problems }) => {
  problems.expectStatus("/api/chat", 429);
  await page.route("**/api/chat", (r) => r.fulfill({ status: 429, json: { error: "rate_limited" } }));
  await page.goto("/chat");
  // ...
});
```

Routes added in a test take precedence over the fixture's catch-all. The guard cannot tell
this response was mocked, so declare the expected status with `problems.expectStatus`. If the
UI logs the failure with `console.error`, fix the UI or add a narrow `IGNORED_CONSOLE` entry
with a reason. Keep at least one flow per feature that goes
through the real route in mock mode, so the UI and the server stay in agreement.

## 4. Time, randomness and data

- Fixed time zone and locale in the config. For time-dependent UI, control the clock with
  Playwright's clock API (check current docs) instead of waiting.
- Seed or stub randomness the UI shows (shuffles, generated ids in visible text).
- Each test creates the data it needs, with unique names, and does not depend on another
  test having run. Tests run in parallel and in any order.
- Never point e2e at production data or a shared real database. Local runs use fixtures or
  a throwaway database the test setup creates.
