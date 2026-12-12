# Pitfall base

Structured engineering lessons loaded by category × traits × phase × stack via
`scripts/pitfalls.mjs`. Regenerate live counts at any time with
`node .agents/skills/web-coding/scripts/pitfalls.mjs stats`.

## Active pitfall files

| File | Covers | Active | P0 | P1 | P2 | P3 | Machine | Visible |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| [`ai-integration.md`](ai-integration.md) | Model calls, streaming, fallbacks, prompt injection, cost and limits. | 25 | 4 | 16 | 5 | 0 | 0 | 25 |
| [`auth-security.md`](auth-security.md) | Authentication, sessions and cookies, access gates, secrets, headers, CSRF, redirects. | 31 | 13 | 14 | 4 | 0 | 3 | 28 |
| [`backend-api.md`](backend-api.md) | Route handlers, server actions, input limits, errors, caching, SSRF, webhooks. | 24 | 8 | 12 | 4 | 0 | 1 | 23 |
| [`ci-testing.md`](ci-testing.md) | CI parity, workflow hardening, test layers, dependency hygiene, secret scanning. | 34 | 3 | 22 | 8 | 1 | 14 | 20 |
| [`data-contract.md`](data-contract.md) | Schemas, validation, data integrity, append-only records, migrations, RLS, storage. | 38 | 8 | 18 | 12 | 0 | 2 | 36 |
| [`deploy.md`](deploy.md) | Previews, env vars, domains, rollback, monitoring, platform limits. | 25 | 6 | 11 | 8 | 0 | 3 | 22 |
| [`docs-process.md`](docs-process.md) | Specs, documentation drift, audit ledgers, instruction hygiene, commits. | 10 | 0 | 2 | 6 | 2 | 0 | 10 |
| [`e2e-headless.md`](e2e-headless.md) | Headless e2e in cloud containers and CI (IDs `WCM-E2E`). | 22 | 2 | 10 | 9 | 1 | 7 | 15 |
| [`frontend.md`](frontend.md) | Pages, components, states, layout, accessibility, client-side safety, performance, SEO. | 47 | 1 | 14 | 26 | 6 | 0 | 47 |
| [`json-in-git.md`](json-in-git.md) | JSON-in-git storage specifics: Contents/Git Data API, layout, budgets, provenance (IDs `WCM-JIG`). | 5 | 0 | 2 | 3 | 0 | 0 | 5 |
| [`remote-workflow.md`](remote-workflow.md) | Multi-agent GitHub workflows, cloud sessions, branch guards, instruction security. | 25 | 7 | 11 | 7 | 0 | 1 | 24 |
| **Active Total** | | **286** | **52** | **132** | **92** | **10** | **31** | **255** |

- **Machine-checked (`31`)**: `23 grep:`, `5 ci:`, `3 test: template:` — excluded from default `query` (enforced by CI, `wc-check.mjs`, or shipped templates).
- **Query-visible (`255`)**: `141 test:` (project-authored automated tests), `99 review:`, `15 owner:`.
- **Archived (`28` in `archived/*.md`)**: exact duplicates (whose unique details were folded into canonical entries) and pure process restatements.
- **Unsupported (`1` in `unsupported/data-contract.md`)**: `WC-DATA-032` (unsupported stack).
- **Total reserved IDs**: **315** (never reused; enforced globally by `lint`).

## Entry format & ID rules

Every active entry consists of one `###` heading, six single-line bullet fields in exact
order, and at most one short optional paragraph:

```markdown
### WC-<TOPIC>-NNN · Short title
- applies: <categories/traits or any> · phase: <P0..P5 or any> · stack: <stacks or any> · severity: <P0..P3>
- symptom: observable failure mode
- cause: root cause
- rule: concrete engineering rule
- check: <prefix>: <reference or verification spec>
- source: <Atlas | user guide | research | project | WCS-0N | URL>
```

- **ID namespaces**: `WC-<TOPIC>-NNN` (core topics: `FE`, `API`, `SEC`, `DATA`, `AI`, `CI`, `DEP`, `REM`, `DOC`), `WCM-<MODULE>-NNN` (stack/module files such as `WCM-JIG`, `WCM-E2E`), and `WCL-NNN` (project-local `.web-coding/pitfalls.local.md`).
- **Never reuse IDs**: retired entries move to `archived/*.md` or `unsupported/*.md`. `lint` enforces global uniqueness across active + `archived/` + `unsupported/`.

## Check kinds (strict prefix contract)

Every active entry MUST start its `check:` field with one of the canonical prefixes below.
Unprefixed or unknown-prefix `check:` lines fail `pitfalls.mjs lint` with exit code `1`.
Optional notes may follow a machine reference after `; `.

| Prefix / Kind | Meaning | Validated by `lint` | Default `query` |
|---|---|---|---|
| `ci: <step name>` | Workflow step `name:` in `assets/templates/*.yml.tmpl` | Step name exists (core entries) | Machine-excluded |
| `grep: <id>[, <id>…]` | Rule ID(s) in `scripts/wc-check.mjs` (`--list`) | Every ID in `wc-check.mjs` | Machine-excluded |
| `test: template:<relpath>` | Template-shipped test/fixture under `assets/templates/` | Regular file inside `assets/templates/` | Machine-excluded |
| `test: <spec>` | Project-authored automated test (`unit`, `route`, `schema`, `e2e`, `axe`, `Lighthouse`) | Non-empty spec | **Visible** |
| `review: <spec>` | Code, config, diff, or CLI check verified by fresh-context reviewer | Non-empty spec | **Visible** |
| `owner: <spec>` | Hosting dashboard, DNS, billing, or preview check verified by owner | Non-empty spec | **Visible** |

## Query

From the project root:

```bash
node .agents/skills/web-coding/scripts/pitfalls.mjs query --category data-app --phase P1b --stack nextjs,json-in-git .web-coding
```

- **Machine-checked entries are excluded by default** (`ci`, `grep`, `test-template`); project-authored `test:`, `review:`, and `owner:` entries stay visible. Pass `--include-machine` to print everything.
- **`--kind <kinds>`**: comma-separated filter over `ci`, `grep`, `test-template`, `test`, `review`, `owner` (for example `--kind test,review`). Explicitly naming a machine kind (`--kind ci,grep`) shows it without needing `--include-machine`; `--kind test` shows project-authored tests (add `--include-machine` to also include `test-template`).
- **Budget**: at most 15 entries (`--limit <n>`), chosen by severity, then round-robin across topic files so one topic cannot fill the list. When entries are left out, the output ends with `(+N omitted; run with --all)`.
- **`--files <paths>`**: comma-separated changed paths (e.g. from `git diff --name-only`) weights matching topics (including `AGENTS.md`, `CLAUDE.md`, `.agents/`, `.claude/`, `.cursor/`, `.cursorrules`, `.web-coding/` → `remote-workflow`, `docs-process`; full mapping in `--help`) and entries whose text names a changed file.
- **Phases**: `P1` matches `P1`, `P1a`, and `P1b`; `P1a` or `P1b` also match `P1`. `any` matches everything.
- **Formats**: `--format list` (default), `--format full`, or `--format json` (each entry includes `checkKind` and `machineChecked`).

## Lint & stats

```bash
node .agents/skills/web-coding/scripts/pitfalls.mjs lint             # core base + global ID uniqueness
node .agents/skills/web-coding/scripts/pitfalls.mjs lint .web-coding # a project's local entries
node .agents/skills/web-coding/scripts/pitfalls.mjs stats            # per-file, severity, kind & retired counts
node .agents/skills/web-coding/scripts/pitfalls.mjs stats --json     # machine-readable stats JSON
```

## Archived & unsupported directories

- **`archived/*.md`**: holds superseded duplicates (unique details already folded into canonical active entries) and pure process restatements. Excluded from `query`; scanned by `lint` and `stats` to reserve IDs permanently.
- **`unsupported/*.md`**: holds lessons for stacks outside the supported baseline (`WC-DATA-032`). Excluded from `query`; scanned by `lint` and `stats` for ID reservation.

## Sources

Atlas history, audit ledger and patches; *Next.js full-stack security and reliability
checklist* (with errata corrected); repository research notes and project dogfood logs.
Each entry names its exact sources in its `source` field.
