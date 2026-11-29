# Contributing and conventions

These conventions bind every file in this repository: the core plugin, first-party modules,
and anything sent upstream from a project's `.web-coding/pitfalls.local.md`.

## Language and style

- Repository content is in English. Plain, direct sentences; imperative mood for rules.
- No hard-coded version-specific facts (patch numbers, CVE IDs, platform limits, pricing,
  model names). Write the stable rule and add "check current docs for <thing>".
- Markdown only, no HTML. Relative links, one level deep from the file that links.

## Core skill layout

All paths below are relative to `plugins/web-coding/skills/web-coding/`.

| Path | Content | Size limit |
|---|---|---|
| `SKILL.md` | Entry point: state → route → phase table → hard rules → load index | ≤ 500 lines |
| `references/categories/<category>.md` | One file per category (`showcase`, `content`, `utility`, `data-app`, `ai-app`) | ≤ 300 lines |
| `references/phases/p<N>-<name>.md` | `p0-define`, `p1-frontend`, `p2-backend`, `p3-database`, `p4-launch` | ≤ 300 lines |
| `references/pitfalls/<topic>.md` | Pitfall entries, format below | no limit; grep-friendly |
| `references/profiles/<profile>.md` | `cloud`, `local` execution profiles | ≤ 200 lines |
| `references/modules.md` | Slots, module contract, resolution order | ≤ 200 lines |
| `references/review-kit.md` | Audit ledger method | ≤ 200 lines |
| `registry/known-modules.json` | Vetted modules suggested during P0 | — |
| `assets/templates/` | Files copied into a new project | — |
| `scripts/` | `pitfalls.mjs` (`lint`, `query`), `check-state.mjs`; each supports `--help`, no interactive prompts, no dependencies beyond Node ≥ 20 or Python ≥ 3.11 standard library | — |

## Pitfall entries

One topic file per area. Each entry starts with a level-3 heading and has exactly these six
bullet fields, in this order, each on one line:

```markdown
### WC-SEC-007 · Redirect target accepts backslash paths
- applies: data-app, ai-app · phase: P2 · stack: any · severity: P0
- symptom: `/\evil.com` passes `safeNext` and redirects off-site
- cause: prefix check on the raw string
- rule: Reject backslashes and control characters in `next`, then resolve against a fixed base and compare origins.
- check: unit test with `/\evil.com`, `/\t/evil.com`, `//evil.com`
- source: Atlas audit BE-01 · user guide a7
```

Field rules (enforced by `scripts/pitfalls.mjs lint`):

- **ID** `WC-<TOPIC>-<NNN>`, three digits, unique, never reused after deletion. Topic prefixes:

  | File | Prefix |
  |---|---|
  | `frontend.md` | `FE` |
  | `backend-api.md` | `API` |
  | `auth-security.md` | `SEC` |
  | `data-contract.md` | `DATA` |
  | `ai-integration.md` | `AI` |
  | `ci-testing.md` | `CI` |
  | `deploy.md` | `DEP` |
  | `remote-workflow.md` | `REM` |
  | `docs-process.md` | `DOC` |

  Modules use their own prefix: `WCM-<MODULE>-<NNN>` (e.g. `WCM-JIG-001`). Project-local
  entries use `WCL-<NNN>`.
- **applies**: `any`, or a comma-separated list of `showcase`, `content`, `utility`, `data-app`,
  `ai-app`, optionally with modifiers `+commerce`, `+community`, or the profile
  `data-app/personal-system`.
- **phase**: comma-separated from `P0`…`P4`, or `any`.
- **stack**: `any`, or comma-separated slot names without the `stack:` prefix
  (`nextjs`, `astro`, `vite-react`, `supabase`, `json-in-git`, `sqlite`, `d1`, `vercel`, …).
- **severity**: `P0` (security, data loss, or site down) · `P1` (wrong behaviour users will hit)
  · `P2` (quality, maintainability) · `P3` (polish).
- **check**: something a person, CI or the agent can actually run or look at. Prefer a command,
  a test case or a named CI step over "review carefully".
- **source**: where the lesson came from. `Atlas <commit|audit id|patch>`, `user guide <id>`,
  `research <report>`, `WCS-0N <section>`, or a public URL. Several sources joined by ` · `.

The heading line may be followed by at most one short paragraph of context after the six
fields. No other structure inside an entry.

## Phase files

Each phase file has these sections, in order:

1. `## Purpose` — one paragraph.
2. `## Inputs` — what must exist before starting.
3. `## Steps` — numbered, imperative.
4. `## Outputs` — files and artefacts produced.
5. `## Pitfalls to load` — which topic files and filters (category × phase × stack).
6. `## Category notes` — how each category trims or reorders this phase.
7. `## Gate` — a checklist; every item has an ID and says who verifies it:

   ```markdown
   - [ ] **G-P1-03** (user, preview) Every page is usable at 375 px wide.
   - [ ] **G-P1-04** (CI) `npm run check` passes on the PR.
   ```

   Verifiers: `user`, `CI`, `agent`, or a combination. `preview` marks items checked on the
   preview URL.

## Project state file

A project's `.web-coding/state.md` starts with YAML frontmatter that `scripts/check-state`
parses (string values, no nesting):

```yaml
---
web-coding-state: "1"
category: data-app
profile: personal-system
modifiers: ""
persistence: L1
phase: P1
execution: cloud
stack: "nextjs, json-in-git, vercel"
contract-version: "0"
updated: "2026-11-29"
---
```

Body sections: `## Routing decision`, `## Gate progress` (gate IDs with `[x]`), `## Decisions`
(dated log), `## Open questions`.

## Modules

A module is an Agent Skill whose `SKILL.md` frontmatter has only the six spec fields. Extra
data goes in `metadata`, all values quoted strings:

```yaml
metadata:
  web-coding-module: "1"
  web-coding-slots: "stack:json-in-git, phase:P3"
  web-coding-categories: "data-app"
```

Projects select modules in `.web-coding/modules.json` with fully qualified names
(`<plugin>:<skill>`). See `plugins/web-coding/skills/web-coding/references/modules.md`.

## Commits

One topic per commit. Never commit secrets or `.env*` files other than `.env.example`.
