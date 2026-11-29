# Pitfall base

Structured lessons the core loads by category × phase × stack. Entry format and
ID rules: [`CONTRIBUTING.md`](../../../../../../CONTRIBUTING.md#pitfall-entries).

| File | Covers | Entries | P0 | P1 | P2 | P3 | Machine |
|---|---|---|---|---|---|---|---|
| [`frontend.md`](frontend.md) | Pages, components, states, layout, accessibility, client-side safety, performance. | 47 | 1 | 14 | 26 | 6 | 0 |
| [`backend-api.md`](backend-api.md) | Route handlers and APIs: input limits, errors, caching, SSRF, rate limits, idempotency. | 24 | 8 | 12 | 4 | 0 | 0 |
| [`auth-security.md`](auth-security.md) | Authentication, sessions and cookies, access gates, secrets, headers, CSRF and redirects. | 32 | 13 | 15 | 4 | 0 | 3 |
| [`data-contract.md`](data-contract.md) | Schemas, validation, data integrity, append-only records, migrations, row-level security, storage. | 39 | 8 | 18 | 13 | 0 | 2 |
| [`ai-integration.md`](ai-integration.md) | Model calls, streaming, prompt injection, cost and limits, evaluation, keys. | 25 | 4 | 16 | 5 | 0 | 0 |
| [`ci-testing.md`](ci-testing.md) | CI parity with local checks, test layers, e2e in headless containers, secret scanning. | 32 | 3 | 21 | 7 | 1 | 1 |
| [`deploy.md`](deploy.md) | Previews, env vars, domains, rollback, monitoring, platform configuration. | 25 | 6 | 11 | 8 | 0 | 2 |
| [`remote-workflow.md`](remote-workflow.md) | Agents working on GitHub from cloud containers: pushing, branches, PRs, sessions, plugins. | 29 | 7 | 12 | 10 | 0 | 1 |
| [`docs-process.md`](docs-process.md) | Specs, state files, agent instructions, review ledgers, retros. | 16 | 0 | 2 | 11 | 3 | 0 |
| [`json-in-git.md`](json-in-git.md) | Data stored as JSON in git: validation, append-only checks, writers, tokens (IDs `WCM-JIG`). | 21 | 6 | 10 | 5 | 0 | 1 |
| [`e2e-headless.md`](e2e-headless.md) | Headless e2e in cloud containers and CI (IDs `WCM-E2E`). | 22 | 2 | 10 | 9 | 1 | 1 |
| **Total** | | **312** | 58 | 141 | 102 | 11 | 11 |

"Machine" counts entries whose check is `ci:`, `test:` or `grep:`.

## Check kinds

The `check` field may start with its kind:

| Kind | Meaning | Who runs it |
|---|---|---|
| `ci: <step name>` | A named step in the project CI template (`assets/templates/*.yml.tmpl`) | CI |
| `test: <path>` | A test shipped in `assets/templates/` | CI |
| `grep: <id>[, <id>…]` | A check in `scripts/wc-check.mjs` (`--list` shows the IDs) | CI, via the `Project checks (wc-check)` step |
| `review: …` | The reviewer agent judges | reviewer |
| `owner: …` | The owner judges on the preview | owner |

No prefix counts as `review:` until the M4b rewrite. A note may follow the reference after
`; `. Lint rejects unknown kinds and, for core entries, a step, test or wc-check ID that does
not exist.

## Query

From the project root:

```bash
node .agents/skills/web-coding/scripts/pitfalls.mjs query --category data-app --phase P1b --stack nextjs,json-in-git .web-coding
```

- **Machine-checked entries are left out** (`ci`, `test`, `grep`): CI enforces them.
  `--include-machine` prints them too.
- **Budget:** at most 15 entries (`--limit <n>`), chosen by severity, then round-robin across
  topic files so one topic cannot fill the list. When entries are left out, the output ends
  with `(+N omitted; run with --all)`. `--all` removes the budget; use it for strict-zone
  changes when entries were omitted.
- **`--files <paths>`** (comma-separated changed paths, e.g. from `git diff --name-only`)
  weights topics that match the paths (for example `middleware.ts` or `auth/` →
  `auth-security`, `migrations/` → `data-contract` and `deploy`, `.github/workflows/` →
  `ci-testing`; the full mapping is in `--help`) and entries whose text names a changed file.
- **Phases:** `P1` matches `P1`, `P1a` and `P1b`; `P1a` or `P1b` also match entries written
  for `P1`. `any` on an axis matches everything; `data-app/personal-system` matches the
  category `data-app`.
- `--severity P0,P1` narrows, `--format full` prints whole entries, `--format json` prints
  one JSON object (the omitted line is in its `omittedNote` field).

## Lint

```bash
node .agents/skills/web-coding/scripts/pitfalls.mjs lint             # core base
node .agents/skills/web-coding/scripts/pitfalls.mjs lint .web-coding # a project's local entries
```

## Sources

Atlas history, audit ledger and patches; the user's guide *Next.js full-stack security and
reliability checklist* (with its errata corrected); the research reports in `docs/research/`;
the user's research documents WCS-01 to WCS-03; `docs/m0-findings.md`. Each entry names its
sources in its `source` field.
