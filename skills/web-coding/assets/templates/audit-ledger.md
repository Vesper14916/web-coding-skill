# Audit ledger — {{project-name}}

Working ledger for a full-stack review. One row per finding. Fix in batches ordered by
dependency (dependencies and auth → server and storage → contract and lint → frontend →
CI and docs → data), one PR per batch. Code batches must not change data files; a data
batch is its own PR and needs the user's yes first.

Before fixing an item, open the code and confirm the finding still exists; mark it in the
status column. When a finding turns out wrong or imprecise (wrong line, wrong cause), do
not delete it: add an erratum.

Started: YYYY-MM-DD · Reviewer: … · Scope: … · Base commit: …

## Legend

- **ID**: `<AREA>-NN`, unique, never reused. Areas: `FE` frontend, `BE` backend and API,
  `SEC` auth and security, `DATA` data and contract, `CI` CI and tests, `DEP` deploy,
  `DOC` docs (add others as needed).
- **Severity**: `P0` security, data loss or site down · `P1` wrong behaviour users will
  hit · `P2` quality, maintainability · `P3` polish.
- **Batch**: `B1`, `B2`, … in fix order.
- **Erratum**: `E-NN` when the finding was corrected (see Errata), else empty.
- **Status**: `open` · `confirmed` (checked in code) · `fixed` · `wontfix` (reason in
  Errata) · `invalid`.

## Findings

| ID | Severity | Area | Location | Finding | Fix | Batch | Erratum | Commit | Status |
|---|---|---|---|---|---|---|---|---|---|
| SEC-01 | P0 | auth | `server/auth/redirect.ts:12` | `next` accepts `/\evil.com` and redirects off-site | Reject backslashes and control characters; resolve against a fixed base and compare origins; add a test | B1 | | | open |

## Batches

| Batch | Scope | Depends on | PR | Status |
|---|---|---|---|---|
| B1 | dependencies, auth | — | | open |

## Errata

Corrections to findings above, and execution details fixed after review (exact regex,
function signature, strings that must stay unchanged).

| Erratum | Finding | Correction | Date |
|---|---|---|---|

## Red lines

Invariants every batch must keep (for example: paths referenced by data must not move).

-
