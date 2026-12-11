# Unsupported stacks: data-contract

Archived entries for stacks outside the golden path (PLAN §5). Not loaded by queries; IDs are kept and never reused.

### WC-DATA-032 · Row-by-row writes hit platform limits
- applies: data-app, ai-app · phase: P3 · stack: d1, sqlite · severity: P2
- symptom: bulk imports fail part way with query-count or timeout errors
- cause: one statement per row inside a loop
- rule: Batch writes within the platform's per-request statement, parameter and size limits (check current platform docs), and index columns used in frequent filters.
- check: import test with the largest expected batch on a preview database
- source: WCS-01 §3.4
