# ai-app

Sites whose main value is a model's output: a chat assistant, question answering over a
set of documents, a writing or image generation tool, an extraction or classification
tool. Success means the output is useful, stable across changes, safe to show, and its
cost stays under a ceiling the owner chose. Default traits: **`ai`**. Persistence: L0–L4.
Phases: **P0 → P2 spike → P1a → P1b → P2 → P3 → P4** (P3 skipped at L0). The biggest
unknown is whether the model does the job at an acceptable cost and latency, so a backend
spike runs before any UI. Any other category with trait `ai` takes the same order.

## When this category applies

- Remove the model and nothing useful is left.
- The site calls a model provider (or a paid inference API) with a key that must stay on a
  server.
- Quality is judged by output against acceptance rules, not by pages and states alone.

## What does not belong here

| Looks like ai-app, but | Route to | Why |
|---|---|---|
| A dashboard or tracker with an "AI summary" button | [data-app](data-app.md) + trait `ai` | Without the AI it is still useful; the AI rules apply to that one feature |
| A blog with AI-assisted writing done by the author offline | [content](content.md) | The site itself calls no model |
| A tool using a free public API with no key | [utility](utility.md) | No secret, no cost ceiling |
| A static page demoing a model with recorded outputs | [showcase](showcase.md) | Nothing is called at runtime |

Boundary cases:

- **Chat over my own documents** (papers, notes, manuals) is ai-app. If only the owner uses
  it, it is ai-app at L3 with the data-app access gate and the documents in the owner's
  storage; if several people upload their own documents, L4 with row-level security and
  retrieval filtered by owner **inside** the query.
- **Personal research tracker with AI suggestions** is data-app `personal-system`: the
  records are the value; AI output goes to an inbox at the lowest trust level.
- **Generation tool with accounts and credits** is ai-app at L4 with `auth`, `multi-user`
  and usually `payments`.
- **One-shot generator with nothing stored** (paste text, get a rewrite) is ai-app at L0:
  P3 is skipped, but keys, limits and the cost ceiling still apply.

## Golden path here

- Next.js App Router + TypeScript + zod contract; Route Handlers that stream; Vercel with a
  function time limit that fits the time budget (check current docs). Storage when needed:
  Supabase Postgres with its vector extension for documents and embeddings, following
  data-app's step-up rules. Model calls live behind the DAL (`server/dal/` or
  `server/ai/`), so the UI never knows which provider answers.
- **Provider access**: one server module that builds requests and parses responses as pure
  functions, so it can be tested offline. An SDK is fine if it streams, accepts an abort
  signal and can be replaced by a fake in tests. Model IDs, base URLs and limits live in
  env vars validated by the env module; check current provider docs for model names,
  context sizes and prices, never hard-code them.
- Other front ends or hosted vector stores are unsupported alternatives: say so once.

## Persistence

| Level | Stores | Notes |
|---|---|---|
| L0 | Nothing | Stateless tool; still needs per-client rate limits |
| L2 | Conversations in the visitor's browser | Parsed with the contract on readback; export; no keys or tokens stored |
| L3 | Owner's documents, conversations, usage records | Access gate or one account; storage credentials server-side |
| L4 | Many users' conversations, documents, embeddings | Row-level security on every table, including embeddings; per-user cost records |

Model output is stored only after it parses with the contract schema, marked with the
lowest trust level (see "Provenance and trust" in [data-app.md](data-app.md)).

## Rules that hold in every phase

1. **Keys server-side only.** Never in client code, client-exposed env vars, prompts,
   logs, traces or error messages. Redact upstream errors. Bundle scan in CI (G-P1B-08,
   G-P2-06).
2. **Cost ceiling.** Per request (input and output size limits), per user or client (rate
   limit and daily budget), per day for the whole site (provider-side spend limit plus an
   alert). A request over budget is refused before the call, with a message.
3. **Time budget.** One total budget below the platform's function limit, shared by
   retries and fallbacks; the request's abort signal passed to every upstream call;
   nothing retried that cannot succeed (auth, validation, content filter).
4. **Untrusted text everywhere.** User input, retrieved documents and model output are all
   untrusted. The system prompt is not a security boundary: permissions are enforced in
   code, tools get least privilege, and an action with side effects needs the user's
   confirmation. Strip invisible Unicode from inputs; escape user content embedded in
   prompts so it cannot forge structure; render model output as text or through a
   sanitiser, never as raw HTML; parse structured output with zod, not a greedy regex.
5. **Retrieval respects access** inside the search query (filter by owner or tenant in the
   vector query), never by filtering results afterwards.
6. **Mock the model in CI.** CI never calls a real provider: tests use a fake provider and
   recorded streams (success, empty first chunk, mid-stream error, truncation). Live
   evaluation runs on demand or on a schedule with a budget, outside the required check.

The detail behind each rule is in [../pitfalls/ai-integration.md](../pitfalls/ai-integration.md):
time budgets and abort (WC-AI-001, WC-AI-004), streaming and fallbacks (WC-AI-005 to
WC-AI-010), prompt structure and injection (WC-AI-012 to WC-AI-016), secrets and
retrieval access (WC-AI-017, WC-AI-018), limits and cost visibility (WC-AI-019,
WC-AI-025), model IDs (WC-AI-020), stored output (WC-AI-021), offline testing (WC-AI-023),
third-party tools (WC-AI-024). Load them with the query below rather than copying them.

## Phases in ai-app

### P0 Define

- `SPEC.md` as usual, plus the **evaluation set**: 5–10 fixed inputs taken from the
  owner's real use, each with acceptance rules for the output (must contain, must not
  contain, must cite a source, must refuse, maximum length, structured output parses).
  Include at least one adversarial input (an instruction hidden in a document or in the
  user's text) and one out-of-scope request.
- The contract covers the request, each streamed event, the final message, stored
  conversations and documents, and structured outputs.
- Requirements written as numbers the owner agrees: cost ceiling per request, per user and
  per day; timeout budget; maximum input size. Check current provider prices before
  proposing numbers.
- Data model: who may read each conversation and document, whether prompts and outputs
  are logged, and for how long.
- Hosts for the provider listed in `state.md`; the key requested through the environment's
  secret mechanism, never pasted into chat.

### P2 spike (before P1a)

One route, one provider call, the evaluation set from P0, streaming that reports errors
before the first token, measured latency and cost per call, the timeout budget enforced.
Done when the evaluation set meets its acceptance rules (results table in the PR), the
reviewer has checked them, and the owner accepts the cost and the wait in plain words (see
[../phases/p2-backend.md](../phases/p2-backend.md)). If the model cannot meet the rules,
stop and revise the spec with the owner before building UI.

### P1a Explore and P1b Frontend

P1a shows each direction with a recorded streamed answer from the spike fixtures, never a
live model call. P1b: streaming UI with a stop button; partial output kept when the
stream breaks, marked as incomplete; limits shown (input length, history trimmed) instead
of silent failure; confirmation before closing unsaved output; sources shown for retrieval
answers; an AI label on generated content. Fixtures include a recorded stream and a failed
stream.

### P2 Backend (full)

The spike route hardened to the frozen contract: input limits, same-origin and content
type checks, rate limits and budgets (G-P2-07), the fake provider in route tests and e2e
(G-P2-11),
structured output parsed before use, a diagnostic check that the configured model IDs
exist after deploy.

### P3 Database

Conversations, documents and embeddings follow data-app rules for their level. Embeddings
carry the owner and the source document id; deleting a document deletes its chunks.
Usage records per user and day back the cost ceiling.

### P4 Launch

Model IDs confirmed on production; provider spend limit set; alerts on cost, error rate
and latency; error tracking that does not record prompts or outputs by default.

## Gate additions

Inside existing gate IDs:

- **G-P0-03**: the spec contains the evaluation set and the cost and time numbers.
- **G-P0-09**: provider host and key name listed; the key is not in any file.
- **G-P2-01**: route tests use the fake provider and recorded streams; CI makes no
  provider call.
- **G-P2-07**: rate limit and budget refusal tested.
- **G-P3-04, G-P3-05**: include retrieval: another user's documents never appear in
  search results.
- **G-P4-05**: the owner received a test cost or error alert.

New gate items, because the evaluation set is the category's quality check:

- [ ] **G-P2-AI-01** (reviewer, owner) Spike: the reviewer checked the results table in the PR against each acceptance rule of the evaluation set (real provider, with cost and latency per call); you accepted the cost per answer and the wait, told in plain words.
- [ ] **G-P4-AI-01** (CI, reviewer) After the last prompt or model change, the on-demand evaluation workflow ran against the production configuration, and the reviewer checked its recorded results against the acceptance rules.

## Upgrade path

ai-app is the top of the category ladder; upgrades happen inside it: L0 → L2 (keep
conversations) → L3 (owner's documents) → L4 (many users). Each step re-enters P3 with the
new level. If the AI later becomes a side feature, re-route to data-app and keep the AI
rules for that feature.

## Traits

- **`ai`** (default on): the rules above.
- **`auth`**, **`multi-user`**: an owner's private documents need `auth` (L3); many users'
  documents need `multi-user` (L4) with retrieval filtered by owner inside the query.
- **`payments`**: credits or subscriptions through a hosted checkout; webhook-driven
  balance updates (signature on the raw body, idempotent); the cost ceiling is enforced
  from the stored balance, not from the client. Not on Vercel Hobby (check current terms).
- **`user-content`**: shared conversations or user-published outputs imply `auth` and
  `multi-user`, plus moderation of generated content and reporting.
- **`public-seo`**: on for a public tool page; conversations and outputs are never
  indexed.

## Pitfalls to load

```
node .agents/skills/web-coding/scripts/pitfalls.mjs query --category ai-app --phase <P> --stack nextjs,<json-in-git|supabase>,vercel .web-coding
```

Topics: [../pitfalls/ai-integration.md](../pitfalls/ai-integration.md),
[../pitfalls/backend-api.md](../pitfalls/backend-api.md),
[../pitfalls/auth-security.md](../pitfalls/auth-security.md),
[../pitfalls/data-contract.md](../pitfalls/data-contract.md),
[../pitfalls/ci-testing.md](../pitfalls/ci-testing.md),
[../pitfalls/deploy.md](../pitfalls/deploy.md).
