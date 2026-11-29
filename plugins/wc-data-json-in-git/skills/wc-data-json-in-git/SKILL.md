---
name: wc-data-json-in-git
description: Stores a site's data as JSON or JSONL files in the git repository, with a zod contract as the single source of truth, validation before every build, append-only checks on history, and safe commit-based writes. Use when a web-coding project's stack lists json-in-git, when a data-app or personal system keeps its records in the repository, when agents, scripts or a voice assistant write data by committing, or when deciding whether such a site should move to SQLite, D1 or Supabase.
license: MIT
metadata:
  web-coding-module: "1"
  web-coding-slots: "stack:json-in-git, phase:P2, phase:P3"
  web-coding-categories: "data-app"
---

# JSON-in-git storage (web-coding module)

The repository is the database. This module tells you how to lay out the data files,
make the zod contract the only definition of their shape, stop bad data from deploying,
stop history from being rewritten, and let agents or a server route write safely. It is
distilled from Atlas, a single-user personal system written by AI agents through commits.

The web-coding core calls this module for the `stack:json-in-git` slot in P2 and P3; the
P0 contract work uses section 3 of the pattern guide. It works on its own as well.

Files in this skill:

| File | Read when |
|---|---|
| [`references/pattern-guide.md`](references/pattern-guide.md) | Before designing the data layout or a writer; when a step below says so |
| [`references/pitfalls.md`](references/pitfalls.md) | At phase entry and before each PR that touches data, the contract or a writer |
| `assets/contract-schema.ts.tmpl` | Starting the contract (P0) |
| `assets/validate-data.ts.tmpl` | Setting up build-time validation (P3, or P0 if data exists) |
| `assets/check-append-only.ts.tmpl` | Setting up the history check (P3) |

## 1. Check that the pattern fits

Read pattern guide section 1. Confirm with the project state (`.web-coding/state.md`):
category `data-app` (often profile `personal-system`), persistence `L1`, few trusted
writers, small dataset, a delay before writes show is acceptable.

If any step-up signal in pattern guide section 8 already applies, say so and recommend the
next storage level before building. Do not start a project on JSON-in-git when it needs
per-user private data, concurrent writers or indexed queries.

## 2. Load the pitfalls

Read every entry in `references/pitfalls.md` whose phase matches the current phase (or
`any`). If the core's pitfall script is available, pass this skill's `references/`
directory to its query so the entries merge with the core base. Keep the IDs; they go into
each PR description.

## 3. P0 touch points (with the core's define phase)

1. Write the contract module from `assets/contract-schema.ts.tmpl` (for example
   `core/contract/schema.ts`): strict objects, limits on every field, refine-not-transform
   for non-empty text, `null` as the only unset value, dataset rules in one refinement,
   audit fields on history records, provenance levels if AI writes data.
2. In `SPEC.md` section 6, mark which collections are history (immutable) and which fields
   of current-state records may change. These become the append-only rules.
3. Decide the data layout (pattern guide section 2) and write `data/README.md`: what may go
   in, what may not, the size budget, who writes, how changes reach the site.
4. Add valid and invalid fixtures next to the tests; every invalid fixture must fail.

## 4. P3: storage and checks

Set these up in one PR titled `P3: …`:

1. Copy `assets/validate-data.ts.tmpl` to `scripts/validate-data.ts`. Edit only its CONFIG
   section: map every data file to a schema, set the size budget (pick the number after
   checking current platform docs; never copy one from another project), list extra
   secret patterns. Add `"validate"` to `package.json`.
2. Make the build validate first: `"build": "npm run validate && <framework build>"`.
3. Copy `assets/check-append-only.ts.tmpl` to `scripts/check-append-only.ts`. Edit only
   its CONFIG section: one rule per collection with its id key and field policy
   (`NOTHING` for history). Add `"check:append-only"` and include it in `"check"`.
4. Make sure CI checks out full history and passes the PR base as `DATA_BASE_REF` (the
   core's CI template does both). An explicit base that does not exist must fail.
5. Add the store module (pattern guide section 4): one `read()` interface, parsed once,
   deep-frozen, server-only, read through one cached accessor per render.
6. Add the tests from pattern guide section 9: contract negatives, frozen snapshot for
   content, rule tests on live data, unit tests for the append-only diff function.
7. Add the data section of the project's `AGENTS.md` (the core's template has it): data
   commits only touch data files and use `data:`; code commits leave data untouched;
   replay on a rejected push; never force-push.
8. Run `npm run check`; then break one fixture on purpose and confirm `npm run build`
   fails; revert. Put both results in the PR description.

## 5. P2: writers

Only when something other than a commit-capable agent writes data (a form, a webhook, a
phone shortcut, a model). Read pattern guide section 6 first, then:

1. Authenticate and rate-limit the route; verify webhook signatures over the raw body;
   check same origin for browser requests.
2. Parse input with the same contract schema; parse model output the same way.
3. Require an idempotency key for external writers.
4. Write through the GitHub API with the current blob SHA; serialise writes per file;
   retry by re-reading and re-applying; use the Git data API for multi-file changes.
5. Token: contents access to this one repository, Production only, server-only module,
   name in `.env.example`.
6. Decide how writes reach the site (redeploy, or runtime read plus revalidation) and write
   it in `data/README.md`. Check current framework and hosting docs for the mechanism and
   for deploy quotas.
7. A new writer's first writes go through a reviewed PR; record when it is cleared for
   direct pushes in the Decisions log of `.web-coding/state.md`.

Check current GitHub docs for contents API size limits and rate limits before relying on
this path; if the expected write rate is close to them, step up instead (section 1).

## 6. Gate items this module adds

Add these to `## Gate progress` in `.web-coding/state.md` when the phase starts:

- [ ] **G-P3-JIG-01** (CI) `npm run build` runs `validate` first, and a broken fixture makes it fail.
- [ ] **G-P3-JIG-02** (CI) The append-only check runs in `npm run check` against the PR base, and fails on an edited history record.
- [ ] **G-P3-JIG-03** (agent) Every data file is mapped to a schema; the size budget and the secret scan are in the validator.
- [ ] **G-P3-JIG-04** (agent) `data/README.md` states what may go in, the size budget, the writers and how changes reach the site.
- [ ] **G-P2-JIG-01** (agent, preview) If a server route writes data: a write on the preview produced one commit, a replayed request with the same idempotency key produced none, and the token is set for Production only.

## 7. When to step up

Re-check pattern guide section 8 at every phase exit and at P4. When a step-up signal
appears, tell the user, record it under `## Open questions`, and propose the migration
path: keep the zod contract, idempotent import, swap only the store module. The database
module for the next level (for example a Supabase or SQLite module) takes over the
`stack:` slot in `.web-coding/modules.json`.

## 8. Without the core

Used alone, skip the state file references: follow sections 3 to 5, treat the gate items
as a checklist in the PR description, and keep the pitfall IDs in the PR description.
