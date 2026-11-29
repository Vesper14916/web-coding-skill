# Design review 02 · Triage of the external review

The user ran an independent review with another AI agent (2026-11-29). It audited commit
`e913340` (plan v0.2), **before M0–M2 were built**, so part of it is already addressed. This
file sorts every finding against the current repository (`be2f7f1`).

Status keys: **done** (already in the repo) · **proposal** (already in
[01-narrowing-proposal.md](01-narrowing-proposal.md)) · **accept** (new, add to the proposal)
· **verify** (plausible, check before relying on it) · **partly** (partly covered).

## P0

| ID | Finding | Status | Notes |
|---|---|---|---|
| P0-1 | `.claude/settings.json` does not add marketplaces in cloud sessions | done | Confirmed in M0; the session-start hook installs instead. **New option, verify:** account-level marketplace at claude.ai/customize/plugins (syncs as `@synced`, private repo via the GitHub App). The CLI references this page. If it works, it removes the "add as second repository" step and the hook becomes a fallback |
| P0-2 | GitHub Free private repos have no branch protection or rulesets | accept | Hard rule 10 is unenforceable there. Detect plan × visibility at init; on Free + private, ship a PreToolUse hook that blocks pushes to `main` and `--force`, plus the AGENTS.md rule, and tell the user Pro is the server-side fix |
| P0-3 | Cross-plugin slots reinvent `plugin.json` features; context tax of many plugins; compaction keeps only the first part of each skill | proposal | Single plugin, no slots. Add: keep the hard rules in the first part of `SKILL.md`; if dependencies are ever needed, use `plugin.json` `dependencies` |

## P1

| ID | Finding | Status | Notes |
|---|---|---|---|
| P1-1 | Locked to Claude Code; the user also works with Antigravity | accept, user decides scope | Core stays standard Agent Skills + `AGENTS.md` + Node scripts; Claude-specific parts (plugin manifest, hooks) become a thin shell. Record `profile:` in `state.md` instead of relying on `CLAUDE_CODE_REMOTE` alone |
| P1-2 | Premature platform | proposal | Adopt the "adapter card" idea for the 2–3 optional helpers: when to use, what to ignore (e.g. local worktrees), inline fallback |
| P1-3 | ~100 rules in context → compliance theatre | proposal + accept | `check` kinds = their `enforcement` field. Add a hard budget: phase queries return only judgement items, at most ~15 entries / ~1,500 tokens. Replace "read every P0 and P1 entry" in `SKILL.md` |
| P1-4.1 | `ai-app` vs `+ai`: a data-app with AI has no home | accept | Today AI as a side feature is routed by main purpose and gets no AI pitfalls. Traits (`ai`) fix this |
| P1-4.2 | `.trim()` ban vs `.max().trim().min()` | done | Split by case in `data-contract.md` and `data-app.md` |
| P1-4.3 | `no-restricted-imports` vs `eslint-plugin-boundaries` | partly | Both mentioned; pick one standard in the golden-path template |
| P1-4.4 | Next.js 15 `middleware.ts` vs 16 `proxy.ts` | accept | No mention of `proxy.ts` in the repo. Golden path: read the installed major version first; template follows the current major |
| P1-4.5 | Session branch reuse vs one branch per PR | partly | `cloud.md` covers it; state the reset-after-merge rule explicitly |
| P1-4.6 | Trust boundary; parallel design explorations | partly | Both appear in references; promote the trust boundary into `SKILL.md` hard rules and explorations into a named step (proposal §4) |
| P1-5 | RSC: the P1→P2 seam is a data access layer, not an HTTP API | accept | Fits the slice model: UI reads through `server/dal/*`, fixtures first, real storage later. For Supabase, the SQL schema and generated types come first |
| P1-6 | `state.md` conflicts across parallel sessions; English docs for a Chinese user | accept | `check-state` infers progress from code evidence; `state.md` changes only at gate sign-off. **User-facing project files (`SPEC.md`, gate checklists, UI copy) follow the user's language**; the skill repo stays English |

## P2

| ID | Finding | Status | Notes |
|---|---|---|---|
| P2-1 | No day-2 modes; upgrade path not written | proposal + partly | Operate phase planned; add entry modes: feature slice, UI redesign, bugfix, audit pass, tier upgrade. Upgrade path exists only as a section in `categories/README.md` |
| P2-2 | 16 gap areas from report 04 | partly | Covered in some form: caching / `no-store`, env validation, preview bypass, webhooks, idempotency, SEO / Web Vitals, CJK fonts. Thin: connection pooling (1 file), observability (1 file) |
| P2-3 | Rollback does not undo migrations; expand-and-contract | done | Present in 3 files; re-check it is a gate item in P3/P4 |
| P2-4 | Third-party skill supply chain; retro base rot | accept | Adapter cards pin a commit or tag. Retro admission rule: general beyond one project, not turnable into a template/lint/CI check, has a runnable check, no version-specific facts |
| P2-5 | Headless visual checks, CJK fonts, screenshot size | done | `wc-e2e-headless` (fonts, `E2E_BROWSER_PATH`, artifacts not committed) |
| P2-6 | Project skill `.claude/skills/verify/SKILL.md` runs before commits | verify | The CLI treats `verify` as the one project-specific skill name. If it behaves as described, ship it in the template as the local twin of `npm run check` |
| P2-7 | Evals only test routing | accept | Add trigger precision/recall (incl. Chinese prompts), gate discipline, pitfall adherence vs baseline, resume accuracy |
| infra | LICENSE, `.gitignore`, repo CI | done | MIT, CI with lint, validate, check-state |

## P3 and the fact table

- Reserved skill names: keep in mind when naming; nothing in the repo collides.
- Vercel Hobby non-commercial and short log retention: **verify** and add to `+commerce` and the
  operate phase; never hard-code the numbers.
- CVE numbers and version claims in the review are not checked here; the repo's rule of not
  hard-coding them stands.
- Drive guide errata: the user decided "only on request"; the review suggests writing them now.
  `docs/research/04-drive-pitfall-guide.md` §3.4 already lists them.

## Where the review and the narrowing proposal agree

Single plugin, no module machinery; enforcement in templates and CI; day-2 modes; a short
judgement-only checklist; dogfood early instead of polishing on paper. The review adds three
things the proposal missed: the branch-protection gap, agent neutrality, and user-language
project documents.
