# Build progress

Single source of truth for where the build stands. Update it in the same commit as the work.
Scheduled resume tasks read this file first.

## Milestones

| Milestone | Status |
|---|---|
| M0 Verify | Done 2026-11-29 ([findings](m0-findings.md)) |
| M1 Core + data-app | Done 2026-11-29 |
| M2 Breadth | In progress |
| M3 Prove it | Not started |

## M1 checklist

- [x] Marketplace and plugin skeleton, `CONTRIBUTING.md` conventions, repo CI
- [x] Core `SKILL.md`
- [x] Phases P0–P4, `categories/README.md`, `categories/data-app.md`, `profiles/cloud.md`, `modules.md`
- [x] Templates (incl. session-start hook), `check-state.mjs` (with waived gates `[-]`), `registry/known-modules.json`
- [x] Module `wc-data-json-in-git`
- [x] Pitfall base: 269 entries in 9 topic files + `pitfalls/README.md`; `scripts/pitfalls.mjs` (`lint`, `query`); module adds 21 (`WCM-JIG`)
- [x] Integration review: links resolve, `claude plugin validate` passes for both plugins and the marketplace, lint clean, errata applied, no hidden Unicode (repo CI now also runs on `claude/**` pushes)
- [x] End-to-end dry run: scratch project from the templates; check-state ok with 11 P0 gates; query data-app/personal-system P0 → 71 entries; hook silent outside cloud

## M2 plan (parallel agents, disjoint files)

1. Categories `showcase.md`, `content.md`, `utility.md`, `ai-app.md` (+ routing evals draft `evals/routing-cases.json`, 15–20 cases)
2. `profiles/local.md` and `references/review-kit.md`
3. Registry: verify qualified names of external skills; fallback summaries; `webapp-testing` adapted for headless cloud

## M3 plan

Routing evals with skill-creator / `claude plugin eval`; retro loop exercised; build one real site
(needs the user's choice) and feed lessons back.

## Decided

- Licence: MIT (2026-11-29).

## Waiting on the user

- Make the repository public before M3 (decided: private through M2).
- Which real site to build in M3.

## Open design notes

- Profile-specific gate items live inside existing gate IDs (decided by the phases agent); module
  gates use `G-P<N>-<MOD>-NN` (e.g. `G-P3-JIG-01`); `check-state` accepts both.
- `wc-data-json-in-git` templates expect `zod` and `tsx` as dev dependencies of the project.
- The session-start hook parses `claude plugin list --available --json`; re-check its shape when
  Claude Code changes.
