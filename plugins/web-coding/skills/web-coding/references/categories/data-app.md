# data-app

Sites where people create, view and change stored data: dashboards, personal systems,
CRUD apps, booking and sign-up tools. Default traits: **`user-data`**, plus `auth` when
anything is private and `multi-user` at L4. Persistence: L1–L4. Phases:
**P0 → P1a → P1b → P2 → P3 → P4** (with trait `ai`: P0 → P2 spike → P1a → P1b → P2 → P3 →
P4). P3 (storage and access policies) carries the highest risk.

## When this category applies

- Data must survive a reload on another device, or be seen by someone else.
- Records have structure and rules (status, references, history), not only prose.
- Something other than a human in a browser writes data: an AI agent, a script, a voice
  assistant, a scheduled job.

If none of these holds, route lower (see [README.md](README.md)).

## Golden path here

- Next.js App Router + TypeScript + Tailwind, zod contract, the DAL in `server/dal/`,
  Vercel with a preview per PR. Check current docs for versions and platform limits.
- Storage: JSON or JSONL in git (L1) or Supabase (L3–L4), stepping up only on a signal
  (see "Storage step-up path"). Other databases (SQLite, D1, others) are unsupported
  alternatives: say so once.
- JSON in git: [../json-in-git/README.md](../json-in-git/README.md). Headless e2e:
  [../e2e/README.md](../e2e/README.md).

## Persistence levels in data-app

| Level | Who writes | Storage | Auth |
|---|---|---|---|
| L1 | The owner and the owner's agents, through git | JSON or JSONL files in git, validated at build time | Access gate |
| L3 | The owner, through the site or an API | Supabase (Postgres) | Access gate or one Supabase Auth account |
| L4 | Many users | Supabase with row-level security | Supabase Auth (`multi-user`); per-user policies |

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

The DAL lives in `server/dal/`; Server Components in `app/` call it and pass contract
types to `ui/`. Enforce the table with lint `no-restricted-imports` patterns that cover
alias paths, relative paths and bare built-in names, on every source extension. A lint
failure is the boundary; do not rely on review. Swapping storage then touches only the DAL
implementation; a redesign touches only `ui/` and the stylesheet.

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
  layout in the contract (a fixed "three positions" layout); use a bounded list plus tags.
- The same schema validates the data file at build time, API inputs, browser storage read
  back, and test builders. A typo in a field fails loudly instead of being dropped.
- Generate JSON Schema from zod with zod's own converter when other tools need it.

### JSON-in-git storage

- Data lives in one or a few files under `data/`. Append-heavy logs use JSONL (one record
  per line), so an append is a one-line diff and a broken line does not hide the rest.
- `npm run build` runs `validate` first; a bad data commit fails the build and the host
  keeps serving the last good deployment.
- Pages read through one DAL function (`getSnapshot()`), once per render, cached per request.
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

- P0: non-goals include "no multi-user"; traits are `user-data, auth` (no `public-seo`); the
  four layers and the access method are recorded.
- P1b: the layer lint rule is active (G-P1B-05).
- P2: the access gate's route tests cover 401, wrong code, rate limit and the redirect.
- P3: append-only check and byte-identical write-back run in CI, with explicit-baseline
  failure tested (part of G-P3-07).

## Trait: multi-user

Accounts and per-user data (L4, with `auth`). Brief rules:

- Supabase Auth; on the server use the call that verifies the user, not one that only
  decodes a stored session.
- Row-level security on every table in an exposed schema; policies per operation, scoped to
  the authenticated role, with the user-id lookup wrapped so it runs once per query and an
  index on every filtered column. No allow-all policies.
- Policy tests as anonymous and as a second user, in CI, against a database rebuilt from
  migrations (G-P3-04 to G-P3-06).
- Previews on database branches or a separate project seeded with fixtures; never
  production data. Add preview domains to the auth provider's redirect allowlist.
- The privileged database key exists only on the server and never in client env vars.
- Trait `user-content` adds moderation, reporting, abuse rate limits and a privacy note.

## Other traits

- **`ai`**: AI features follow [ai-app.md](ai-app.md) "Rules that hold in every phase";
  AI output goes to an inbox at the lowest trust level; the P2 spike runs before P1a.
- **`payments`**: hosted checkout, webhook signature on the raw body, idempotent handlers;
  not on Vercel Hobby (check current terms).
- **`user-content`**: implies `auth` and `multi-user`; moderation state is a column with a
  policy.
- **`public-seo`**: usually off for a data-app (`noindex`); on for public pages of a
  multi-user app, which then need metadata and a sitemap that list no private pages.

## Storage step-up path

Start at the lowest level that works. Keep the zod contract as the single authority at every
step; only the DAL implementation in `server/dal/` changes.

| Step | Storage | Good for |
|---|---|---|
| 1 | JSON or JSONL in git (L1) | Single writer or few writers, read-heavy, small data, changes visible after a deploy |
| 2 | Supabase Postgres (L3, then L4 with `multi-user`) | Writes from the site, queries and indexes, read-your-own-writes, row-level security, more data |

**Step up from JSON in git when** any of these appears:

- write conflicts on the data file become regular;
- data commits approach Vercel's deploy limits or the git host's API rate limits;
- a data file approaches the size the git host's file API handles fully, or a directory
  grows past what its listing API returns (check current docs for both);
- the owner needs to write from the site and see the result at once;
- queries need indexes, joins or full-text search;
- the data includes private information that should not live in a repository.

**How to step up:**

1. Write the SQL schema as a migration, the permission matrix and the generated types (as
   P0 does for L3–L4); align the zod contract and add a round-trip test for every fixture.
2. Write an idempotent import script: parse every record with the contract, insert with
   "do nothing on conflict", report counts.
3. Replace the DAL implementation behind the same interface; UI and types do not change.
4. Switch rendering to dynamic or on-demand revalidation; call revalidation after writes.
5. Keep an export to JSON, so the old format remains the backup and the way back.
6. Re-run the P2 and P3 gates for the new level.

Supabase's free plan caps active projects, pauses inactive ones and has no automatic
backups (check current terms). A paused database breaks background writers silently; the
scheduled backup from P3 is required on the free plan. Revisit the single-database choice
when more than two L3 sites need to stay live.

## Pitfalls to load

```
node .agents/skills/web-coding/scripts/pitfalls.mjs query --category data-app --phase <P> --stack nextjs,<json-in-git|supabase>,vercel .web-coding
```

Entries tagged `data-app/personal-system` apply only to that profile. Topics:
[../pitfalls/data-contract.md](../pitfalls/data-contract.md),
[../pitfalls/auth-security.md](../pitfalls/auth-security.md),
[../pitfalls/backend-api.md](../pitfalls/backend-api.md),
[../pitfalls/ci-testing.md](../pitfalls/ci-testing.md),
[../pitfalls/deploy.md](../pitfalls/deploy.md),
[../pitfalls/remote-workflow.md](../pitfalls/remote-workflow.md).
