# Review kit

How to run a full-stack review: find problems across the whole site, record them in one
ledger, fix them in ordered batches, and turn what was learned into pitfall entries. The
method comes from the Atlas audit (81 findings, P0–P3, fixed in six batches, with a second
pass of corrections pinned on top).

## When

- **Before launch**, as part of P4, for every category except a one-page showcase.
- **After a big refactor**: a new layer structure, a framework major version, a new auth
  or data layer, or several parallel PRs merged together.
- **On request**, when the user asks for an audit, a security review or "check everything".

A review is not a substitute for the per-PR self-check. It looks across files and layers
for what the per-PR check cannot see: drift between docs and code, rules enforced in one
place but not another, and gaps between layers.

## Scope

Write the scope at the top of the ledger before reading any code: base commit, areas in
and out of scope, category and stack from `.web-coding/state.md`, and the red lines (see
below). Review one commit; findings on a moving branch go stale.

## Build the checklist

1. Query the whole pitfall base for the project, across all phases (omitting `--phase`
   matches every phase):

   ```
   node <skill-dir>/scripts/pitfalls.mjs query --category <c> --stack <s1,s2> .web-coding
   ```

   Use `--severity P0,P1 --format full`
   for the first pass, then the rest as a list.
2. Add the [pre-launch checklist](#pre-launch-checklist) below.
3. Add the project's own invariants: every rule in `SPEC.md`, `AGENTS.md` and the data
   contract docs must be enforced in a schema, a check or a test. A rule that lives only
   in prose is a finding.
4. Split the list by area (the ledger's prefixes). Each area becomes one reviewer's
   checklist.

Each pitfall entry has a `check` field: run it. A finding is something that fails a check,
or code that matches an entry's `symptom` or `cause`, with a location.

## The ledger

Copy `assets/templates/audit-ledger.md` to `.web-coding/audit-ledger.md` and fill in the
header. One row per finding:

| Field | Content |
|---|---|
| ID | `<AREA>-NN`: `FE`, `BE`, `SEC`, `DATA`, `CI`, `DEP`, `DOC`, others as needed. Unique, never reused. |
| Severity | `P0` security, data loss or site down · `P1` wrong behaviour users will hit · `P2` quality, maintainability · `P3` polish. Same scale as pitfall entries in `CONTRIBUTING.md`. |
| Location | `path:line`, or a path and symbol. Line numbers drift: name the function too. |
| Finding | What is wrong, in one sentence, with the pitfall ID if one matched. |
| Fix | The intended change, precise enough to implement: exact pattern, signature, allowed values. |
| Batch | `B1`, `B2`, … in fix order. |
| Erratum | `E-NN` when the finding or its fix was corrected, else empty. |
| Commit | SHA of the fix commit. |
| Status | `open` → `confirmed` (seen in code) → `fixed`; or `wontfix` (reason in Errata), `invalid`. |

Severity is about impact, not effort. When unsure between two levels, take the higher and
let the spot-check lower it with an erratum.

**Red lines** go in the ledger's last section: invariants no batch may break (paths that
data or other systems reference, strings that must stay byte-identical, APIs a runtime
forbids). Every batch PR states that it kept them.

## Verify before fixing

Audit reports are wrong more often than expected: Atlas's cited lines were off by one, and
one commit message claimed a budget had headroom that a test later disproved.

- Before fixing a row, open the code and confirm the problem still exists. Set the status
  to `confirmed`. If it does not exist, set `invalid` and add an erratum.
- Numeric claims (limits, sizes, timings, counts) need a test that shows them.
- See WC-DOC-008 and WC-DOC-009 in [pitfalls/docs-process.md](pitfalls/docs-process.md).

## Triage and batching

1. **Order by severity first.** Every P0 goes into the earliest batch that can hold it.
   P1 next. P2 and P3 can wait for later batches or be marked `wontfix` with a reason.
2. **Group by area, in dependency order**, so a batch does not build on code a later batch
   rewrites: dependencies and auth → server, AI and storage → contract and lint →
   frontend → CI and docs → data.
3. **One PR per batch**, titled with the batch and areas (`P4: audit B2 server and AI`).
   Lockfile and contract changes go in the earliest batches, because every later batch
   depends on them.
4. **Code batches never change data files**: `git diff <data paths>` is empty. A data
   batch is its own PR and needs the user's yes before it starts.
5. **Commits name the IDs**: `fix(auth): SEC-03 compare tokens in constant time`, with the
   reason in the body and a regression test that failed before and passes after.
6. **Re-verify after each batch**: `npm run check` and CI green; rerun the `check` of every
   fixed row; grep for references to anything removed; update the ledger (`fixed`, commit
   SHA) in the same PR; push and verify with `git ls-remote`. Only then start the next
   batch, rebased on the merged result.

## Errata

When a finding turns out wrong, imprecise or incomplete, **never delete or silently edit
the row**. Add an `E-NN` row to the Errata table (what was wrong, the correction, the
date) and put its number in the finding's Erratum column. Use errata for:

- a finding that does not reproduce (`invalid`) or will not be fixed (`wontfix`, with why);
- a wrong location, cause or severity;
- execution details pinned after review: the exact regex, the function signature, the API
  a runtime forbids, a string prefix that must not change. At Atlas, a second review pass
  over the ledger produced seven such patches (A–G) before fixing started; record them as
  errata linked to the rows they refine, and fix to the erratum, not the original text.

The ledger stays the history of the review: someone reading it later can see what was
believed, what was found to be wrong, and why.

## From findings to pitfalls

After the last batch, run the retro on the ledger:

1. For each confirmed finding, ask whether an existing pitfall entry covers it. If yes and
   it was missed, the entry's `check` may be too weak: note it for upstream.
2. If no entry covers it and the lesson is general, write a `WCL-NNN` entry in
   `.web-coding/pitfalls.local.md` (format in the template), with `source` naming the
   ledger ID, e.g. `project audit SEC-03`.
3. Run `node <skill-dir>/scripts/pitfalls.mjs lint .web-coding`.
4. Offer the user to send general entries upstream to `web-coding-skill` by PR; the
   maintainers assign the `WC-<TOPIC>-NNN` ID.

## Several reviewers

For a large site, run reviewers as subagents with **disjoint areas**, then merge:

1. The lead agent fixes the scope, base commit, red lines and ID prefixes, and gives each
   reviewer one or two areas, its slice of the checklist, and a block of IDs
   (`SEC-01…SEC-49` for one reviewer only) so IDs never collide.
2. Reviewers only read and report; they do not edit code. Each returns rows in the ledger
   format with evidence (file, line, failing check output). In Claude Code use the
   read-only plugin agent `web-coding:reviewer` (`agents/reviewer.md` at the plugin root),
   giving it its checklist slice and the path of a diff or file list; other agents run the
   same prompt in a fresh session.
3. **Merge step** (lead agent): deduplicate findings that two reviewers reached from
   different sides (keep one row, note the other ID as an erratum), check cross-area
   issues no single reviewer owned (a client call to an unprotected route, a doc
   describing removed code), spot-check a sample of each reviewer's findings, then assign
   batches.
4. Fixing can be parallel too, but only for batches whose files do not overlap, one git
   worktree or branch each. Merge them in order into one integration branch, then make a
   docs-sync commit and grep for removed paths and symbols before the PR.

## Pre-launch checklist

Run at P4 next to the gate, and as part of every full review. Trim by category: showcase
and content sites need only the last group and the dependency items. Each line points to
the topic file whose entries hold the checks.

**Auth and input** ([auth-security](pitfalls/auth-security.md),
[backend-api](pitfalls/backend-api.md))
- [ ] Framework on a current security patch level (check current advisories).
- [ ] Every protected route, action and data function checks the session itself, not
  only middleware.
- [ ] State-changing requests check origin and content type; no state change on GET.
- [ ] Session cookies: `HttpOnly`, `Secure`, `SameSite`, server-side expiry, constant-time
  comparison; logout invalidates.
- [ ] Redirect targets resolved against a fixed origin; backslash and `//` rejected.
- [ ] Request bodies capped while reading, not after; validation errors return no
  internals.
- [ ] Rate limits keyed on a trusted client address; auth and quota checks fail closed.

**AI and data** ([ai-integration](pitfalls/ai-integration.md),
[data-contract](pitfalls/data-contract.md))
- [ ] Client disconnect cancels the model call; per-user limits and budgets in place.
- [ ] Model output sanitised before rendering; prompts are not a security boundary.
- [ ] Schemas strict and bounded; writes take allowlisted fields; reads return DTOs.
- [ ] Row-level security on every exposed table, tested as another user; backups restored
  once.

**CI and architecture** ([ci-testing](pitfalls/ci-testing.md),
[backend-api](pitfalls/backend-api.md))
- [ ] CI runs `npm ci` and the same `npm run check`; lockfile committed; no forced audit
  fixes.
- [ ] Workflows least-privilege, actions pinned, timeouts set; no untrusted PR code with
  secrets.
- [ ] Secret scan covers current key formats; no server secret in client bundles.
- [ ] Layer boundaries enforced by lint, dynamic imports included; no unexplained
  `eslint-disable`.
- [ ] Grep gates proven to fail: `rg --files-without-match`, not `rg -L`; globs passed
  with `rg -g`, not shell `**`.

**Frontend, accessibility and deploy** ([frontend](pitfalls/frontend.md),
[deploy](pitfalls/deploy.md))
- [ ] Contrast, focus, keyboard, labels, `lang` pass an automated scan on the preview.
- [ ] Not-found and error pages; missing pages return 404.
- [ ] Security headers on pages and API routes (`curl -sI`).
- [ ] Preview protected and not indexed; private sites protected on the production domain.
- [ ] Production env complete and redeployed; smoke test against production; rollback
  written down.
