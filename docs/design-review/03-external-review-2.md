# Design review 03 · Second external review (of plan v0.3)

The owner ran a second independent review (2026-11-29) of plan v0.3 and the build branch at
`ec1e388`. Every finding was accepted; the changes are in plan v0.3.1.

| Finding | Status | Where in `PLAN.md` |
|---|---|---|
| M4 restructures everything before any real use; split into M4a → M5 dogfood → M4b | accept | §11 |
| Supabase free plan vs many sites (active project cap, inactivity pause, no automatic backups) | accept; numbers not hard-coded | §5 |
| `output: 'export'` on Vercel disables `headers()`, `redirects()`, image optimisation | accept | §5 |
| 312 entries are over-split; a 15-entry cap that truncates silently hides entries | accept: balanced selection, `--files` weighting, omitted-count line; slim to ~80–120 in M4b | §7.1 |
| Direct-push detection by parent count misfires on squash and rebase merges | accept: commits → pulls API, exemptions | §7.3 |
| Guard hook regex misses bare push on `main`, `HEAD:main`, `+refspec`, `--force-with-lease` | accept | §7.3 |
| Trait `accounts` fits neither a single-owner gate nor public SEO needs | accept: `auth`, `public-seo` | §4 |
| Reviewer should be a concrete read-only agent, required only at gates and strict-zone PRs | accept | §6.3 |
| P1a branches must never merge; P1a waivable | accept | §6.2 |
| `npx skills` reads `marketplace.json` and `plugin.json` | verify | §3.1 |
