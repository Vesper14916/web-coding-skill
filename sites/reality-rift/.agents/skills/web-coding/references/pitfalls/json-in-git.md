# Pitfalls: JSON-in-git storage

Pitfalls for JSON-in-git storage (`references/json-in-git/`). Entries follow the web-coding pitfall format
(see `README.md`); IDs are `WCM-JIG-NNN` and are never reused.
The core merges these with its own base when the project's stack includes `json-in-git`.

### WCM-JIG-012 · Parallel writes through the contents API conflict
- applies: data-app · phase: P2 · stack: json-in-git · severity: P1
- symptom: write requests fail with conflict errors, or one write silently replaces another
- cause: two requests updated the same file from the same base blob, or wrote without the current blob SHA
- rule: Send the current blob SHA with every update, serialise writes to one file, retry by re-reading and re-applying the change, and use the Git data API (blobs, tree, commit, non-force ref update) when several files must change atomically.
- check: test: unit test asserting a stale blob SHA triggers one re-read and retry, and a second failure is reported rather than swallowed
- source: WCS-05 1.1 · https://docs.github.com/rest/repos/contents

### WCM-JIG-016 · One big array file causes merge conflicts
- applies: data-app · phase: P0, P3 · stack: json-in-git · severity: P2
- symptom: parallel sessions and writers conflict on every data change
- cause: all records live in one JSON array, so each append touches the same lines
- rule: Split data by collection and, for append-heavy history, by period or one record per line (JSONL); keep current state separate from history.
- check: review: data layout splits collections and append-heavy history by period/JSONL; history files only grow at the end
- source: research 02 C7 · WCS-05 2.2

### WCM-JIG-018 · Data files grow past what git and the APIs handle well
- applies: data-app · phase: P3, P4 · stack: json-in-git · severity: P2
- symptom: clones, builds and API writes slow down; large files are rejected by an API
- cause: no size budget, and raw exports or binaries were committed next to the data
- rule: Set a per-file size budget in a test (the project chooses the number after checking current platform docs), keep binaries and raw datasets out of git, and step up to a database when the budget is near.
- check: test: per-file size-cap test runs in `npm run check`; `data/README.md` states what may and may not be committed
- source: Atlas audit TD-11, TD-14 · WCS-05 1.1

### WCM-JIG-019 · Git history is the only audit trail
- applies: data-app/personal-system · phase: P0, P3 · stack: json-in-git · severity: P2
- symptom: after squash merges or bot commits nobody can tell which writer added a record
- cause: the actor and time were not stored in the record itself
- rule: Store `createdAt`, the writer (`actor`) and, for external input, an idempotency key in every history record, enforced by the schema.
- check: test: schema test requiring `createdAt`, `actor`, and idempotency key on history records; fixture without `actor` fails
- source: WCS-05 2.2

### WCM-JIG-020 · AI writes overwrite confirmed facts
- applies: data-app/personal-system · phase: P0, P2, P3 · stack: json-in-git · severity: P1
- symptom: a fact the user confirmed was replaced by an AI guess
- cause: records carry no provenance level, so all writers have equal standing
- rule: Give records a provenance level; AI-inferred or imported data may not overwrite or delete records marked as confirmed, and goes to a review queue instead; high trust levels must cite a source.
- check: test: append-only or write-path unit test rejecting an AI-sourced overwrite or deletion of a confirmed record
- source: Atlas audit CF-02 · WCS-05 2.3
