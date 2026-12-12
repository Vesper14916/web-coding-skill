# Docs and process pitfalls

Specifications, documentation drift, decision records, audits and how much to build before the
user has tried it. Entry format: see `README.md`.

### WC-DOC-001 · Outdated specification misleads agents
- applies: any · phase: any · stack: any · severity: P1
- symptom: an agent follows an old spec in the root README (for example "do not build the full app yet")
- cause: superseded documents left in place, unmarked
- rule: Keep only the current overview in the root README (purpose, non-goals, structure, commands, doc map, decision log); move superseded docs to an archive with a banner (date, reason, link to the replacement), and tell agents not to build from the archive.
- check: review: `rg -n "^> Archived" docs/archive/*.md` covers every archived file; `AGENTS.md` contains the "do not build from archive" rule
- source: Atlas audit TD-13 (lesson 77) · Atlas lesson 3.10 archive rule

### WC-DOC-002 · Paths referenced by data or other systems moved
- applies: content, data-app · phase: any · stack: any · severity: P1
- symptom: records or external links point to documents that no longer exist
- cause: a referenced file was moved or deleted during cleanup
- rule: Never move or delete a file that data or external systems reference by path; put the current content at the old path and archive the old text.
- check: test: automated test asserting every document path referenced in data files exists in the repository
- source: Atlas lesson 78

### WC-DOC-004 · Data directory without rules on what may go in it
- applies: content, data-app · phase: P0 · stack: json-in-git · severity: P2
- symptom: raw files, large exports or private data end up committed in the data directory
- cause: docs implied raw data belongs in git; no size or content rules
- rule: Give the data directory a README that states what may be stored (format, size cap) and what must not (raw data, secrets, personal data).
- check: review: `test -f data/README.md` exists and states allowed formats, size cap, and prohibited content
- source: Atlas audit TD-14 (lesson 80)

### WC-DOC-005 · Docs lag behind schema changes
- applies: utility, data-app, ai-app · phase: P1, P2, P3 · stack: any · severity: P2
- symptom: the contract doc describes fields that no longer exist; planned docs read as if implemented
- cause: a field change updated code but not the contract doc, data and tests together
- rule: Change a field in all four places in one PR (schema, contract doc, data, tests); start each doc with where the authoritative definition lives ("code wins on conflict"); mark planned docs "draft, not implemented".
- check: review: PR touching the schema file also updates the contract doc; planned docs carry a "draft, not implemented" banner
- source: Atlas audit TD-17 (lesson 81) · Atlas audit TD-22

### WC-DOC-006 · The same label defined twice
- applies: any · phase: P1 · stack: any · severity: P3
- symptom: one status shows two different wordings in different parts of the UI
- cause: display labels for one concept kept in two modules
- rule: Keep user-facing labels for each concept in one labels module; if two sets are needed, keep a mapping table and change both together.
- check: review: `rg -n "<label text>" src` finds shared concept labels only in the single labels module
- source: Atlas lesson 82

### WC-DOC-008 · Audit findings fixed without being verified
- applies: any · phase: any · stack: any · severity: P2
- symptom: fixes target problems that do not exist; line references are off by one; a commit message claims a margin that does not exist
- cause: the audit report itself was trusted, and numeric claims were never tested
- rule: Before fixing an audit item, open the code and confirm the problem (mark it "spot-checked" in the ledger); back numeric claims in commit messages with a test.
- check: review: every audit ledger row has a spot-check mark before its fix commit; numeric claims have a matching test
- source: Atlas lesson 72 · Atlas bbc52e2

### WC-DOC-009 · Audit fixed without a ledger or batch order
- applies: utility, data-app, ai-app · phase: P4 · stack: any · severity: P2
- symptom: fixes collide, later batches redo earlier work, and nobody knows what is left
- cause: findings fixed ad hoc from a report
- rule: Keep an audit ledger (ID, severity P0–P3, location, batch, erratum, commit), order batches by dependency (dependencies and auth → AI and storage → contract and lint → frontend → CI and docs → data), add an errata pass that pins exact implementation details, and run non-overlapping batches in parallel.
- check: review: audit ledger exists with ID, severity, location, batch, erratum, and commit columns filled for closed items
- source: Atlas 4b18c02 (lesson 3.4) · Atlas patches A–G (lesson 3.5)

### WC-DOC-013 · Agent instruction files bloated and unfocused
- applies: any · phase: P0 · stack: any · severity: P2
- symptom: agents miss the important rules in a long instruction file; data writers read code rules and vice versa
- cause: everything put in one long file, including what the code already shows
- rule: Keep agent instruction files short (check current coding-agent guidance on instruction length), limited to commands and facts the code does not show, with one section per kind of writer (for example "update data" and "change code") and details in linked docs.
- check: review: `wc -l AGENTS.md` (and `CLAUDE.md` if present) is within the project's limit; each writer type has its own section
- source: Atlas lesson 3.1 dual entry · research 02 C6 · WCS-03 §C.1

### WC-DOC-015 · Acceptance criteria without error paths
- applies: any · phase: P0 · stack: any · severity: P2
- symptom: features pass review but fail on empty, invalid or failing inputs nobody specified
- cause: acceptance criteria describe only the happy path
- rule: Write each acceptance criterion so it can be tested, and include at least one unwanted-condition case per feature (for example EARS "IF <condition>, THEN the system SHALL <response>").
- check: review: every feature section in `SPEC.md` has at least one testable unwanted-condition `IF … THEN` criterion
- source: WCS-03 §C.3 · WCS-03 §D.1

### WC-DOC-016 · Fix commits without IDs or regression tests
- applies: any · phase: any · stack: any · severity: P3
- symptom: history does not show which finding a commit fixes or how it was proven
- cause: free-form commit messages
- rule: Use scoped prefixes (`fix(auth)`, `ci:`, `docs:`, `data:`), list "finding ID, what changed, why" in the body, and name the regression test that failed before and passes after.
- check: review: `git log --format=%s origin/main..HEAD` matches the scoped prefix convention and fix commits name finding ID and regression test
- source: Atlas lesson 3.13 commit convention
