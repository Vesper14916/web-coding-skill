# Handoff (read this first in every resumed session)

Updated: 2026-12-12. Branch: `overhaul/round-1-decouple-and-hardening`. Round 1 was stopped twice by quota
and an environment restart; this file says exactly what is done and what is not. Any agent can continue.

## Done (verified: `node scripts/verify-repo.mjs` 10/11 pass; `node --test tests/*.test.mjs` 98/98)

- **M1 Agent-neutral two-layer layout**: canonical `skills/web-coding/`; root `AGENTS.md` (+ thin `CLAUDE.md`);
  `scripts/sync-skill.mjs` (sync/check/status, 26 tests); `check --all` shows zero drift (plugin adapter and
  `sites/reality-rift/.agents/skills/web-coding/` both synced, site app code untouched).
- **P0 fixed**: `SKILL.md` frontmatter YAML (the cause of the red CI); all 3 skill dirs pass `skills-ref validate`.
- **M2 Pitfall base**: 286 active entries, every `check:` has a kind prefix (31 machine-checked), 28 archived
  losslessly in `references/pitfalls/archived/`, all 315 IDs kept; `pitfalls.mjs` and `wc-check.mjs` upgraded.
- **M3 Hardening**: `guard-push-core.mjs` (shared, 144 tests), hardened `guard-push.sh.tmpl`, `.githooks/pre-push`
  template, `main-guard.yml` (+ repo copy), CI templates pinned, `scripts/verify-repo.mjs`.
- **E2E suite**: `tests/e2e/` (tiers 1-4, ~180 cases) + `TEST_INFRA.md`. It is written ahead of the work, so
  failures list what is still missing.

## NOT done (the 28 failing e2e cases, grouped)

1. **M4 docs (all missing)**: `docs/ARCHITECTURE.md`, `docs/AGENT_ONBOARDING.md` (Antigravity, Claude Code,
   Codex, Cursor; never hand-edit mirrors; `.agents/teamwork/` exclusion; Reality Rift P2 freeze),
   `docs/ROUND2_PLAN.md`; agent-neutral wording in `README.md`, `CONTRIBUTING.md`, `docs/PROGRESS.md`,
   `evals/README.md`; `pitfalls/README.md` link/count/WC-REM-004 fix. (T1-F08-5, F15-*, F16-*, T2-F15/F16, T3-16)
2. **Reality Rift lessons (M4/F14)**: extend `lessons/reality-rift.md` (EXIF GPS leak, soft-404 with Cache
   Components, Vercel root dir / `git subtree split`), `categories/showcase.md`, `pitfalls/frontend.md` +
   `deploy.md`; remove `networkidle` from `smoke.spec.ts.tmpl`. (T1-F14-*, T2-F14-*, T3-15)
3. **CI/workflows (F10)**: remove `claude/**` branch bias in `.github/workflows/*`; `ci.yml` must run the sync
   check, canonical `skills-ref`, evals syntax and `node --test`. (T1-F10-4)
4. **Script edge cases**: `pitfalls.mjs` lint for an unknown `ci:` step name and exit code 2 on usage errors;
   `query` with a non-matching `--category` must exit 0 with 0 entries; guard-hook waiver/flag handling;
   `build-plugin-evals.mjs` with empty/multi-item traits; 3-layer push protection scenario (T3-11).
   (T2-F06-5, F08-4, F09-5, F13-5)
5. **M5**: final all-tiers pass, live GitHub `main` consolidation (see below), whole-project audit.
6. Reviewer/Challenger gates for M2, M3 and the E2E suite were **not run**; only the author checked them.

## Not touched on purpose

- `sites/reality-rift/` app code (deployed at https://reality-rift-six.vercel.app/): P2 freeze. Only the vendored
  skill copy is synced. The v2 home split and the soft-404 bug are still open (see its `docs/REDESIGN-HANDOFF.md`).
- `main` is still `e913340`; nothing was pushed to it. Merge via PR after CI is green.
- Not verified live: guard hook inside a real Claude Code session, `main-guard.yml` against real GitHub,
  the Antigravity run of `sites/reality-rift` (this session is Antigravity and read `AGENTS.md` fine).

## Next steps, in order

1. `node scripts/verify-repo.mjs`; run the e2e with `node --test tests/e2e/*/*.test.mjs` and work down section above.
2. After any edit to `skills/web-coding/`: `node scripts/sync-skill.mjs sync --all`.
3. Open a PR from this branch to `main`; get CI green; then plan Round 2 (P2/P3 dogfood on a real data-app,
   take-over/upgrade paths, multi-run evals) in `docs/ROUND2_PLAN.md`.
