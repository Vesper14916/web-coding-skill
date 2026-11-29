# utility

Single-purpose tools a visitor uses: a calculator, a unit or file converter, a formatter,
a timer, a planner that lives on one device, an interactive visualisation of data the
visitor brings. Success means the result is correct for every input, including the odd
ones, and the visitor never loses work. Default traits: **`public-seo`**. Persistence: L0,
or L2 when it saves in the browser. Phases:
**P0 → P1a (waivable) → P1b (+ logic unit tests) → P4**; P2–P3 only if the tool gains
`user-data`. Nothing is kept on a server.

## When this category applies

- The main flow is input → process → output.
- The logic can run in the browser, or calls only a public API that needs no secret.
- Anything saved stays on the visitor's device; losing it on another device is acceptable
  as long as the visitor can export it.

## What does not belong here

| Looks like utility, but | Route to | Why |
|---|---|---|
| Results must follow the user to another device, or be shared by link | [data-app](data-app.md) | Needs `user-data`, a server store, P2 and P3 |
| The tool calls a paid API or a model with a key | [ai-app](ai-app.md), or utility + trait `ai` | A key needs a server route, limits and a cost ceiling |
| The page explains something and has a small widget | [content](content.md) or [showcase](showcase.md) | Reading is the main purpose; the widget is one component |
| One person's records with history and statuses, edited by agents | [data-app](data-app.md) `personal-system` | Machine writers and invariants decide it |

Boundary cases:

- **Calculator that saves history** stays utility when the history is in the visitor's
  browser (L2) with export and import. It becomes data-app when the owner says "I want to
  see my history on my phone and my laptop" or "send the result to a colleague as a link
  that keeps working". Ask which one; do not assume sync.
- **Share by URL** (state encoded in the query or hash, nothing stored) stays utility. Keep
  the encoded state small, versioned and parsed with the contract on load.
- **Tool that calls a free public API** stays utility if the API needs no key and allows
  browser calls (check its terms and CORS). Handle its failure as an error state.
- **Tool with a paid API key**: if the key is the only server part, keep utility, switch
  on trait `ai` (or record one P2 exception route for a non-AI API) with the key
  server-side, a rate limit and a cost ceiling, as in
  [../phases/p2-backend.md](../phases/p2-backend.md); if the model's answer is the value,
  route to ai-app.

## Golden path here

- Next.js App Router + TypeScript + Tailwind on Vercel, default rendering (the tool page
  is prerendered; the interactive part is a client component). Never `output: 'export'` on
  Vercel.
- zod for the input, output and stored-state schemas; the logic as pure functions in
  `core/` with unit tests (Vitest or the test runner the template uses).
- For L2 the DAL is a client module with the same function shapes (for example
  `ui/storage/`), parsing every stored value with the contract.
- Vite, Svelte, Solid or an Astro island are unsupported alternatives: say so once.

## Persistence

L0 (nothing saved) or L2 (the visitor's browser). For L2:

- **Storage choice**: `localStorage` for small settings and drafts; IndexedDB for larger or
  structured data and files. Check current docs for quotas; browsers can evict storage
  under pressure and in private windows.
- **Read back through the schema**: every stored value carries a `version` and is parsed
  with `safeParse`; on failure discard it (or offer to download the raw value) and start
  clean. A provider at the root never throws on bad stored data.
- **Migrations**: a pure function per version step (`v1 → v2`), unit-tested with stored
  fixtures from each old version.
- **Export and import**: export everything to a JSON file (and CSV where a table is the
  natural form); import parses the file with the same schema, shows what will change, and
  never merges silently. Say on the page that data lives only in this browser.
- **No secrets and no session tokens** in browser storage.

## Offline behaviour

Decide in P0 which of these the tool promises, and write it as an acceptance criterion:

1. **Survives reload**: state persists across reload and tab close (L2).
2. **Works offline after the first visit**: a service worker caches the app shell; updates
   are announced ("new version, reload") instead of swapping code mid-task. Test the
   update path, not only the first install.
3. **Installable**: a web app manifest and icons, only if the owner asks for it.

If the tool calls a network API, show an offline or failed state with retry and keep the
visitor's input.

## Phases in utility

### P0 Define

- The contract is the **input and output types of the core logic** plus the stored-state
  schema (for L2). The logic is pure functions in `core/` with no DOM, framework or
  storage imports.
- **Fixtures are input → expected output pairs**, chosen from real cases the owner gives,
  plus boundaries (zero, negative, empty, maximum length, unusual units, locale
  separators) and invalid inputs with the expected message. They become unit tests.
- Rounding, precision and units are decided and written down (for money use integer minor
  units or a decimal library; never binary floats for display totals).
- For L2: the data model names what is stored, its version, and that only the visitor
  writes it; export and import are in the acceptance criteria.
- Offline promise chosen (see above).

### P1a Explore (waivable)

Usually waived with `[-]` and the reason "plain tool". If the owner cares about the look,
two directions of the main screen are enough.

### P1b Frontend (+ logic unit tests)

- **Unit tests for the logic module first**: every P0 fixture pair, the boundaries, and
  property-style checks where they are cheap (convert then convert back returns the input
  within the stated precision). They run in `npm run check`.
- `ui/` imports only the contract and the logic module; storage goes through the client
  DAL that parses with the schema (G-P1B-05).
- Input handling: validate as the user types without blocking; error text names the field
  and the rule; inputs keep their value after an error; numeric input respects the locale
  or states the expected format.
- States: empty (what to enter), result, invalid input, and for network calls loading and
  failed.
- L2: export and import buttons, a visible note on where the data lives, a "clear data"
  action with confirmation.
- Smoke e2e: the main calculation with a known input at phone and desktop widths; reload
  keeps state (L2); export then import restores it.

### P2 and P3

Skipped unless the tool gains `user-data` (then it is a data-app). A key-holding route is a
recorded exception (see "Boundary cases"). P3's ideas apply to browser storage: schema
readback, versioned migrations, export as backup.

### P4 Launch

The production smoke test runs the core calculation with a known input. G-P4-08 is the
browser export: run it on production and open the file (`[-]` at L0, with reason).
Rollback is a redeploy; it does not migrate stored data back, so migrations stay
backward-readable for one version.

## Gate additions

Inside existing gate IDs:

- **G-P0-05**: every input → expected-output fixture and every stored-state fixture (each
  version) is a passing test; invalid inputs produce the expected messages.
- **G-P1B-02**: empty, result and invalid-input states exist (plus loading and failed for
  network calls).
- **G-P1B-04**: the smoke e2e covers reload persistence for L2.
- **G-P1B-10**: logic unit tests run inside `npm run check`.

One new gate item, because no existing item covers browser data round-trips:

- [ ] **G-P1B-UTIL-01** (CI, owner, preview) L2: export then import restores the same state and corrupt stored data is discarded without a crash (CI tests), and you exported your data on the preview and brought it back. `[-]` at L0.

## Traits

- **`public-seo`** (default on): title, description, Open Graph image and sitemap for the
  tool page. Off: `noindex`.
- **`user-data`**: storing on a server makes it a [data-app](data-app.md); re-route.
- **`ai`**: a model call adds a server route with the key, rate limit and cost ceiling,
  and the P2 spike before P1a.
- **`payments`**: a paid tool uses a hosted checkout; unlocking features after payment
  needs a server check, which adds `user-data` and `auth` (a data-app). Not on GitHub
  Pages or Vercel Hobby (check current terms).
- **`user-content`**: implies `auth` and `multi-user`; a data-app at L4.

## Upgrade path

| To | Trigger | What to add |
|---|---|---|
| [data-app](data-app.md) | Sync across devices, shared links that keep working, more than one person's data | `user-data`; contract for stored data (the L2 schema is the start); P2 (real DAL, auth), P3 (storage); import from the browser export |
| [ai-app](ai-app.md) | A model's answer becomes the main value | P2 spike, evaluation set, keys server-side, cost ceiling |
| [content](content.md) | The tool becomes one page among many articles | Move the tool into a component of a content site |

The browser export format is the migration path: the data-app import script reads it.

## Pitfalls to load

```
node .agents/skills/web-coding/scripts/pitfalls.mjs query --category utility --phase <P> --stack nextjs,vercel .web-coding
```

Topics: [../pitfalls/frontend.md](../pitfalls/frontend.md) (storage readback, corrupt
storage, state tearing, focus, touch targets),
[../pitfalls/data-contract.md](../pitfalls/data-contract.md) (strict schemas, limits,
versioned shapes), [../pitfalls/ci-testing.md](../pitfalls/ci-testing.md) (tests that
assert a bug, test globs), [../pitfalls/auth-security.md](../pitfalls/auth-security.md)
(no tokens in browser storage).
