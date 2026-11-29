# data-app

Sites where people create, view and change stored data: dashboards, personal systems,
CRUD apps, booking and sign-up tools. All five phases run (P0 → P1 → P2 → P3 → P4), and P3
(storage and access policies) carries the highest risk.

## When this category applies

- Data must survive a reload on another device, or be seen by someone else.
- Records have structure and rules (status, references, history), not only prose.
- Something other than a human in a browser writes data: an AI agent, a script, a voice
  assistant, a scheduled job.

If none of these holds, route lower (see [README.md](README.md)).

## Default stack

- Next.js (App Router) + TypeScript, zod contract, Tailwind; hosted with preview deploys
  per PR. Check current docs for versions and platform limits.
- Storage by persistence level, stepping up only on a signal (see "Storage step-up path").
- Modules: `stack:nextjs`, `stack:<storage>`, `stack:<host>`, `concern:security`,
  `concern:e2e-testing`. First-party: `wc-data-json-in-git:wc-data-json-in-git` for
  `stack:json-in-git` (see [../modules.md](../modules.md)).

## Persistence levels in data-app

| Level | Who writes | Storage | Auth |
|---|---|---|---|
| L1 | The owner and the owner's agents, through git | JSON or JSONL files in git, validated at build time | Access gate |
| L3 | The owner, through the site or an API | SQLite-compatible hosted database, or Postgres | Access gate or one passkey/OAuth account |
| L4 | Many users | Postgres with row-level security | Auth provider; per-user policies |

L0 and L2 are not data-app levels: a site at L0 or L2 belongs in a lower category.

## Profile: personal-system

One user, small data, written mostly by the owner's AI agents or scripts. Examples: a
research dashboard, a progress or knowledge log, a quantified-self board. Distilled from
Atlas, a personal research system built entirely by agents in remote sessions, where the UI
was redesigned five times and an AI feature was built, hardened and deleted, while the
contract, the layering and the checks never changed.

### Non-goals to write in P0

- No accounts, teams, tenants or roles. Adding multi-user to a single-user system widens the
  attack surface for no user benefit.
- No speculative interfaces: no write methods "for later", no adapters for storage you do
  not use yet.
- No local-first sync engine as the primary store when agents write the data.

### Four layers

| Layer | Contains | May import |
|---|---|---|
| `data/` | Content only (JSON, JSONL) | nothing |
| `core/` | Contract (zod schemas), pure functions, derivations | `core/` only; no Node built-ins, framework, React or `server-only` |
| `server/` | Storage, auth, AI calls; each entry file starts with `import "server-only"` | `core/`, `data/` |
| `ui/` | Components | `core/` only |
| `app/` | Routes; passes server data to UI | all of the above |

Enforce the table with lint `no-restricted-imports` patterns that cover alias paths, relative
paths and bare built-in names, on every source extension. A lint failure is the boundary;
do not rely on review. Swapping storage then touches only `server/storage/`; a redesign
touches only `ui/` and the stylesheet.

### Zod contract

- One schema module is the authority. Every object `.strict()`; every string and list has
  an upper bound; field docs live in JSDoc next to the field.
- Dataset rules in `superRefine`: one id namespace across collections, references exist,
  times are monotonic, business invariants ("no confirmed action while a blocking question
  is open").
- Non-empty text is checked with `.refine(s => s.trim().length > 0)`; never `.trim()` as a
  transform, so the file written back stays byte-identical. "Not filled" has exactly one
  representation (`null`).
- `CONTRACT_VERSION` constant plus a changelog with the reason for each change. Do not encode
  layout in the contract (fixed "three slots"); use a bounded list plus tags.
- The same schema validates the data file at build time, API inputs, browser storage read
  back, and test builders. A typo in a field fails loudly instead of being dropped.
- Generate JSON Schema from zod with zod's own converter when other tools need it.

### JSON-in-git storage

- Data lives in one or a few files under `data/`. Append-heavy logs use JSONL (one record
  per line), so an append is a one-line diff and a broken line does not hide the rest.
- `npm run build` runs `validate` first; a bad data commit fails the build and the host
  keeps serving the last good deployment.
- Pages read through one function (`getSnapshot()`), once per render, cached per request.
  The parsed snapshot is deep-frozen.
- Data commits are separate from code commits (prefix `data:`). A code PR shows no diff in
  `data/`.
- A non-code writer (voice assistant, script, another agent) gets its own short protocol in
  `AGENTS.md`: which file, which fields, which commit prefix, which check to run. Its first
  writes go through a PR; direct pushes come later, if the user agrees.
- Push conflict protocol for writers: on a rejected push, pull, replay the append on the
  latest version, validate, push. Never force-push.
- Changing data needs a redeploy, or on-demand revalidation when data is read at runtime.
  Hosts limit deploys per day; frequent data commits are a step-up signal.
- Writers that use the hosting provider's file API write serially (or through a multi-file
  commit API); parallel writes to one file conflict.

### Append-only checks

For records that must not be rewritten (logs, experiment notes, history):

- A pure function compares the previous and new raw JSON after canonicalising (sorted keys),
  indexes by id, and reports deleted ids, missing ids and duplicate ids instead of throwing.
- Each collection has a field allowlist: `NOTHING` may change, `only(...)` these may change,
  or `except(...)` these may not. Status may change; the body may not.
- Baseline resolution in tests: explicit base ref (fail if it is given but missing) → the
  host's previous-deploy commit → `HEAD` when the data file has uncommitted changes →
  `HEAD~1`. Never `catch { return }` around the check: a skipped check is a passed check.
- Also check that parse-then-write reproduces the file byte for byte.
- Corrections are new compensating records, never edits of old ones. When the log grows,
  derive a snapshot with a deterministic reducer.

### Provenance and trust

- Records carry a provenance level (for example `verified`, `agent_inferred`,
  `unverified_import`) plus source, time and actor. AI output starts at the lowest level.
- Rule enforced in schema, reducer and tests: a lower-trust write never overwrites a
  verified field. AI proposals for verified records go to an inbox for the owner to accept.
- A high trust level requires a source of the same level in the schema.
- The UI always shows the level: an AI label with freshness on agent-written records.

### Access gate

A single access code for the owner, not an account system:

- Edge layer (proxy or middleware) redirects pages to `/login` and returns 401 for APIs.
  It exempts only `/login`, `/api/login`, `/api/logout`. Every route checks again on the
  server (defence in depth); the edge check alone is never the auth.
- Cookie value `exp.HMAC(secret)`, HttpOnly, SameSite=Lax, Secure behind HTTPS; the server
  checks format and expiry. Changing the code or the secret invalidates all cookies.
- Compare codes in constant time after hashing both to equal length. Read the code through
  one accessor that trims; whitespace-only means unset.
- Order on login: same-origin check → rate limit → compare. Failures count. Use a central
  rate-limit store on serverless hosts.
- Safe `next` redirect; logout route; `noindex` and a disallowing `robots.txt`.
- Private content and prompts are fetched from protected APIs on demand, not inlined in
  server-rendered HTML.
- Code shared by edge and server runtimes uses Web Crypto only.

Alternatives, recorded in `state.md` if chosen:

| Method | Use when | Watch for |
|---|---|---|
| Host's deployment protection | Zero code, owner has a host account | Default scope may cover previews only; extend it to production |
| Zero-trust proxy (identity-aware) | Owner wants SSO or one-time email codes | Generated host URLs bypass the proxy unless also protected; verify the proxy's JWT on the server |
| Passkey | Best phone experience | Lock registration after the first credential; register two credentials or keep recovery codes |

Agents and shortcuts that write through an API use a separate bearer token or signature,
an idempotency key, a schema check, and an inbox write that returns quickly.

### UI notes

- Distinguish *truly empty* (last sync succeeded, nothing new), *failed with no data*
  (error state with reason and retry), and *failed with cached data* (keep showing the
  cache with a stale banner).
- Phone first: the owner checks it on the phone. Status never by colour alone.

### Tests

- Frozen snapshot fixture for content assertions; typed builders for edge cases.
- Production data only for invariants that always hold (schema, append-only).
- CI: `validate → typecheck → lint → test → build`, the same command as local.

### Personal-system gate additions

Treat these as part of the phase gates for this profile (track them in `state.md`):

- P0: non-goals include "no multi-user"; the four layers and the access method are recorded.
- P1: the layer lint rule is active (G-P1-05).
- P2: the access gate's route tests cover 401, wrong code, rate limit and the redirect.
- P3: append-only check and byte-identical write-back run in CI, with explicit-baseline
  failure tested (part of G-P3-07).

## Profile: multi-user

Accounts and per-user data (L4). Brief rules; a full module is expected later:

- Hosted auth provider; on the server use the call that verifies the user, not one that only
  decodes a stored session.
- Row-level security on every table in an exposed schema; policies per operation, scoped to
  the authenticated role, with the user-id lookup wrapped so it runs once per query and an
  index on every filtered column. No allow-all policies.
- Policy tests as anonymous and as a second user, in CI, against a database rebuilt from
  migrations (G-P3-04 to G-P3-06).
- Previews on database branches or a separate project seeded with fixtures; never
  production data. Add preview domains to the auth provider's redirect allowlist.
- The privileged database key exists only on the server and never in client env vars.
- `+community` adds moderation, reporting, abuse rate limits and a privacy note.

## Storage step-up path

Start at the lowest level that works. Keep the zod contract as the single authority at every
step; only `server/storage/` changes.

| Step | Storage | Good for |
|---|---|---|
| 1 | JSON or JSONL in git (L1) | Single writer or few writers, read-heavy, small data, changes visible after a deploy |
| 2 | SQLite-compatible hosted database (L3): libSQL-type services when hosting on serverless Node platforms; D1 when hosting on Cloudflare | Writes from the site, queries and indexes, read-your-own-writes, more data |
| 3 | Supabase Postgres (L3 or L4) | Multi-user with row-level security, realtime, vector search, extensions |

**Step up from JSON-in-git when** any of these appears:

- write conflicts on the data file become regular;
- data commits approach the host's deploy limits or the git host's API rate limits;
- a data file approaches the size the git host's file API handles fully, or a directory
  grows past what its listing API returns (check current docs for both);
- the user needs to write from the site and see the result at once;
- queries need indexes, joins or full-text search;
- the data includes private information that should not live in a repository.

**Step up from SQLite when**: several concurrent writers hit write-lock errors, data nears
the provider's database size cap, or you need multi-user row-level security, realtime or
Postgres extensions.

**How to step up:**

1. Write the new storage schema from the zod contract (an ORM schema is fine); add a
   round-trip test for every fixture.
2. Write an idempotent import script: parse every record with the contract, insert with
   "do nothing on conflict", report counts.
3. Replace the storage implementation behind the same interface; UI and types do not change.
4. Switch rendering to dynamic or on-demand revalidation; call revalidation after writes.
5. Keep an export to JSON, so the old format remains the backup and the way back.
6. For SQLite → Postgres, map types deliberately (booleans and timestamps differ).
7. Re-run the P3 gate for the new level.

Watch free tiers: some pause inactive projects or have no automatic backups (check current
docs). A paused database breaks background writers silently.

## Pitfalls to load

```
node <skill-dir>/scripts/pitfalls.mjs query --category data-app --phase <P> --stack <s> .web-coding
```

Entries tagged `data-app/personal-system` apply only to that profile. Topics:
[../pitfalls/data-contract.md](../pitfalls/data-contract.md),
[../pitfalls/auth-security.md](../pitfalls/auth-security.md),
[../pitfalls/backend-api.md](../pitfalls/backend-api.md),
[../pitfalls/ci-testing.md](../pitfalls/ci-testing.md),
[../pitfalls/deploy.md](../pitfalls/deploy.md),
[../pitfalls/remote-workflow.md](../pitfalls/remote-workflow.md).
