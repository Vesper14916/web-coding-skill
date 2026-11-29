# JSON-in-git: pattern guide

The repository is the database. Data lives in JSON (or JSONL) files under version control,
a zod contract is the single definition of its shape, every build validates it, and checks
in CI stop history from being rewritten. Distilled from the Atlas project, a single-user
personal system whose data is written by AI agents and a voice assistant through commits.

Contents: 1 fit · 2 layout · 3 contract · 4 build-time validation · 5 append-only checks ·
6 writers · 7 conflicts · 8 size and stepping up · 9 tests.

## 1. When it fits

Fits when all of these hold:

- One person or a few trusted writers; readers may be many.
- Reads far outnumber writes; writes come in batches or a few times a day.
- The dataset is small enough to load whole into memory and filter in TypeScript.
- A short delay before a write is visible (a deploy, or a revalidation) is acceptable.
- Nothing in the data is private beyond what the repository's visibility protects.

Gains: zero operations, full version history, every change reviewable as a diff, and any
tool that can make a commit (an agent, a script, a voice assistant) can be a writer.

Does not fit: many users writing at once, per-user private data, queries that need
indexes, writes that must be visible to the writer within the same request, or data that
other systems update on their own. Start at L3/L4 storage instead (section 8).

## 2. Data files layout

```
data/
├─ README.md               what may go in, what may not, size budget, who writes
├─ <collection>.json       current state of one collection (an object with an array)
├─ history/
│  ├─ 2026-11.jsonl        append-only events or records, one JSON object per line
│  └─ …
└─ (no binaries, exports or raw datasets: store their path and checksum instead)
```

- One file per collection, not one file for everything. Split append-heavy history by
  period or keep one record per line (JSONL), so appends touch only the end of a file and
  parallel writers rarely conflict.
- Keep current state and history apart. History is immutable; current state may change
  within the rules of its field allowlist (section 5).
- Format is fixed: `JSON.stringify(value, null, 2) + "\n"` for JSON, one compact object
  per line for JSONL, UTF-8 without BOM. The validator rejects files that are not in this
  exact form, so a parse-and-write-back round trip never produces a diff.
- `data/README.md` states the size budget, what must never be committed (secrets,
  personal data that should not be in the repository, binaries) and the update path.

## 3. The contract is the single source

Put the schemas in one module with no framework or Node imports (for example
`core/contract/schema.ts`). Everything else derives from it: build-time validation, API
input parsing, browser-storage read-back, test builders, and generated JSON Schema if
editors need one (use zod's own conversion; check current zod docs).

- **Strict objects.** Unknown keys are errors, not silently dropped.
- **Limits on every text field and array.** Pick them per project and assert them in
  tests.
- **Non-empty text with a refinement, never a transform.** `s.trim().length > 0` keeps the
  stored text intact; a `.trim()` transform breaks the byte-identical round trip.
- **One "unset" value: `null`.** Do not allow both `""` and `null`.
- **Dataset-level rules in one refinement** on the root schema: ids unique across all
  collections, every reference exists, timestamps monotonic where order matters, business
  invariants ("no confirmed action while a blocking question is open").
- **Audit fields on history records:** `createdAt`, `actor` (which writer), and for
  external input an idempotency key. Git history alone loses the real writer after squash
  merges or bot commits.
- **Provenance, when AI writes data:** a level per record (for example `confirmed`,
  `user_reported`, `ai_inferred`), a source reference for high levels, and the rule that
  lower levels never overwrite higher ones.
- **Version the contract.** A `contract_version` value in the data and a change log in the
  contract notes. A field change updates, in one PR: schema, contract notes, data or
  fixtures, tests.

See `assets/contract-schema.ts.tmpl` for a small starting point.

## 4. Build-time validation

- `npm run validate` runs `scripts/validate-data.ts` (template in
  `assets/validate-data.ts.tmpl`): it loads every file under the data directory, maps it
  to its schema, parses it, runs the dataset rules, checks the round-trip format, scans
  for key-shaped strings and enforces the size budget. It prints one line per problem with
  the file path and exits non-zero.
- `build` is `npm run validate && <framework build>`. If validation fails the hosting
  platform does not publish, and the last good deploy keeps serving.
- `check` is the one command agents and CI run, for example
  `npm run validate && npm run typecheck && npm run lint && npm test && npm run build`.
- At runtime, read data through one store interface (`read(): { data, version }`) and one
  cached accessor per render. Parse once, deep-freeze the result, keep the store module
  server-only. Swapping the storage later then changes one module.

## 5. Append-only history checks

Template: `assets/check-append-only.ts.tmpl`. It compares the data at a base commit with
the working tree.

- **Base commit, in this order:** `DATA_BASE_REF` if set (it must exist, otherwise fail),
  the hosting platform's previous-deploy SHA if it provides one, `HEAD` when data files
  have uncommitted changes, else `HEAD~1`. Print which one was used. Never skip silently;
  never wrap the comparison in `catch { return }`.
- **Canonicalise** both versions (sort keys recursively) before comparing, so key order
  never matters.
- **Per-collection rules:** an id key and a field allowlist: `NOTHING` (fully immutable),
  `only([...])` (only these fields may change), `except([...])` (all but these may change).
- **Report, don't throw:** removed records, changed immutable fields, records without an
  id, duplicate ids, a collection that is no longer an array, a deleted data file.
- Run it in `npm run check`, so it runs locally, in CI and on the hosting platform's build.
  CI needs full history (`fetch-depth: 0`) and passes the PR base as `DATA_BASE_REF`.
- Corrections are new records that supersede old ones (a correction event, or a status
  field in the allowlist), never edits to history.

## 6. Writers

**Commit writers** (agents, scripts, assistants with repository access):

- Follow the data section of `AGENTS.md`: edit only data files, `data:` prefix, run
  `npm run validate`, push.
- A new writer's first writes go through a PR a person reviews; direct pushes come after,
  recorded in the Decisions log.
- On a rejected push: fetch, replay only the new records on the latest version, validate,
  push. Never force-push.

**A server route that writes** (a form, a webhook, a phone shortcut) commits through the
GitHub API:

1. Authenticate the caller first (session, or a signed webhook: verify the signature over
   the raw body, constant-time compare, reject old timestamps), check same origin for
   browser requests, and rate-limit.
2. Parse the input with the same contract schema before touching storage. Treat model
   output the same way: always parse it server-side, whatever the provider's structured
   output promises.
3. Require an idempotency key for external writers, so retries do not duplicate records.
4. **Single file:** read the file and its blob SHA, apply the change, write it back with
   that SHA. On a conflict response, re-read and re-apply once or a few times, then report
   the failure. Serialise writes to the same file; never send parallel updates.
5. **Several files atomically:** use the Git data API: create blobs, a tree on top of the
   current commit's tree, a commit whose parent is the current head, then move the branch
   ref without force. A moved head means someone else wrote first: re-read and retry.
6. The token: fine-grained, contents read/write on this one repository only, configured
   for Production only, read in one server-only module, listed by name in
   `.env.example`.
7. The write triggers a deploy, so the change appears after the build. When writes must
   show sooner, read the data file at runtime through the store and revalidate the
   affected pages after the write; check current framework docs for the mechanism.

Check current GitHub docs for the contents API's size limits and the rate limits that
apply to your token type before relying on this path.

## 7. Conflict handling

- Prevent: split files (section 2), one PR per job, data PRs separate from code PRs.
- Detect: a code PR must not change data files (`git diff --stat origin/main... -- data/`
  is empty); a data PR changes only data files.
- Resolve a merge conflict in a data file by taking the newer side and replaying the other
  side's appended records, then run `npm run validate` and the append-only check. Never
  resolve by picking one whole file.
- After a parallel session merges, rebase and rerun `npm run check` before pushing.

## 8. Size limits and when to step up

Set a per-file size budget in a test. Choose the number per project after checking the
current docs of the services involved (the contents API, git hosting, the hosting
platform's build limits). No numbers are hard-coded here because they change.

Step up from JSON-in-git when any of these appears:

- Conflict responses or rejected pushes become routine.
- Writes per day approach the hosting plan's deploy or build quota, or the API rate limit.
- A data file nears the size budget, or a directory holds so many files that listings
  get slow or truncated.
- You need queries, indexes, joins, full-text search or vector search.
- Several users write, or data must be private per user.
- A writer must read its own write within the same request.

Where to go:

| Need | Next level |
|---|---|
| Single user, more writes, SQL queries, still small | SQLite at the edge or managed (for example Cloudflare D1, or a hosted libSQL/SQLite service); pick the one that fits the hosting platform |
| Multi-user, auth, row-level security | Postgres with RLS (for example Supabase); load the matching module |

Migration path (keeps the UI untouched): keep the zod contract as the source; write the
database schema to match it; write an idempotent import script that parses each JSON file
with the contract and inserts with "do nothing on conflict"; replace only the store module
behind `read()`; keep the JSON export as a backup and an export format. Check current docs
for the chosen database's free-tier behaviour (pausing, backups) before moving.

## 9. Tests

- Contract tests: every valid fixture parses; every invalid fixture (extra field, blank
  text, over-limit, broken reference, duplicate id) fails.
- Content tests use a frozen snapshot fixture and typed builders for edge cases, not the
  live data files.
- Rule tests run on the live data: schema, dataset invariants, round-trip format, size
  budget, append-only.
- Append-only unit tests call the pure diff function with small before/after pairs:
  reordered keys (no finding), edited immutable field, removed record, `null` element,
  duplicate id, non-array.
