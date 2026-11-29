# Contributing and conventions

These conventions bind every file in this repository: the `web-coding` plugin and anything sent upstream from a project's `.web-coding/pitfalls.local.md`.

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
| `references/phases/p<N>-<name>.md` | `p0-define`, `p1a-explore`, `p1b-frontend`, `p2-backend`, `p3-database`, `p4-launch`, `p5-operate` | ≤ 300 lines |
| `references/pitfalls/<topic>.md` | Pitfall entries, format below | no limit; grep-friendly |
| `references/profiles/<profile>.md` | `cloud`, `local` execution profiles | ≤ 200 lines |
| `references/json-in-git/`, `references/e2e/` | Golden-path topics (storage in git, headless e2e) | ≤ 300 lines per file |
| `references/review-kit.md` | Audit ledger method | ≤ 200 lines |
| `agents/` (plugin root) | Plugin subagents, e.g. the reviewer | — |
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

  `json-in-git.md` and `e2e-headless.md` keep their earlier IDs `WCM-JIG-<NNN>` and
  `WCM-E2E-<NNN>` (former modules; IDs are never renumbered). Project-local entries use
  `WCL-<NNN>`.
- **applies**: `any`, or a comma-separated list of category presets (`showcase`, `content`,
  `utility`, `data-app`, `ai-app`, the profile `data-app/personal-system`) and traits (`auth`,
  `multi-user`, `user-data`, `ai`, `payments`, `user-content`, `public-seo`). An entry matches
  a project when its category is listed, or when one of the project's traits is listed (the
  category switches on its default traits: showcase/content/utility → `public-seo`, data-app →
  `user-data`, ai-app → `ai`). Prefer traits for new entries: a rule about logins is `auth`,
  not `data-app`. The old modifiers `+commerce` and `+community` are still accepted and map
  to `payments` and `user-content`, `multi-user`, `auth`.
- **phase**: comma-separated from `P0`, `P1a`, `P1b`, `P2`, `P3`, `P4`, `P5`, or `any`. `P1`
  (the name before the split) is still accepted and matches both `P1a` and `P1b`.
- **stack**: `any`, or comma-separated stack names without a `stack:` prefix. The golden path
  uses `nextjs`, `json-in-git`, `supabase`, `vercel`, `github-actions`; names of unsupported
  stacks (`astro`, `vite-react`, `sqlite`, `d1`, …) stay valid on older entries.
- **severity**: `P0` (security, data loss, or site down) · `P1` (wrong behaviour users will hit)
  · `P2` (quality, maintainability) · `P3` (polish).
- **check**: something a person, CI or the agent can actually run or look at. Prefer a command,
  a test case or a named CI step over "review carefully". It may start with its kind:
  - `ci: <step name>` — a named step in the project CI template (`assets/templates/*.yml.tmpl`);
  - `test: <path>` — a test shipped in `assets/templates/`;
  - `grep: <id>[, <id>…]` — a check in `scripts/wc-check.mjs` (`--list` shows the IDs);
  - `review: …` — the reviewer judges; `owner: …` — the owner judges on the preview.

  No prefix counts as `review:` for now. A note may follow the reference after `; `. Lint
  rejects any other `<word>:` prefix and, for core entries, a step, test or wc-check ID that
  does not exist. Use `ci`, `test` or `grep` only when the template or `wc-check` really
  implements the check: phase queries leave these entries out, because CI enforces them.
- **source**: where the lesson came from. `Atlas <commit|audit id|patch>`, `user guide <id>`,
  `research <report>`, `project <site> <id>` (a lesson from a site built with this skill, e.g. `project reality-rift D-11`), `WCS-0N <section>`, or a public URL. Several sources joined by ` · `.

The heading line may be followed by at most one short paragraph of context after the six
fields. No other structure inside an entry.

## Phase files

Files: `p0-define`, `p1a-explore`, `p1b-frontend`, `p2-backend`, `p3-database`,
`p4-launch` (P5 operate is a short section at the end of `p4-launch`). Each phase file has
these sections, in order:

1. `## Purpose` — one paragraph.
2. `## Inputs` — what must exist before starting.
3. `## Steps` — numbered, imperative.
4. `## Outputs` — files and artefacts produced.
5. `## Pitfalls to load` — the query and the topic files that matter most.
6. `## Category notes` — how each category and trait trims or reorders this phase.
7. `## Gate` — a checklist; every item has an ID and says who verifies it:

   ```markdown
   - [ ] **G-P1B-03** (owner, preview) You clicked through the preview on your phone and on a computer: each page does what you asked for.
   - [ ] **G-P1B-04** (CI) The smoke e2e passes at phone and desktop widths against the built site.
   - [ ] **G-P3-10** (reviewer, one-way) No destructive migration in the same PR as the code that stops using the old shape.
   ```

   Verifiers: `CI` (passes on the PR or it is not done), `reviewer` (the read-only
   reviewer agent, on the checklist and a diff file), `owner` (product questions only, in
   plain words: does it do what I want, does it look and feel right on phone and desktop on
   the preview). Combinations are allowed. The builder never verifies an item, so there is
   no `agent` verifier. `preview` marks items checked on the preview URL. `one-way` marks
   one-way doors (schema with real data, auth, URL structure, domain, payments, destructive
   migrations, secrets handling); they are strict.
8. `## ID changes from earlier versions` — a short old → new table whenever an ID or a
   verifier changed, so earlier projects can migrate.

Gate IDs: `G-P0-NN`, `G-P1A-NN`, `G-P1B-NN`, `G-P2-NN`, `G-P3-NN`, `G-P4-NN`; category or
topic items add a tag (`G-P1B-SHOW-01`, `G-P3-JIG-01`). IDs only grow and are never reused.

## Project state file

A project's `.web-coding/state.md` starts with YAML frontmatter that `scripts/check-state`
parses (string values, no nesting):

```yaml
---
web-coding-state: "1"
plugin-version: "0.2.0"
category: data-app
profile: personal-system
traits: "user-data, auth"
persistence: L1
phase: P1b
execution: cloud
stack: "nextjs, json-in-git, vercel"
contract-version: "0"
updated: "2026-11-29"
---
```

- `plugin-version`: the `web-coding-version` in the skill's `SKILL.md` frontmatter.
- `traits`: comma-separated from `auth`, `multi-user`, `user-data`, `ai`, `payments`,
  `user-content`, `public-seo`. `modifiers` is deprecated (`+commerce` → `payments`,
  `+community` → `user-content`).
- `phase`: `P0`, `P1a`, `P1b`, `P2`, `P2-spike`, `P3`, `P4`, `P5`.

Body sections: `## Routing decision`, `## Gate progress` (gate IDs with `[x]`, `[-]` or
`[ ]`, and who verified each), `## Decisions` (dated log), `## Open questions`.

## Optional helpers

There is no module system. A helper skill from another plugin is referenced by its fully
qualified `plugin:skill` name in an adapter card under `references/adapters/` (when to use
it, what to ignore, the inline fallback, pinned commit or tag, licence, review date).

## Commits

One topic per commit. Never commit secrets or `.env*` files other than `.env.example`.
