# Archived pitfalls: docs and process

Archived entries kept for ID reservation only. Not loaded by queries; IDs are never reused.

### WC-DOC-003 · One rule defined in several places
- applies: any · phase: any · stack: any · severity: P2
- symptom: two docs, or a summary and the full protocol, state the same rule differently
- cause: rules copied instead of linked
- rule: Define each rule in exactly one place and link to it; when a short version must exist (for example in `AGENTS.md`), compare it item by item with the full version on every change.
- check: review on each PR touching either file; `rg -n "<rule keyword>" docs AGENTS.md` shows one definition
- source: Atlas audit TD-16 (lesson 79)

Archived: Process restatement (already enforced by the single-entry-point rule in `AGENTS.md` header).

### WC-DOC-007 · Docs still mention deleted code
- applies: any · phase: any · stack: any · severity: P2
- symptom: after a merge or a feature removal, docs and header comments reference files and symbols that are gone
- cause: parallel branches merged, or code deleted, without a docs sweep
- rule: After every merge of parallel work and every deletion, grep for the removed file names and symbols and update docs and comments in the same PR; add a gate that checks paths cited in docs exist.
- check: `rg -n "<deleted-file-or-symbol>" docs src *.md` prints nothing; doc-path existence test in CI
- source: Atlas lesson 71 (63d3490, e6efee7, 57b6078)

Archived: Process restatement (verbatim restatement of `SKILL.md` §1 #9 and `AGENTS.md` §2 #10).

### WC-DOC-010 · Hardening a feature nobody has used yet
- applies: any · phase: P1, P2 · stack: any · severity: P2
- symptom: a day of hardening on a feature that is deleted the next day; speculative interface methods removed later
- cause: robustness work started before the user tried the feature on a preview
- rule: Build the smallest working version first, get the user's confirmation on the preview, then harden; do not add interface methods for "maybe later".
- check: the state file's decision log records user confirmation before any hardening PR for a feature
- source: Atlas ada8e72 · Atlas 57b6078 (lesson 33)

Archived: Process restatement (verbatim restatement of `SKILL.md` §1 #11 and `AGENTS.md` §4).

### WC-DOC-011 · Standing permissions given only in chat
- applies: any · phase: any · stack: any · severity: P2
- symptom: a later session does not know (or over-reads) what the user allowed, such as "merge PRs yourself"
- cause: authorisations stated verbally and lost
- rule: Record standing authorisations in the decision log with their conditions (for example "only when all gates pass").
- check: decision log contains each standing authorisation with date and conditions
- source: Atlas lesson 75

Archived: Process restatement (verbatim restatement of `AGENTS.md` §6 and `SKILL.md` §4).

### WC-DOC-012 · Superseded decisions deleted
- applies: any · phase: any · stack: any · severity: P3
- symptom: nobody can tell why the project moved away from an earlier choice
- cause: old decision entries removed when replaced
- rule: Keep a decision log (date, decision, status: active, superseded, partly superseded, pending) and mark superseded entries instead of deleting them.
- check: decision log has a status column; superseded entries link to their replacement
- source: Atlas lesson 3.11 decision log

Archived: Process restatement (verbatim restatement of `assets/templates/state.md` Decisions log rule).

### WC-DOC-014 · Visual direction chosen from a plan instead of prototypes
- applies: showcase, content, data-app · phase: P0, P1 · stack: any · severity: P2
- symptom: an agreed design direction is rejected as soon as the user sees it running
- cause: directions decided on paper; the user changes their mind on seeing real pages
- rule: Produce two or three static prototypes with real data and desktop and phone screenshots (with a short rationale each), let the user pick, then implement; keep prototypes out of the build, lint and typecheck.
- check: an explorations folder with screenshots and rationale exists before the implementing PR; it is excluded in `tsconfig` and lint config
- source: Atlas 53ef2fb (lesson 3.12) · Atlas 7d3a86b

Archived: Process restatement (superseded by Phase P1a in `references/phases/p1a-explore.md`, gates `G-P1A-01`..`G-P1A-03`).
