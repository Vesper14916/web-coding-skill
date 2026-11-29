# Web Coding Skill — Plan v0.2

Status: M0–M2 done; M3 routing evals done. Drafted 2026-11-29 in the session that also maintains
[Personal-scientific-research-Atlas](https://github.com/Vesper14916/Personal-scientific-research-Atlas)
("Atlas"). Building continues in a new session whose primary repository is this one.

Research behind this plan lives in [`docs/research/`](docs/research/) (four reports, in Chinese).

---

## 1. What this is

A **core** for building websites with AI coding agents, plus **modules** that anyone can add,
like building blocks.

- The core decides *what kind of site* this is, *which phases* it needs, *what must be true*
  before each phase ends, and *which pitfalls* apply right now.
- Modules supply the specialised know-how for one slot: a frontend stack, a database, a deploy
  target, a review style. Mine, yours, or existing community skills.
- The headline feature is the **pitfall and review knowledge base**: every mistake made while
  building Atlas, and every rule from the user's review checklists, captured as structured,
  checkable entries that apply to the next project automatically, and that grow after each one.

Nothing existing does all of this. Prior art covers pieces (see section 10): routing by site type
(skillux-hub/web-builder), phased checklists (damont/build, spec-kit), visual quality
(anthropics/skills frontend-design), stack rules (Vercel, Supabase skills). None combines
type routing, phased gates, a reusable pitfall base and a GitHub-first workflow, and none is
built to be extended.

## 2. Principles

1. **Route before you build.** The category decides the stack, the phases and the gates.
2. **Contract first, UI disposable.** In Atlas the UI and AI features changed many times; the
   data contract, layering and checks never did. Lock those first.
3. **GitHub is the source of truth.** Work is done when it is pushed and CI is green, wherever
   the agent runs.
4. **Cloud by default, local supported.** Rules that differ live in execution profiles
   (section 7); nothing in the core assumes one machine.
5. **Gates, not vibes.** Every phase ends on criteria that CI, a preview URL or the user can check.
6. **Pitfalls are data.** Tagged by category, phase and stack; loaded when relevant; extended
   after every project.
7. **Compose, don't copy.** Call existing skills through the module registry; ship a short
   built-in fallback for when they are not installed.
8. **Don't harden what nobody has used.** Deep hardening waits until the user has confirmed the
   feature on a preview.

## 3. Architecture: core + modules

### 3.1 Core responsibilities

| Responsibility | What it does |
|---|---|
| State detection | Reads the repo: new project or continuing? Reads `.web-coding/state.md` for the current phase. |
| Routing | Asks up to five questions, picks a category and persistence level, writes the decision down. |
| Phase engine | Walks P0 → P4 for the category, trimming phases the category does not need. |
| Gates | Turns each phase's exit criteria into a checklist the user ticks on the preview. |
| Pitfall lookup | Loads the pitfall entries matching category × phase × stack before work starts and again before each PR. |
| Review kit | Templates for a prioritised audit ledger (P0–P3, batches, errata), as used for Atlas's 81-item audit. |
| Retro loop | At the end of a phase or after a fix, proposes new pitfall entries from what went wrong. |
| Module resolution | Finds which module serves each slot and invokes it, or falls back to the core's built-in guide. |

### 3.2 Slots

A slot is a place in the process a module can fill.

- `phase:P0` … `phase:P4`: guidance for a whole phase (e.g. a spec-writing style).
- `stack:<name>`: a framework or service (`stack:nextjs`, `stack:astro`, `stack:supabase`,
  `stack:json-in-git`, `stack:vercel`).
- `concern:<name>`: a cross-cutting topic (`concern:visual-design`, `concern:a11y`,
  `concern:security`, `concern:e2e-testing`, `concern:ai-streaming`).
- `pitfalls:<pack>`: an extra pitfall pack (e.g. a team's own lessons).

### 3.3 How a module plugs in

A module is an ordinary Agent Skill. To be picked up by the core it needs two things:

1. **Metadata in its `SKILL.md` frontmatter** (the Agent Skills spec allows a `metadata` map):

   ```yaml
   ---
   name: wc-db-supabase
   description: Use when a web-coding project's database phase targets Supabase ...
   metadata:
     web-coding-module: "1"
     web-coding-slots: "stack:supabase, phase:P3"
     web-coding-categories: "data-app, ai-app"
   ---
   ```

2. **An entry in the project's `.web-coding/modules.json`**, so selection is explicit and
   reproducible across sessions (an agent cannot reliably inspect other plugins' metadata):

   ```json
   {
     "modules": [
       { "skill": "wc-db-supabase:wc-db-supabase", "slots": ["stack:supabase", "phase:P3"] },
       { "skill": "frontend-design:frontend-design", "slots": ["concern:visual-design"], "source": "anthropics/claude-plugins-official" }
     ]
   }
   ```

Resolution order for each slot: project `modules.json` → core `registry/known-modules.json`
(first-party and vetted community skills, suggested during P0) → core built-in fallback.
The core's `init` step writes `modules.json` from the routing decision; the user or another
developer edits it to swap blocks.

Modules may ship their own pitfall entries in the same format (section 6.2). The core merges
them with its own.

### 3.4 Distribution

- This repo is a Claude Code **plugin marketplace**: `.claude-plugin/marketplace.json` lists the
  core plugin and first-party modules.
- A project enables it in its committed `.claude/settings.json` (so cloud sessions get it too).
- Third-party modules are their own plugins or plain skills; adding them = install + one line in
  `modules.json`.
- **M0 result** ([`docs/m0-findings.md`](docs/m0-findings.md)): a committed `.claude/settings.json`
  does *not* auto-install plugins in a fresh cloud session. The project template therefore ships
  a **SessionStart hook** that, in cloud sessions only, adds this marketplace and installs the
  core and the modules in `modules.json`; `settings.json` keeps the declarations for local use.
  Fallbacks: claude.ai plugin sync, or a vendored copy in `.claude/skills/`.
  `metadata` in frontmatter is accepted; cross-plugin invocation works; `modules.json` uses
  fully qualified `plugin:skill` names.

## 4. Routing

The deciding question: **where does the data live, and who writes it?**

| Category | Typical sites | Default stack | Phases |
|---|---|---|---|
| **showcase** | Homepage, portfolio, landing page, visual experiment | Astro, static | P0 (light) → P1 → P4 |
| **content** | Blog, docs, academic page, knowledge base | Astro Content Collections | P0 (content schema) → P1 → P4 |
| **utility** | Calculator, converter, single-page tool | Vite + React, browser storage | P0 → P1 (+ logic unit tests) → P4 |
| **data-app** ⭐ | Dashboard, personal system (Atlas-type), CRUD | Next.js + zod contract; storage steps up as needed: JSON-in-git → SQLite/D1 → Supabase | P0 → P1 → P2 → P3 → P4 |
| **ai-app** | Chat, document Q&A, generation tool | Next.js, keys server-side only | P0 → P2-spike → P1 → P2 → P3 → P4 |

Modifiers: `+commerce` (hosted checkout; not on GitHub Pages), `+community` (forces data-app with
multi-user auth and RLS).

Persistence levels (recorded with the category): L0 none · L1 content in git · L2 visitor's
browser · L3 single-user server database · L4 multi-user with row-level security.

Routing questions, asked in order, at most five:

1. Do visitors save anything?
2. Who writes the content, and how often does it change?
3. Are visitors there to read or to use something?
4. Do they log in, and do different people see different things?
5. Does it call AI or take payments?

When unsure, start at the lower category and upgrade later (showcase → content → utility →
data-app). Upgrades are a documented path, not a rewrite.

**First category built in depth: data-app, single-user personal-system profile**, distilled from
Atlas (four layers, zod contract, JSON-in-git with build-time validation, append-only checks,
access gate).

## 5. Phases and gates

The user's order is frontend → backend → database. A short define phase goes first so the
contract exists before any UI.

| Phase | Output | Gate (all true before moving on) |
|---|---|---|
| **P0 Define** | `SPEC.md` (goal, pages, acceptance criteria, non-goals), one-page data model, contract (zod types + fixtures), routing decision, `modules.json` | User confirmed each acceptance criterion; CI skeleton green on `main` |
| **P1 Frontend** | All pages on fixtures; empty, loading and error states; phone layout | User clicked through the preview on phone and desktop; smoke e2e passes; contract frozen at v1 |
| **P2 Backend** | API built to the contract; auth; env vars | Contract tests pass (same fixtures feed UI and API); preview env vars set, redeployed, exercised on the preview |
| **P3 Database** | Migrations in repo; seed; access policies + tests | Rebuilds from zero; preview never touches production data; policies tested as anonymous and as another user |
| **P4 Launch** | Domain, monitoring, README, data export, retro | Production smoke test; rollback written down; retro entries added to the pitfall base |

Reorders: data-model-first when the data already exists or the database is the source of truth;
backend spike first for ai-app or third-party-API-heavy sites.

## 6. Pitfall and review knowledge base (headline)

### 6.1 Sources

- Atlas: 82 lessons from its history, audit ledger (81 items, P0–P3) and patches A–G.
- The user's guide *Next.js 全栈安全与可靠性经验清单* (49 entries, 28-item pre-launch checklist,
  14 rules for AI assistants).
- Remote-workflow research: 16 pitfalls of agent work on GitHub (lost unpushed work, preview env
  vars, CI drift, parallel-session conflicts, …).

Deduplicated, then filed by topic. Version-specific facts (patch numbers, CVE IDs, platform
limits, model names) are written as "check current docs", never hard-coded.

Errata found in the user's guide, corrected in the skill (the original document is left as is):

1. `rg -L` is `--follow`, not "files without match": those checks can never fail. Use
   `rg --files-without-match`.
2. `**` does not recurse in a plain shell glob.
3. A `__Host-` cookie with `secure: false` is rejected by browsers in development.
4. The body-size example still reads the whole body when `Content-Length` is missing or forged.

### 6.2 Entry format

One entry per rule, fixed fields, so humans read it and a lint script can check it:

```markdown
### WC-SEC-007 · Redirect target accepts backslash paths
- applies: data-app, ai-app · phase: P2 · stack: any · severity: P0
- symptom: `/\evil.com` passes `safeNext` and redirects off-site
- cause: prefix check on the raw string
- rule: Reject backslashes and control characters in `next`, then resolve against a fixed base and compare origins.
- check: unit test with `/\evil.com`, `/\t/evil.com`, `//evil.com`
- source: Atlas audit BE-01 · user guide a7
```

Topic files: `frontend`, `backend-api`, `auth-security`, `data-contract`, `ai-integration`,
`ci-testing`, `deploy`, `remote-workflow`, `docs-process`.

### 6.3 How it is used

- **Phase entry:** load the entries for this category × phase × stack as a checklist.
- **Before each PR:** self-check against the same entries; list them in the PR description.
- **Review kit:** an audit ledger template (ID, severity, location, batch, erratum, commit) for
  full-stack reviews, as used for Atlas.
- **Retro loop:** after a fix or at P4, propose new entries; they go to the project's
  `.web-coding/pitfalls.local.md` first and can be sent upstream to this repo by PR.

## 7. Execution profiles

| Concern | cloud (default) | local |
|---|---|---|
| Done means | Pushed, verified with `git ls-remote`, CI green | Same |
| Seeing the site | Vercel preview URL per PR | `localhost`, then the preview before merge |
| Secrets | Network secrets / platform dashboard; only `.env.example` committed | `.env.local` (git-ignored); same `.env.example` |
| Network | Allowlist may block hosts (vercel.com, supabase.com); list needed hosts at P0 | Usually open |
| Losing work | Container can be reclaimed: push after every task | Less risk; same push habit |
| GitHub CLI | `gh pr` / `gh issue` may be blocked; use REST or GitHub tools | Normal `gh` |
| Setup | Environment setup script + SessionStart hook | `npm ci` |

The core detects the profile (`CLAUDE_CODE_REMOTE`) and loads the matching reference.

Shared hard rules: one branch = one PR = one job · PR title carries the phase (`P1:`) · CI runs
exactly the agent's `npm run check` · `npm ci` with `.nvmrc` · `main` protected (CI required, no
force push) · PR description lists commands run, results, preview URL · after merges or
deletions, grep for references to removed code.

## 8. Repository layout

```
web-coding-skill/
├─ .claude-plugin/
│  └─ marketplace.json            core + first-party modules
├─ plugins/
│  ├─ web-coding/                 the core plugin
│  │  ├─ .claude-plugin/plugin.json
│  │  └─ skills/web-coding/
│  │     ├─ SKILL.md              ≤ 500 lines: state → route → phase table → hard rules → load index
│  │     ├─ references/
│  │     │  ├─ categories/        showcase, content, utility, data-app, ai-app
│  │     │  ├─ phases/            p0-define … p4-launch, each ending in its gate checklist
│  │     │  ├─ pitfalls/          topic files, entries in the 6.2 format
│  │     │  ├─ profiles/          cloud.md, local.md
│  │     │  ├─ modules.md         slot list, module contract, resolution order
│  │     │  └─ review-kit.md
│  │     ├─ registry/known-modules.json
│  │     ├─ assets/templates/     AGENTS.md, CLAUDE.md, state.md, SPEC.md, modules.json,
│  │     │                        ci.yml, .nvmrc, .env.example, PR template, audit ledger
│  │     └─ scripts/              lint-pitfalls, check-state (each with --help)
│  └─ wc-data-json-in-git/        first module: Atlas's storage pattern
├─ evals/routing-cases.json       15–20 "site description → expected category"
├─ docs/research/                 the four research reports
├─ PLAN.md
└─ README.md
```

## 9. Milestones

- **M0 · Verify (short). Done 2026-11-29, see `docs/m0-findings.md`.** Marketplace install from this private repo in a cloud session;
  `metadata` keys accepted; cross-plugin skill invocation; `skills-ref validate` available.
  Adjust section 3 if anything fails.
- **M1 · Core + data-app.** Marketplace and plugin skeleton; `SKILL.md`; module contract and
  `modules.json`; data-app category; P0–P4 phases; cloud profile; merged pitfall base with lint
  script; templates; the first module `wc-data-json-in-git`. Parallel work: pitfall merge ·
  phase files · templates and scripts.
- **M2 · Breadth.** Other four categories; local profile; review kit; registry of external
  skills (frontend-design, webapp-testing adapted for headless cloud, superpowers, Vercel,
  Supabase) with fallbacks.
- **M3 · Prove it.** Routing evals with skill-creator; retro loop; build one real new site with
  it and feed the lessons back.

## 10. Prior art and reuse

| Source | Verdict | Use |
|---|---|---|
| anthropics/skills `frontend-design` | Reuse as module | `concern:visual-design` for showcase / content |
| anthropics/skills `webapp-testing` | Adapt | Headless e2e in cloud containers |
| anthropics/skills `skill-creator` | Reuse | Evals for this skill |
| obra/superpowers (brainstorming, writing-plans, TDD, subagent-driven-development) | Reuse as modules | `phase:P0`, implementation discipline |
| vercel-labs/agent-skills | Reuse as modules | `stack:nextjs`, `stack:vercel` |
| supabase/agent-skills | Reuse as modules | `stack:supabase`, `phase:P3` |
| github/spec-kit | Borrow ideas | Constitution, vertical slices, contract → tests → code |
| BMAD-METHOD | Borrow ideas | Route by scale; readiness check before build |
| skillux-hub/web-builder | Borrow structure | Best type routing found (11 types by main user flow) |
| damont/build | Borrow pattern only (no license) | Checklist per phase; infer progress from repo state |
| gamedev router skill | Borrow writing style | How to write a routing `SKILL.md` |
| Taskmaster | Ignore | Commons Clause licence |

Unverified (blocked by the research session's network): Kiro docs, official Claude Code on the
web docs pages, Vercel's own pages.

## 11. Decisions (confirmed with the user 2026-11-29)

1. Personal system is **a profile inside data-app**, not its own category.
2. External skills are **referenced by fully qualified name with a built-in fallback**; no vendored copies.
3. Module manifest: **frontmatter `metadata` (string values) + project `.web-coding/modules.json`**.
   No per-module sidecar file for now.
4. Pitfall base: **Markdown with fixed fields**, checked by `scripts/pitfalls.mjs lint`.
5. A separate errata list for the user's Drive guide is written **only on request**.
6. Repository visibility: **private until the user decides to release** (revised 2026-11-29;
   was "public before M3"). Projects add this repo as a second repository on the cloud session.
7. M1 is built by **parallel agents** (pitfall base · phases and categories · templates, scripts
   and the first module), merged and reviewed by the lead session.

Extra source material: the user's Gemini research documents WCS-01 to WCS-05 in Google Drive
(negative and pre-launch checklists; Next.js/Vercel/Supabase gaps; agent failure modes and cloud
workflow; pluggable skill architecture; data apps and personal systems). Read-only.

## 12. Notes for the build session

- Chat with the user in Chinese; all repository content in English.
- Environment: if research needs vercel.com or supabase.com docs, they must be allowed in the
  environment's network settings.
- The user's Drive guide is read-only source material; do not edit it.
