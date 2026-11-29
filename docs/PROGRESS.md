# Build progress

Single source of truth for where the build stands. Update it in the same commit as the work.
Scheduled resume tasks read this file first.

## Milestones

| Milestone | Status |
|---|---|
| M0 Verify | Done 2026-11-29 ([findings](m0-findings.md)) |
| M1 Core + data-app | Done 2026-11-29 |
| M2 Breadth | Done 2026-11-29 |
| M3 Prove it | Blocked on the user (see below) |

## M1 checklist

- [x] Marketplace and plugin skeleton, `CONTRIBUTING.md` conventions, repo CI
- [x] Core `SKILL.md`
- [x] Phases P0–P4, `categories/README.md`, `categories/data-app.md`, `profiles/cloud.md`, `modules.md`
- [x] Templates (incl. session-start hook), `check-state.mjs` (with waived gates `[-]`), `registry/known-modules.json`
- [x] Module `wc-data-json-in-git`
- [x] Pitfall base: 269 entries in 9 topic files + `pitfalls/README.md`; `scripts/pitfalls.mjs` (`lint`, `query`); module adds 21 (`WCM-JIG`)
- [x] Integration review: links resolve, `claude plugin validate` passes for both plugins and the marketplace, lint clean, errata applied, no hidden Unicode (repo CI now also runs on `claude/**` pushes)
- [x] End-to-end dry run: scratch project from the templates; check-state ok with 11 P0 gates; query data-app/personal-system P0 → 71 entries; hook silent outside cloud

## M2 checklist

- [x] Categories `showcase.md`, `content.md`, `utility.md`, `ai-app.md`; category gates `G-P1-SHOW-01`, `G-P1-CONT-01`, `G-P1-UTIL-01`, `G-P2-AI-01`, `G-P4-AI-01`
- [x] Routing eval set `evals/routing-cases.json` (20 cases) + `evals/README.md`
- [x] `profiles/local.md`, `references/review-kit.md` (pre-launch checklist rewritten from the guide's groups, not its exact wording)
- [x] Registry verified: 13 of 14 qualified names with evidence (`web-design-guidelines` has no plugin manifest)
- [x] Module `wc-e2e-headless` (22 pitfalls `WCM-E2E`, Playwright templates type-checked and exercised in a scratch project)
- [x] Integration: 312 pitfall entries lint clean; all plugins and the marketplace validate; `pitfalls.mjs query --phase any`

## M3 plan

1. Run the routing evals (`claude plugin eval`, check its current input format; convert `evals/routing-cases.json` if needed). Needs the plugin installable, so best after the repo is public.
2. Build one real site with the skill (the user chooses which), exercising the retro loop, and feed lessons back as pitfall entries.

## Decided

- Licence: MIT (2026-11-29).

## Waiting on the user

- Make the repository public before M3 (decided: private through M2).
- Which real site to build in M3.

## Open design notes

- Profile-specific gate items live inside existing gate IDs (decided by the phases agent); module
  gates use `G-P<N>-<MOD>-NN` (e.g. `G-P3-JIG-01`); `check-state` accepts both.
- The preinstalled browser in cloud containers can lag the current Playwright release; `wc-e2e-headless` points `E2E_BROWSER_PATH` at it.
- `wc-data-json-in-git` templates expect `zod` and `tsx` as dev dependencies of the project.
- The session-start hook parses `claude plugin list --available --json`; re-check its shape when
  Claude Code changes.
