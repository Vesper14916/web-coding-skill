# Docs and process pitfalls

Specifications, documentation drift, decision records, audits and how much to build before the
user has tried it. Entry format: see `CONTRIBUTING.md`.

### WC-DOC-001 · Outdated specification misleads agents
- applies: any · phase: any · stack: any · severity: P1
- symptom: an agent follows an old spec in the root README (for example "do not build the full app yet")
- cause: superseded documents left in place, unmarked
- rule: Keep only the current overview in the root README (purpose, non-goals, structure, commands, doc map, decision log); move superseded docs to an archive with a banner (date, reason, link to the replacement), and tell agents not to build from the archive.
- check: `rg -n "^> Archived" docs/archive/*.md` covers every archived file; `AGENTS.md` contains the "do not build from archive" rule
- source: Atlas audit TD-13 (lesson 77) · Atlas lesson 3.10 archive rule

### WC-DOC-002 · Paths referenced by data or other systems moved
- applies: content, data-app · phase: any · stack: any · severity: P1
- symptom: records or external links point to documents that no longer exist
- cause: a referenced file was moved or deleted during cleanup
- rule: Never move or delete a file that data or external systems reference by path; put the current content at the old path and archive the old text.
- check: test that every document path referenced in the data exists in the repository
- source: Atlas lesson 78

### WC-DOC-003 · One rule defined in several places
- applies: any · phase: any · stack: any · severity: P2
- symptom: two docs, or a summary and the full protocol, state the same rule differently
- cause: rules copied instead of linked
- rule: Define each rule in exactly one place and link to it; when a short version must exist (for example in `AGENTS.md`), compare it item by item with the full version on every change.
- check: review on each PR touching either file; `rg -n "<rule keyword>" docs AGENTS.md` shows one definition
- source: Atlas audit TD-16 (lesson 79)

### WC-DOC-004 · Data directory without rules on what may go in it
- applies: content, data-app · phase: P0 · stack: json-in-git · severity: P2
- symptom: raw files, large exports or private data end up committed in the data directory
- cause: docs implied raw data belongs in git; no size or content rules
- rule: Give the data directory a README that states what may be stored (format, size cap) and what must not (raw data, secrets, personal data).
- check: `test -f data/README.md`; the size-cap test from WC-DATA-006 passes
- source: Atlas audit TD-14 (lesson 80)

### WC-DOC-005 · Docs lag behind schema changes
- applies: utility, data-app, ai-app · phase: P1, P2, P3 · stack: any · severity: P2
- symptom: the contract doc describes fields that no longer exist; planned docs read as if implemented
- cause: a field change updated code but not the contract doc, data and tests together
- rule: Change a field in all four places in one PR (schema, contract doc, data, tests); start each doc with where the authoritative definition lives ("code wins on conflict"); mark planned docs "draft, not implemented".
- check: CI step: a PR that changes the schema file must also change the contract doc
- source: Atlas audit TD-17 (lesson 81) · Atlas audit TD-22

### WC-DOC-006 · The same label defined twice
- applies: any · phase: P1 · stack: any · severity: P3
- symptom: one status shows two different wordings in different parts of the UI
- cause: display labels for one concept kept in two modules
- rule: Keep user-facing labels for each concept in one labels module; if two sets are needed, keep a mapping table and change both together.
- check: `rg -n "<label text>" src` finds it only in the labels module
- source: Atlas lesson 82

### WC-DOC-007 · Docs still mention deleted code
- applies: any · phase: any · stack: any · severity: P2
- symptom: after a merge or a feature removal, docs and header comments reference files and symbols that are gone
- cause: parallel branches merged, or code deleted, without a docs sweep
- rule: After every merge of parallel work and every deletion, grep for the removed file names and symbols and update docs and comments in the same PR; add a gate that checks paths cited in docs exist.
- check: `rg -n "<deleted-file-or-symbol>" docs src *.md` prints nothing; doc-path existence test in CI
- source: Atlas lesson 71 (63d3490, e6efee7, 57b6078)

### WC-DOC-008 · Audit findings fixed without being verified
- applies: any · phase: any · stack: any · severity: P2
- symptom: fixes target problems that do not exist; line references are off by one; a commit message claims a margin that does not exist
- cause: the audit report itself was trusted, and numeric claims were never tested
- rule: Before fixing an audit item, open the code and confirm the problem (mark it "spot-checked" in the ledger); back numeric claims in commit messages with a test.
- check: every ledger row has a spot-check mark before its fix commit; numeric claims have a matching test
- source: Atlas lesson 72 · Atlas bbc52e2

### WC-DOC-009 · Audit fixed without a ledger or batch order
- applies: utility, data-app, ai-app · phase: P4 · stack: any · severity: P2
- symptom: fixes collide, later batches redo earlier work, and nobody knows what is left
- cause: findings fixed ad hoc from a report
- rule: Keep an audit ledger (ID, severity P0–P3, location, batch, erratum, commit), order batches by dependency (dependencies and auth → AI and storage → contract and lint → frontend → CI and docs → data), add an errata pass that pins exact implementation details, and run non-overlapping batches in parallel.
- check: the ledger exists with every column filled for closed items
- source: Atlas 4b18c02 (lesson 3.4) · Atlas patches A–G (lesson 3.5)

### WC-DOC-010 · Hardening a feature nobody has used yet
- applies: any · phase: P1, P2 · stack: any · severity: P2
- symptom: a day of hardening on a feature that is deleted the next day; speculative interface methods removed later
- cause: robustness work started before the user tried the feature on a preview
- rule: Build the smallest working version first, get the user's confirmation on the preview, then harden; do not add interface methods for "maybe later".
- check: the state file's decision log records user confirmation before any hardening PR for a feature
- source: Atlas ada8e72 · Atlas 57b6078 (lesson 33)

### WC-DOC-011 · Standing permissions given only in chat
- applies: any · phase: any · stack: any · severity: P2
- symptom: a later session does not know (or over-reads) what the user allowed, such as "merge PRs yourself"
- cause: authorisations stated verbally and lost
- rule: Record standing authorisations in the decision log with their conditions (for example "only when all gates pass").
- check: decision log contains each standing authorisation with date and conditions
- source: Atlas lesson 75

### WC-DOC-012 · Superseded decisions deleted
- applies: any · phase: any · stack: any · severity: P3
- symptom: nobody can tell why the project moved away from an earlier choice
- cause: old decision entries removed when replaced
- rule: Keep a decision log (date, decision, status: active, superseded, partly superseded, pending) and mark superseded entries instead of deleting them.
- check: decision log has a status column; superseded entries link to their replacement
- source: Atlas lesson 3.11 decision log

### WC-DOC-013 · Agent instruction files bloated and unfocused
- applies: any · phase: P0 · stack: any · severity: P2
- symptom: agents miss the important rules in a long instruction file; data writers read code rules and vice versa
- cause: everything put in one long file, including what the code already shows
- rule: Keep agent instruction files short (check current Claude Code guidance on length), limited to commands and facts the code does not show, with one section per kind of writer (for example "update data" and "change code") and details in linked docs.
- check: `wc -l CLAUDE.md AGENTS.md` within the project's limit; each writer type has its own section
- source: Atlas lesson 3.1 dual entry · research 02 C6 · WCS-03 §C.1

### WC-DOC-014 · Visual direction chosen from a plan instead of prototypes
- applies: showcase, content, data-app · phase: P0, P1 · stack: any · severity: P2
- symptom: an agreed design direction is rejected as soon as the user sees it running
- cause: directions decided on paper; the user changes their mind on seeing real pages
- rule: Produce two or three static prototypes with real data and desktop and phone screenshots (with a short rationale each), let the user pick, then implement; keep prototypes out of the build, lint and typecheck.
- check: an explorations folder with screenshots and rationale exists before the implementing PR; it is excluded in `tsconfig` and lint config
- source: Atlas 53ef2fb (lesson 3.12) · Atlas 7d3a86b

### WC-DOC-015 · Acceptance criteria without error paths
- applies: any · phase: P0 · stack: any · severity: P2
- symptom: features pass review but fail on empty, invalid or failing inputs nobody specified
- cause: acceptance criteria describe only the happy path
- rule: Write each acceptance criterion so it can be tested, and include at least one unwanted-condition case per feature (for example EARS "IF <condition>, THEN the system SHALL <response>").
- check: every feature section in `SPEC.md` has at least one `IF … THEN` criterion
- source: WCS-03 §C.3 · WCS-03 §D.1

### WC-DOC-016 · Fix commits without IDs or regression tests
- applies: any · phase: any · stack: any · severity: P3
- symptom: history does not show which finding a commit fixes or how it was proven
- cause: free-form commit messages
- rule: Use scoped prefixes (`fix(auth)`, `ci:`, `docs:`, `data:`), list "finding ID, what changed, why" in the body, and name the regression test that failed before and passes after.
- check: `git log --format=%s origin/main..HEAD` subjects match the prefix convention
- source: Atlas lesson 3.13 commit convention
