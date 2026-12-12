# Archived pitfalls: CI and testing

Archived entries kept for ID reservation only. Not loaded by queries; IDs are never reused.

### WC-CI-010 · Pull request baseline taken from HEAD~1
- applies: any · phase: P0, P3 · stack: github-actions · severity: P1
- symptom: a PR check compares only the last commit, or the synthetic merge commit, instead of the whole change
- cause: on pull requests the checkout is a merge commit, so `HEAD~1` is not the base
- rule: In PR workflows use the event's base SHA, or a three-dot diff against the base branch, as the baseline; keep `HEAD~1` only as a last local fallback.
- check: PR with three commits that each change the data file; the check reports all three changes
- source: user guide d6 · Atlas audit TD-01

Archived: Superseded by `WC-CI-009` (synthetic PR merge-commit cause, three-dot diff / local `HEAD~1` fallback rule, and `user guide d6 · Atlas audit TD-01` sources folded into `WC-CI-009`).
