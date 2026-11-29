# Pitfalls: JSON-in-git storage

Pitfalls for JSON-in-git storage (`references/json-in-git/`). Entries follow the web-coding pitfall format
(see the repository's `CONTRIBUTING.md`); IDs are `WCM-JIG-NNN` and are never reused.
The core merges these with its own base when the project's stack includes `json-in-git`.

### WCM-JIG-001 · Invalid data reaches production
- applies: data-app · phase: P3 · stack: json-in-git · severity: P0
- symptom: a malformed data commit deploys and pages crash or show wrong values
- cause: the build bundles data files without parsing them against the contract
- rule: Make the build script run the data validator first (`validate && <framework build>`), so a failed validation stops the deploy and the last good version keeps serving.
- check: grep: build-validates-first; `package.json` `build` starts with `npm run validate &&`; a fixture with an extra field makes `npm run build` exit non-zero
- source: Atlas db5670f · research 03-atlas-lessons #63

### WCM-JIG-002 · Append-only check compares ids only
- applies: data-app · phase: P3 · stack: json-in-git · severity: P0
- symptom: a history record's text was rewritten in place and the check still passed
- cause: the check only looked for removed ids, not for changed fields
- rule: Give every collection a field allowlist (nothing, only these, everything except these) and fail on any change outside it; history records are fully immutable.
- check: unit test that edits an immutable field of an existing record and expects the check to fail
- source: Atlas audit CF-01

### WCM-JIG-003 · Append-only check depends on key order or crashes on odd input
- applies: data-app · phase: P3 · stack: json-in-git · severity: P1
- symptom: reordering keys reports false changes; a `null` element or a non-array collection throws instead of reporting
- cause: raw string comparison and unguarded property access
- rule: Canonicalise JSON (sort keys recursively) before comparing, and report missing ids, duplicate ids and non-array collections as findings instead of throwing.
- check: tests with reordered keys (passes), a `null` element and a duplicate id (both reported, no exception)
- source: Atlas audit CF-10

### WCM-JIG-004 · Append-only check silently skipped
- applies: data-app · phase: P3 · stack: json-in-git · severity: P0
- symptom: the check passed locally and on the hosting platform without comparing anything
- cause: an invalid base commit was swallowed by `catch { return; }`
- rule: When a base commit is given explicitly and does not exist, fail; otherwise fall back in a fixed order (explicit base, platform previous SHA, `HEAD` when data files are uncommitted, `HEAD~1`) and print which base was used.
- check: run the check with `DATA_BASE_REF=0000000` and expect exit 1; grep the check for bare `catch {` returns
- source: Atlas audit TD-01

### WCM-JIG-005 · Whitespace transform breaks byte-identical write-back
- applies: data-app · phase: P0, P3 · stack: json-in-git · severity: P1
- symptom: parsing and writing a data file back changes it; diffs show edits nobody made
- cause: the schema used a `.trim()` transform, so parsed values differ from the stored text
- rule: Validate non-empty text with a refinement (`s.trim().length > 0`), never with a transform that rewrites the value; use `null` as the only "not set" value.
- check: a test parses every data file and asserts that `JSON.stringify(parsed, null, 2) + "\n"` equals the file text
- source: Atlas audit CF-06

### WCM-JIG-006 · Unknown fields are silently dropped
- applies: data-app · phase: P0, P3 · stack: json-in-git · severity: P1
- symptom: a misspelled field in a data commit disappears without an error
- cause: object schemas are not strict, so unknown keys are stripped
- rule: Make every object schema strict and treat unknown keys as validation errors, both for data files and for API input that becomes data.
- check: fixture with an extra field fails `npm run validate`
- source: Atlas audit CF-07 · WCS-05 2.1

### WCM-JIG-007 · Duplicate ids across collections
- applies: data-app · phase: P0, P3 · stack: json-in-git · severity: P1
- symptom: a reference resolves to the wrong record, or a page shows two items with one key
- cause: uniqueness was checked per collection, and some collections were left out
- rule: Put every collection that has ids in one namespace and check uniqueness and reference existence in a dataset-level refinement; reference arrays must not repeat ids.
- check: fixture with the same id in two collections fails validation
- source: Atlas audit CF-03

### WCM-JIG-008 · Invariants written only in docs
- applies: data-app · phase: P0, P3 · stack: json-in-git · severity: P1
- symptom: data breaks a rule the docs state, and nothing fails
- cause: the rule lives in prose, not in the schema, a derive function or a test
- rule: Every invariant in the contract notes gets a schema refinement or a test in the same PR; the notes link to it.
- check: for each invariant listed in `SPEC.md` or the contract notes, name the refinement or test that enforces it
- source: Atlas audit CF-04 · Atlas patch B

### WCM-JIG-009 · Tests depend on live data
- applies: data-app · phase: P1, P3 · stack: json-in-git · severity: P2
- symptom: every data commit breaks content tests
- cause: tests assert on the current data files, which writers change daily
- rule: Assert content against a frozen fixture snapshot, cover edge cases with typed builders, and run only always-true rules (schema, invariants, append-only) against live data.
- check: tests import fixtures from the test folder, not from the data directory, except the rule tests
- source: Atlas db5670f · Atlas audit TD-06, TD-07

### WCM-JIG-010 · Data and code mixed in one commit
- applies: data-app · phase: any · stack: json-in-git · severity: P1
- symptom: a code fix also rewrote data, and reverting the fix lost real records
- cause: agents edited data files while changing code
- rule: Code commits must leave data files untouched; data commits change only data files, use the `data:` prefix, and need the user's yes when they are part of a fix batch.
- check: on a code PR, `git diff --stat origin/main... -- <data dir>` is empty; CI can enforce it by PR label or title prefix
- source: Atlas audit ledger rules · research 03-atlas-lessons #70

### WCM-JIG-011 · Rejected push overwrites another writer
- applies: data-app · phase: P2, P3 · stack: json-in-git · severity: P0
- symptom: records written by another agent or script vanish after a push
- cause: the writer force-pushed, or re-applied its old copy of the whole file
- rule: On a rejected push, fetch, replay only your appended records on the latest version, validate, and push again; never force-push data.
- check: writer protocol in `AGENTS.md` states the replay rule; `main` protection forbids force pushes
- source: Atlas muse-protocol 0.6 · research 03-atlas-lessons #73

### WCM-JIG-012 · Parallel writes through the contents API conflict
- applies: data-app · phase: P2 · stack: json-in-git · severity: P1
- symptom: write requests fail with conflict errors, or one write silently replaces another
- cause: two requests updated the same file from the same base blob, or wrote without the current blob SHA
- rule: Send the current blob SHA with every update, serialise writes to one file, retry by re-reading and re-applying the change, and use the Git data API (blobs, tree, commit, non-force ref update) when several files must change atomically.
- check: test that a stale SHA triggers one re-read and retry and that a second failure is reported, not swallowed
- source: WCS-05 1.1 · https://docs.github.com/rest/repos/contents

### WCM-JIG-013 · Write token reachable from previews or the browser
- applies: data-app · phase: P2, P4 · stack: json-in-git, vercel · severity: P0
- symptom: a preview deployment, or client code, can write to the data repository
- cause: the write token was set for all environments or read outside server-only code
- rule: Scope the token to contents on the one repository, set it for Production only (mark it sensitive where the platform allows), read it in one server-only module, and document it in `.env.example` by name only.
- check: grep client code for the variable name (none); hosting dashboard shows it under Production only
- source: Atlas architecture notes · research 03-atlas-lessons #67

### WCM-JIG-014 · Site does not show new data
- applies: data-app · phase: P2, P4 · stack: json-in-git · severity: P2
- symptom: a data commit landed but the site still shows the old values
- cause: data is bundled at build time, so it changes only after a redeploy
- rule: Document that data changes need a deploy; if writes must appear sooner, read data at runtime and revalidate after each write instead of rebuilding.
- check: `AGENTS.md` or the data README states the update path; a test or manual step confirms a new record appears on the preview
- source: Atlas architecture notes · research 03-atlas-lessons #64 · WCS-05 1.1

### WCM-JIG-015 · Shared snapshot mutated between requests
- applies: data-app · phase: P2 · stack: json-in-git · severity: P1
- symptom: one request's change to the data object shows up in another request
- cause: the module-level parsed data is shared and mutable
- rule: Deep-freeze the parsed snapshot, read it through one accessor once per render, and keep the store module server-only.
- check: test that assigning to a field of the snapshot throws in strict mode
- source: Atlas audit BE-16

### WCM-JIG-016 · One big array file causes merge conflicts
- applies: data-app · phase: P0, P3 · stack: json-in-git · severity: P2
- symptom: parallel sessions and writers conflict on every data change
- cause: all records live in one JSON array, so each append touches the same lines
- rule: Split data by collection and, for append-heavy history, by period or one record per line (JSONL); keep current state separate from history.
- check: the data layout in the pattern guide is followed; history files only grow at the end
- source: research 02 C7 · WCS-05 2.2

### WCM-JIG-017 · Secrets end up in data files
- applies: data-app · phase: any · stack: json-in-git · severity: P0
- symptom: an API key or access code appears in a committed data file
- cause: a writer pasted tool output or config into a record
- rule: Scan data files in the validator for key-shaped strings with a boundary-anchored pattern (and for the site's access code if one is set), and fail on a match.
- check: the validator rejects a fixture containing a fake key such as `sk-proj-` followed by random characters
- source: Atlas audit TD-03 · Atlas patch C

### WCM-JIG-018 · Data files grow past what git and the APIs handle well
- applies: data-app · phase: P3, P4 · stack: json-in-git · severity: P2
- symptom: clones, builds and API writes slow down; large files are rejected by an API
- cause: no size budget, and raw exports or binaries were committed next to the data
- rule: Set a per-file size budget in a test (the project chooses the number after checking current platform docs), keep binaries and raw datasets out of git, and step up to a database when the budget is near.
- check: size test in `npm run check`; the data README says what may and may not go in
- source: Atlas audit TD-11, TD-14 · WCS-05 1.1

### WCM-JIG-019 · Git history is the only audit trail
- applies: data-app/personal-system · phase: P0, P3 · stack: json-in-git · severity: P2
- symptom: after squash merges or bot commits nobody can tell which writer added a record
- cause: the actor and time were not stored in the record itself
- rule: Store `createdAt`, the writer (`actor`) and, for external input, an idempotency key in every history record, enforced by the schema.
- check: schema requires those fields on history records; a fixture without `actor` fails
- source: WCS-05 2.2

### WCM-JIG-020 · AI writes overwrite confirmed facts
- applies: data-app/personal-system · phase: P0, P2, P3 · stack: json-in-git · severity: P1
- symptom: a fact the user confirmed was replaced by an AI guess
- cause: records carry no provenance level, so all writers have equal standing
- rule: Give records a provenance level; AI-inferred or imported data may not overwrite or delete records marked as confirmed, and goes to a review queue instead; high trust levels must cite a source.
- check: append-only or write-path test: an AI-sourced change to a confirmed record is rejected
- source: Atlas audit CF-02 · WCS-05 2.3

### WCM-JIG-021 · New writer writes straight to main
- applies: data-app/personal-system · phase: P2, P4 · stack: json-in-git · severity: P1
- symptom: the first commits from a new assistant or script break the data format
- cause: the writer was given direct push rights before its output was reviewed
- rule: A new writer's first writes go through a PR that a person checks against the written protocol; direct pushes are enabled only afterwards, and the test prompt is kept.
- check: `.web-coding/state.md` Decisions log records when each writer was cleared for direct pushes
- source: research 03-atlas-lessons #76
