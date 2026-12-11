# P5 Operate

## Purpose

After launch the site lives in P5. It is not a phase that ends: it is a short recurring
checklist that keeps a launched site safe, cheap and current, while new work enters through
the `feature`, `redesign`, `bugfix` and `upgrade` modes (SKILL.md section 2).

## Inputs

- P4 gate closed (or its owner-dependent items recorded under `## Decisions`).
- The rollback plan and the data export from P4.

## Steps

Run this checklist monthly, before any large change, and after any incident. Record each run
as one line under `## Decisions` (date, what was found, what was done).

1. **Dependencies.** Read the framework's and the platform's security advisories (check
   current sources; do not rely on memory). Update in a branch of its own:
   `npm outdated`, then patch and minor updates with `npm ci && npm run check` and the e2e
   suite green; major updates one at a time, reading the migration guide first. Never
   `--force` or `--legacy-peer-deps`.
2. **Production smoke.** Run the smoke e2e against the production URL. A red run is an
   incident (step 5).
3. **Costs and limits.** Look at the hosting, database and AI provider dashboards: usage
   against the plan's limits, paused projects (free database plans can pause when unused),
   unexpected spend. Check current terms; write the numbers you saw, not the ones you
   remember.
4. **Data.** For L1: the data still validates (`npm run validate`). For L3–L4: the last
   scheduled backup or export ran and the file opens; restore it once a quarter into a
   scratch project.
5. **Incidents.** Something is broken in production: roll back first (P4 plan), then
   reproduce, then fix through the `bugfix` mode (failing test first). Code rollback does
   not undo migrations, env var changes or data writes; the rollback plan says what to do
   for each. Write a retro entry (`.web-coding/pitfalls.local.md`) when the fix took more
   than one attempt.
6. **Lessons upstream.** Copy general lessons from `.web-coding/pitfalls.local.md` into the
   skill repository's lessons inbox (`lessons/`) by PR, using the admission rule in
   SKILL.md section 6.

## Outputs

- One dated line per run under `## Decisions`.
- Update branches, incident retros, inbox PRs.

## Pitfalls to load

`node .agents/skills/web-coding/scripts/pitfalls.mjs query --category <c> --phase P4 .web-coding`
plus `--files` for the paths an update touches.

## Category notes

- showcase, content: steps 1–3; step 4 only for content validation.
- utility: steps 1–3; L2 sites also check that stored browser data still parses after an
  update (the DAL parses with the contract).
- data-app, ai-app: all steps; ai-app adds the model provider's deprecation notices to step 1.

## Gate

P5 has no exit gate. The recurring items, verified each run:

- [ ] **G-P5-01** (CI) Dependency update branch green (`npm run check` and e2e) before merge.
- [ ] **G-P5-02** (CI) Production smoke e2e green this month.
- [ ] **G-P5-03** (owner) You looked at usage and billing this month and nothing surprised you.
- [ ] **G-P5-04** (CI, reviewer) L3–L4: the last backup ran, and this quarter's restore test worked.
