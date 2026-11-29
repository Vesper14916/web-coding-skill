# Pitfall base

Structured lessons the core loads by category × phase × stack. Entry format and
ID rules: [`CONTRIBUTING.md`](../../../../../../CONTRIBUTING.md#pitfall-entries).

| File | Covers | Entries | P0 | P1 | P2 | P3 |
|---|---|---|---|---|---|---|
| [`frontend.md`](frontend.md) | Pages, components, states, layout, accessibility, client-side safety, performance. | 47 | 1 | 14 | 26 | 6 |
| [`backend-api.md`](backend-api.md) | Route handlers and APIs: input limits, errors, caching, SSRF, rate limits, idempotency. | 24 | 8 | 12 | 4 | 0 |
| [`auth-security.md`](auth-security.md) | Authentication, sessions and cookies, access gates, secrets, headers, CSRF and redirects. | 32 | 13 | 15 | 4 | 0 |
| [`data-contract.md`](data-contract.md) | Schemas, validation, data integrity, append-only records, migrations, row-level security, storage. | 39 | 8 | 18 | 13 | 0 |
| [`ai-integration.md`](ai-integration.md) | Model calls, streaming, prompt injection, cost and limits, evaluation, keys. | 25 | 4 | 16 | 5 | 0 |
| [`ci-testing.md`](ci-testing.md) | CI parity with local checks, test layers, e2e in headless containers, secret scanning. | 32 | 3 | 21 | 7 | 1 |
| [`deploy.md`](deploy.md) | Previews, env vars, domains, rollback, monitoring, platform configuration. | 25 | 6 | 11 | 8 | 0 |
| [`remote-workflow.md`](remote-workflow.md) | Agents working on GitHub from cloud containers: pushing, branches, PRs, sessions, plugins. | 29 | 7 | 12 | 10 | 0 |
| [`docs-process.md`](docs-process.md) | Specs, state files, agent instructions, review ledgers, retros. | 16 | 0 | 2 | 11 | 3 |
| **Total** | | **269** | 50 | 121 | 88 | 10 |

## Query

From the project root (`<skill>` is this skill's directory):

```bash
node <skill>/scripts/pitfalls.mjs query --category data-app --phase P1 --stack nextjs,json-in-git .web-coding
```

Add `--severity P0,P1` to narrow, `--format full` to print whole entries, and each active
module's `references/` directory to include its entries. `any` on an axis matches everything;
`data-app/personal-system` matches the category `data-app`.

## Lint

```bash
node <skill>/scripts/pitfalls.mjs lint            # core base
node <skill>/scripts/pitfalls.mjs lint .web-coding # a project's local entries
```

## Sources

Atlas history, audit ledger and patches; the user's guide *Next.js full-stack security and
reliability checklist* (with its errata corrected); the research reports in `docs/research/`;
the user's research documents WCS-01 to WCS-03; `docs/m0-findings.md`. Each entry names its
sources in its `source` field.

