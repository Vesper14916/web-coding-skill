# Data contract and database pitfalls

Schemas, validation, data integrity, append-only records, migrations, row-level security and
storage. Entry format: see `CONTRIBUTING.md`.

### WC-DATA-001 · Types and validation defined twice
- applies: utility, data-app, ai-app · phase: P0 · stack: any · severity: P2
- symptom: TypeScript types say one thing, runtime validation another; a field renamed in one place breaks silently
- cause: hand-written interfaces next to a schema, or a second hand-written schema for data a CMS or database already defines
- rule: Make one schema the source of truth and derive types from it; use the same schema for build-time validation, API input, storage read-back and test builders; when a database or CMS owns the shape, generate the schema or types from it.
- check: `rg -n "^export (interface|type) " src/core` reviewed for types that duplicate a schema; CI typechecks code against the inferred types
- source: Atlas 8f4150b · Atlas ada8e72

### WC-DATA-002 · Unknown fields silently dropped
- applies: utility, data-app, ai-app · phase: P0, P2 · stack: any · severity: P1
- symptom: a misspelled field disappears instead of failing; extra input fields reach the handler or are ignored without notice
- cause: object schemas default to stripping unknown keys; `.passthrough()` used at boundaries
- rule: Make every object schema strict, in stored data and at every external input boundary, and return 400 on unknown fields.
- check: negative test per schema with one extra field; a single-line `rg` for objects without `.strict()` is only a hint, since schemas span lines
- source: Atlas audit CF-07 · user guide b2 · user guide rule 5 · user guide erratum 5

### WC-DATA-003 · String checks applied in the wrong order
- applies: any · phase: P2 · stack: any · severity: P1
- symptom: `"   "` passes a "required" check; a huge string reaches a regex before its length is checked
- cause: length cap applied after trimming or after the regex
- rule: For transient input, order string checks as maximum length → trim → minimum length → pattern (for example `.max(1000).trim().min(1).max(120)`), and give every text field an upper bound.
- check: schema tests with `"   "` (rejected) and a 1 MB string (rejected by the first `.max`)
- source: Atlas audit CF-07 · user guide b3

### WC-DATA-004 · Trim transforms rewrite stored text
- applies: content, data-app · phase: P0, P3 · stack: json-in-git · severity: P1
- symptom: parsing and writing a data file back changes it; diffs show whitespace edits nobody made
- cause: a `.trim()` transform in a schema used for persisted data
- rule: For stored data that must round-trip byte for byte, enforce "not blank" with a refinement (`s.trim().length > 0`) and never transform the value; keep trimming transforms for transient input only.
- check: test that `serialize(parse(file)) === file` for every data file
- source: Atlas audit CF-06

### WC-DATA-005 · Two encodings for "no value"
- applies: any · phase: P0 · stack: any · severity: P2
- symptom: code checks `answer === null` and misses `answer === ""`
- cause: the schema allows both empty string and null for "not filled in"
- rule: Choose one representation for "no value" (usually `null`) and reject the other in the schema.
- check: schema test that `""` is rejected where `null` means empty
- source: Atlas audit CF-06

### WC-DATA-006 · Unbounded strings and arrays
- applies: any · phase: P0, P2 · stack: any · severity: P1
- symptom: one record or request grows without limit and breaks storage, prompts or rendering
- cause: fields and lists without maximums
- rule: Give every string, array and data file an explicit upper bound chosen for the project, and assert each bound in a test.
- check: schema tests at limit (accepted) and limit + 1 (rejected); a test asserting the data file stays under its size cap
- source: Atlas audit CF-07 · Atlas db5670f

### WC-DATA-007 · Input and output types confused
- applies: utility, data-app, ai-app · phase: P1, P2 · stack: any · severity: P2
- symptom: form defaults, API validation and persisted data disagree after a schema gains a transform or default
- cause: one schema with `.transform()`/`.default()` reused for form state, request validation and deserialisation, typed with a single inferred type
- rule: Distinguish the schema's input type from its output type, and keep schemas with transforms or defaults out of round-trip persistence (check current docs for codec support in your schema library).
- check: typecheck uses explicit input/output types for forms; round-trip test for persisted data
- source: user guide b5

### WC-DATA-008 · Coerced boolean turns "false" into true
- applies: any · phase: P2 · stack: any · severity: P1
- symptom: `?archived=false` returns archived items
- cause: generic boolean coercion treats any non-empty string as true
- rule: Parse boolean query parameters with an explicit enum (`"true" | "false"`) or the schema library's string-boolean helper.
- check: unit test that `"false"`, `"0"` and `""` parse as false or are rejected as intended
- source: user guide b6

### WC-DATA-009 · Truncation splits characters
- applies: any · phase: P2 · stack: any · severity: P2
- symptom: truncated text ends in a broken character
- cause: `slice` on UTF-16 code units splits surrogate pairs
- rule: Truncate by code point (`Array.from(text)`) or grapheme, never by UTF-16 index.
- check: unit test truncating a string with an emoji at the boundary
- source: Atlas audit CF-08 · Atlas 68aac19

### WC-DATA-010 · Invalid dates poison sorting
- applies: any · phase: P0, P2 · stack: any · severity: P2
- symptom: lists sort unpredictably; one bad timestamp moves items around
- cause: `Date.parse` returns `NaN` and comparisons with `NaN` are always false
- rule: Validate timestamps in the schema, guard every time-based sort against `NaN`, and encode required time ordering (for example monotonic history) in the schema.
- check: schema test with `"2026-13-45"`; sort test with one invalid value
- source: Atlas audit CF-12

### WC-DATA-011 · Business invariants live only in documentation
- applies: data-app, ai-app · phase: P0, P2 · stack: any · severity: P1
- symptom: data that breaks a documented rule (for example "no confirmed action while a blocking question is open") passes validation
- cause: invariants were written in prose but never encoded
- rule: Encode every documented invariant in a schema refinement, a derive function or a test, and link the doc to it.
- check: for each invariant listed in the data docs there is a test whose name cites it (`rg` the invariant ID in tests)
- source: Atlas audit CF-04 · Atlas patch B

### WC-DATA-012 · Overloaded helper misbehaves when passed to `.map`
- applies: any · phase: P2 · stack: any · severity: P2
- symptom: a derive function returns wrong results only when used as `items.map(derive)`
- cause: `.map` passes the index as a second argument, which an overload reads as an option
- rule: Do not pass multi-signature functions directly to array callbacks; wrap them or guard the second argument's type (for example `Array.isArray`).
- check: unit test calling `items.map(fn)` and `items.map(x => fn(x))`; results equal
- source: Atlas patch B

### WC-DATA-013 · IDs not unique across collections and references unchecked
- applies: content, data-app, ai-app · phase: P0, P3 · stack: any · severity: P1
- symptom: two records share an ID; references point to records that do not exist; reference lists contain duplicates
- cause: uniqueness checked per collection only, or for some collections only
- rule: Put all ID-bearing collections in one namespace checked at dataset level (for example in `superRefine`), verify every reference exists, and reject duplicate entries in reference arrays.
- check: dataset test with a duplicate ID across two collections and a dangling reference; both fail
- source: Atlas audit CF-03

### WC-DATA-014 · Append-only check compares IDs only
- applies: data-app/personal-system, content · phase: P3 · stack: json-in-git · severity: P0
- symptom: a writer rewrites the body of an old record and the history check passes
- cause: the guard only verified that no IDs disappeared
- rule: Compare old and new versions field by field with a per-collection allowlist of fields that may change (for example status only), and treat history records as fully immutable.
- check: test that edits a non-allowlisted field of an existing record and expects the check to fail
- source: Atlas audit CF-01

### WC-DATA-015 · Append-only check fragile on key order and bad input
- applies: data-app/personal-system, content · phase: P3 · stack: json-in-git · severity: P1
- symptom: reordering keys fails the check; a `null` array element crashes it
- cause: raw comparison without canonicalisation; assumptions about shape
- rule: Canonicalise both versions (sorted keys) before comparing, and report missing IDs, duplicate IDs and non-array collections as findings instead of throwing.
- check: tests with reordered keys (passes), a `null` element and a non-array collection (reported, no throw)
- source: Atlas audit CF-10

### WC-DATA-016 · Deterministic comparison done with `JSON.stringify`
- applies: data-app, ai-app, public-seo · phase: P2, P3 · stack: any · severity: P1
- symptom: signatures, digests or idempotency checks fail randomly for equal data
- cause: `JSON.stringify` output depends on key order and number formatting
- rule: Use a canonical serialisation (for example RFC 8785 JCS) for hashing, signing and equality checks.
- check: unit test that two objects with the same content and different key order produce the same digest
- source: user guide d5

### WC-DATA-017 · Concurrent writes to an append-only store lose data
- applies: data-app, content · phase: P2, P3 · stack: json-in-git · severity: P1
- symptom: two writers append at the same time and one entry disappears
- cause: read-modify-write without a version check
- rule: Write with an expected version (SHA, ETag or version number) and return 409 on mismatch, so the writer re-reads and replays its append.
- check: concurrency test sending two writes against the same base version; both entries survive or one gets 409
- source: user guide d3 · Atlas lesson 73

### WC-DATA-018 · Parsed data does not write back identically
- applies: content, data-app · phase: P3 · stack: json-in-git · severity: P1
- symptom: after a schema library upgrade, saving a record reformats or alters the whole file
- cause: transforms, defaults or serialiser differences between versions
- rule: Keep a test that parses and re-serialises every data file and requires byte-identical output, and run it after every schema-library upgrade.
- check: the round-trip test in CI
- source: Atlas append-only test (db5670f) · Atlas lesson 43

### WC-DATA-019 · High-trust labels can be claimed without evidence
- applies: data-app/personal-system, ai-app · phase: P0, P2 · stack: any · severity: P1
- symptom: a record shows "verified" while its source list is empty; AI-generated content looks like fact
- cause: provenance level was a free field, not tied to sources
- rule: Make provenance a first-class field: high-trust levels must reference sources of equal trust with a locator, AI output defaults to the lowest level, and the UI always shows the level.
- check: schema test: "verified" with an empty source list fails; AI-written record without a level gets the lowest level
- source: Atlas audit CF-02 · Atlas ecf372d

### WC-DATA-020 · State changes leave records contradicting each other
- applies: data-app · phase: P3 · stack: any · severity: P2
- symptom: after switching the current unit of work, three places still describe the old one; a new note is attached to an outdated source
- cause: no list of fields that must change together; a source attached just to have one
- rule: For each state transition, write a checklist of every field to update in the same commit, and leave the source list empty (`[]`) when new information has no source.
- check: test asserting the cross-record invariant for the current state (for example exactly one active unit, all summaries reference it)
- source: Atlas audit DF-01 · Atlas audit DF-06

### WC-DATA-021 · Layout decisions frozen into the data contract
- applies: data-app, content · phase: P0 · stack: any · severity: P2
- symptom: a contract with fixed UI slots is replaced within hours when the design changes
- cause: the schema modelled the current layout (three fixed lanes) instead of the data
- rule: Model data as bounded lists with tags, not fixed UI slots, so redesigns do not change the contract.
- check: review of each new contract field: would it survive a different layout?
- source: Atlas 1b8ad23 (contract 0.5.0 to 0.6.0)

### WC-DATA-022 · Contract changes without a version bump
- applies: utility, data-app, ai-app · phase: P1, P2, P3 · stack: any · severity: P2
- symptom: consumers break with no record of what changed or why
- cause: schema edited in place
- rule: Bump the contract version on every schema change and add a changelog line with the reason.
- check: CI step: if the schema file changed in the PR, the contract version and changelog changed too
- source: Atlas 1b8ad23

### WC-DATA-023 · Writes copy whole request objects
- applies: data-app, ai-app · phase: P2, P3 · stack: any · severity: P0
- symptom: a user sets `role`, `tenantId` or `__proto__` by adding it to the request
- cause: spreading input into the update, or denylist destructuring (`const { isAdmin, ...rest }`)
- rule: Pick allowed fields explicitly when writing (`{ displayName: input.displayName }`), never spread or denylist.
- check: route test posting `role`, `tenantId` and `__proto__`; none persisted and no prototype pollution
- source: user guide d1 · user guide rule 6

### WC-DATA-024 · Whole rows returned to clients
- applies: data-app, ai-app, auth · phase: P2 · stack: any · severity: P0
- symptom: password hashes, internal flags or other users' fields appear in API responses or client component props
- cause: returning the database row (`Response.json(user)`) or passing it to a client component
- rule: Map every response and every server-to-client prop through a DTO or explicit field selection.
- check: integration test asserting responses contain no `passwordHash`, `secret` or internal fields; review props passed to client components
- source: user guide d2 · user guide rule 6 · WCS-01 §3.1

### WC-DATA-025 · Tables exposed without row-level security
- applies: data-app, ai-app, multi-user · phase: P3, P4 · stack: supabase · severity: P0
- symptom: anyone with the public anon key can read or change every row
- cause: tables created by SQL or an agent without enabling RLS, a policy written but RLS left off, or a `USING (true)` policy on private data
- rule: Enable RLS in the same migration that creates each exposed table, write least-privilege policies, never use `USING (true)` or `WITH CHECK (true)` on non-public data, and manage grants explicitly (check current provider defaults).
- check: CI probe with the anon key: `curl "$SUPABASE_URL/rest/v1/<table>" -H "apikey: $ANON_KEY"` returns `[]` or 401 for every private table; the provider's database advisor reports no errors
- source: research 02 C7#14 · WCS-01 §3.4 · WCS-03 §A.6

### WC-DATA-026 · Policies never tested as another user
- applies: data-app, ai-app, multi-user · phase: P3 · stack: supabase, sqlite, d1 · severity: P1
- symptom: policies look right in review but let user B read user A's rows
- cause: tests run only as the owner or as a superuser
- rule: Test every access policy as anonymous, as the owner and as a second user, in CI.
- check: database test suite with three roles and an assertion per table and operation
- source: WCS-01 §3.7 · WCS-03 §D.3

### WC-DATA-027 · Policies trust user-editable claims
- applies: data-app, ai-app · phase: P3 · stack: supabase · severity: P0
- symptom: a user grants themselves a role by editing their profile metadata
- cause: a policy reads user-editable metadata from the JWT
- rule: Base policies on the verified user ID and on server-controlled tables or claims, never on user-editable metadata.
- check: grep: supabase-user-metadata; no `user_metadata` in `supabase/migrations`
- source: WCS-01 §3.4

### WC-DATA-028 · Views and functions bypass row-level security
- applies: data-app, ai-app, multi-user · phase: P3 · stack: supabase · severity: P0
- symptom: a view returns rows the caller's policies should hide; a function can be hijacked via `search_path`
- cause: views run with the owner's rights by default; `SECURITY DEFINER` functions without a fixed `search_path` and with public execute rights
- rule: Create exposed views with `security_invoker = on`, set `search_path = ''` on functions, and revoke execute on `SECURITY DEFINER` functions from `anon` and `PUBLIC`.
- check: provider database advisor reports no security errors; SQL test querying the view as a second user
- source: WCS-01 §3.4

### WC-DATA-029 · Row-level policies make every query slow
- applies: data-app, ai-app, auth, multi-user · phase: P3 · stack: supabase · severity: P2
- symptom: simple list queries slow down as the table grows
- cause: `auth.uid()` evaluated per row; policy and foreign-key columns not indexed
- rule: Wrap auth functions in a sub-select (`(select auth.uid())`) inside policies, index every column used by policies and foreign keys, and state the target role (`TO authenticated`).
- check: `EXPLAIN ANALYZE` as the authenticated role with request claims set; no sequential scan on large tables
- source: WCS-01 §3.4 · WCS-02 topic 1

### WC-DATA-030 · Storage buckets and realtime channels leak data
- applies: data-app, ai-app, multi-user · phase: P3 · stack: supabase · severity: P1
- symptom: a public bucket can be listed in full; realtime events reveal rows the user cannot select
- cause: a broad SELECT policy on a public bucket; assuming realtime change events are always filtered by row policies
- rule: Do not grant listing on public buckets, isolate uploads per user with INSERT policies, and check current provider docs on how realtime events respect policies before streaming sensitive tables.
- check: anon request to list the bucket returns nothing; subscribe as a second user and assert no events from the first user's rows
- source: WCS-01 §3.4 · WCS-02 topic 9

### WC-DATA-031 · SQL built by string concatenation
- applies: any · phase: P2, P3 · stack: sqlite, d1, supabase · severity: P0
- symptom: input containing quotes changes the query
- cause: template literals or concatenation used to build SQL
- rule: Use parameterised queries (`prepare(...).bind(...)` or the driver's placeholders) for every value, and validate input with a schema first.
- check: grep: sql-interpolation; no `prepare|query|execute|raw(` or `$queryRawUnsafe(` called with a template literal containing `${`
- source: WCS-01 §3.4

### WC-DATA-032 · Row-by-row writes hit platform limits
- applies: data-app, ai-app · phase: P3 · stack: d1, sqlite · severity: P2
- symptom: bulk imports fail part way with query-count or timeout errors
- cause: one statement per row inside a loop
- rule: Batch writes within the platform's per-request statement, parameter and size limits (check current platform docs), and index columns used in frequent filters.
- check: import test with the largest expected batch on a preview database
- source: WCS-01 §3.4

### WC-DATA-033 · Read replicas return stale data after a write
- applies: data-app, ai-app · phase: P3 · stack: d1, supabase · severity: P2
- symptom: a user saves and the next page still shows the old value
- cause: reads routed to a replica without session consistency
- rule: When read replication is on, use the platform's session or read-your-writes mechanism for requests that follow a write (check current docs).
- check: e2e test that writes then immediately reads on the preview with replication enabled
- source: WCS-01 §3.4

### WC-DATA-034 · Metadata or cross-schema queries not scoped
- applies: data-app, ai-app · phase: P3 · stack: any · severity: P1
- symptom: after a permission change a metadata query returns duplicate rows and downstream code overflows
- cause: queries on catalog tables without a schema or database filter
- rule: Scope every metadata and cross-schema query with an explicit schema filter, add a `LIMIT`, and assert the expected row count.
- check: `rg -n "information_schema|pg_catalog|system\." src` each has a schema filter and a row-count assertion
- source: WCS-01 §3.4

### WC-DATA-035 · Schema changed by hand in the production dashboard
- applies: data-app, ai-app · phase: P3, P4 · stack: supabase · severity: P1
- symptom: the next migration push fails or asks for repair; environments drift
- cause: tables edited in the hosted dashboard, bypassing migration history
- rule: Change schemas only through migrations in the repository; if drift happened, pull it into a migration before the next push.
- check: list remote vs local migrations with the provider CLI (check current flags) in CI; output shows no drift
- source: WCS-02 topic 1

### WC-DATA-036 · Migrations lock tables in production
- applies: data-app, ai-app · phase: P3, P4 · stack: supabase · severity: P1
- symptom: writes stall during a deploy; a concurrent index migration fails inside a transaction
- cause: plain `CREATE INDEX` on a large table; destructive DDL without lock and statement timeouts; migration tools wrapping files in a transaction
- rule: Create indexes on existing tables concurrently in their own non-transactional migration, and set `lock_timeout` and `statement_timeout` for destructive DDL.
- check: `rg -n "CREATE INDEX(?! CONCURRENTLY)" -P supabase/migrations` reviewed for tables that already hold data
- source: WCS-02 topic 1

### WC-DATA-037 · Seed data applied to production
- applies: data-app, ai-app · phase: P3, P4 · stack: supabase, sqlite, d1 · severity: P0
- symptom: test users and fake records appear in production
- cause: the production migration command includes the seed step
- rule: Run seeds only against local and preview databases; keep the seed flag out of every production command.
- check: `rg -n "seed" .github/workflows package.json` reviewed; the production job has no seed step
- source: WCS-02 topic 1

### WC-DATA-038 · Generated database types out of date
- applies: data-app, ai-app · phase: P3 · stack: supabase · severity: P2
- symptom: code compiles against columns that no longer exist
- cause: types regenerated by hand, irregularly
- rule: Regenerate database types in CI from the migrated schema and fail on any difference.
- check: CI step: start local database, apply migrations, generate types, `git diff --exit-code`
- source: WCS-02 topic 1

### WC-DATA-039 · Backups never restored
- applies: data-app, ai-app · phase: P4 · stack: supabase, sqlite, d1 · severity: P1
- symptom: the first restore happens during an incident and fails or overwrites live data
- cause: backups assumed to work; restore steps unknown; files, functions and auth settings not covered by database backups
- rule: Write down what backups cover and what they do not, restore into a separate project at least once before launch, and keep a data export the user can run.
- check: dated restore rehearsal noted in the runbook; export command in the README run once on the preview
- source: WCS-02 topic 1
