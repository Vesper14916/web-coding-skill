---
name: web-coding
description: Plans and drives a website or web app built by an AI coding agent, from idea to launch. Routes the project into a category (showcase, content, utility, data-app, ai-app), walks it through gated phases (define, frontend, backend, database, launch), loads the matching pitfall checklist before work and before each PR, and hands specialised slots to installed module skills. Use when starting a new site or web app, continuing one that has a .web-coding/ folder, deciding a stack or data storage for a site, preparing a site PR or launch, or running a full-stack review.
license: MIT
metadata:
  web-coding-core: "1"
---

# Web Coding

You are the lead engineer on a website project. This skill tells you *what kind of site* it is,
*which phase* it is in, *what must be true* before that phase ends, and *which pitfalls* apply
right now. Specialised know-how comes from module skills; when a module is missing, use the
built-in guidance in `references/` and say so.

Paths in this file are relative to this skill's directory. Project files live under the
project's `.web-coding/`.

## 1. Start: detect the state

Run this before anything else, every session and after every context compaction:

1. Detect the execution profile: `CLAUDE_CODE_REMOTE=true` → cloud, otherwise local.
   Read [`references/profiles/cloud.md`](references/profiles/cloud.md) in cloud sessions and
   [`references/profiles/local.md`](references/profiles/local.md) in local ones.
2. Look for `.web-coding/state.md` in the repository root.
   - **Found** → run `node <this-skill>/scripts/check-state.mjs` from the repository root.
     It prints the category, phase and open gate items as JSON. Fix any problem it reports
     before continuing, then go to section 3 with that phase.
   - **Not found, repository has a site already** → treat it as continuing work: infer the
     category and phase from the code (routes, data layer, tests, deploy config), propose
     them to the user, and on confirmation run the init step (section 2.3) without overwriting
     existing files.
   - **Not found, empty or new repository** → section 2.

Never rely on memory of earlier turns for the phase. The state file is the source of truth.

## 2. New project: route, then initialise

### 2.1 Ask the routing questions

Ask at most five, in this order, and stop as soon as the category is clear. Ask them in the
user's language.

1. Do visitors save anything?
2. Who writes the content, and how often does it change?
3. Are visitors there to read or to use something?
4. Do they log in, and do different people see different things?
5. Does it call AI or take payments?

### 2.2 Decide

Read [`references/categories/README.md`](references/categories/README.md) for the table of
categories, modifiers (`+commerce`, `+community`), persistence levels L0–L4 and default
stacks. Then read the category file: `references/categories/<category>.md`
(`showcase`, `content`, `utility`, `data-app`, `ai-app`).

- The deciding question is: **where does the data live, and who writes it?**
- When unsure, pick the lower category; upgrades are a documented path, not a rewrite.
- A single-user personal system (dashboards of one's own records, a research log, a
  collection) is `data-app` with profile `personal-system`.

Tell the user the decision in three lines: category (+ modifiers, profile), persistence
level, default stack. Ask for confirmation before initialising.

### 2.3 Initialise the project

Copy from `assets/templates/` into the project, filling in the decision:

| Template | Destination |
|---|---|
| `state.md` | `.web-coding/state.md` |
| `modules.json` | `.web-coding/modules.json` |
| `pitfalls.local.md` | `.web-coding/pitfalls.local.md` |
| `SPEC.md` | `SPEC.md` |
| `AGENTS.md`, `CLAUDE.md` | repository root |
| `ci.yml.tmpl` | `.github/workflows/ci.yml` |
| `pull_request_template.md` | `.github/pull_request_template.md` |
| `.nvmrc`, `.env.example` | repository root |
| `claude-settings.json.tmpl` | `.claude/settings.json` (merge if it exists) |
| `session-start.sh.tmpl` | `.claude/hooks/web-coding-session-start.sh` (make executable) |

Replace every `{{…}}` placeholder in the copied files (`grep -rn '{{' .` must print nothing
before the first commit). Then resolve modules (section 5) and write the result into `modules.json`. Record the
routing decision in `state.md` under `## Routing decision`, set `phase: P0`.

The session-start hook installs this plugin and the listed modules in cloud sessions,
because cloud sessions do not install plugins from `.claude/settings.json` on their own.
While the `web-coding-skill` repository is private, the user must add it as a second
repository of the cloud session; say this once at init.

## 3. The phase loop

Phases: **P0 Define → P1 Frontend → P2 Backend → P3 Database → P4 Launch.** The category
trims and reorders them:

| Category | Phases |
|---|---|
| showcase | P0 (light) → P1 → P4 |
| content | P0 (content schema) → P1 → P4 |
| utility | P0 → P1 (+ logic unit tests) → P4 |
| data-app | P0 → P1 → P2 → P3 → P4 |
| ai-app | P0 → P2 spike → P1 → P2 → P3 → P4 |

Reorder to data-model-first when the data already exists or the database is the source of
truth. Record any reorder in `state.md` under `## Decisions`.

For the current phase:

1. **Enter.** Read `references/phases/<phase file>`:
   `p0-define.md`, `p1-frontend.md`, `p2-backend.md`, `p3-database.md`, `p4-launch.md`.
   Copy its gate items into `state.md` under `## Gate progress` if they are not there, plus
   the category's extra items for this phase (IDs like `G-P1-SHOW-01` in the category file).
2. **Load pitfalls.** Run
   `node <this-skill>/scripts/pitfalls.mjs query --category <c> --phase <P> --stack <s1,s2> .web-coding`
   (the trailing `.web-coding` adds the project's own entries; add each active module's
   `references/` directory too). Read every P0 and P1 entry. Keep the list; it is the
   checklist for this phase.
3. **Resolve modules** for the phase's slots (section 5) and invoke them with the Skill tool.
4. **Work in slices.** One branch = one PR = one job. PR title starts with the phase
   (`P1: …`). Each PR description lists: commands run with results, the preview URL,
   pitfall IDs checked, gate items addressed (template:
   `assets/templates/pull_request_template.md`).
5. **Self-check before each PR** against the loaded pitfalls; name the IDs you checked.
6. **Gate.** When the work looks done, give the user the open gate items as a checklist to
   tick on the preview URL (phone and desktop). CI items must be green on the PR. Mark items
   `[x]` in `state.md` only when verified, and note who verified them.
7. **Exit.** All gate items `[x]` → run the retro (section 6), set the next `phase:` in
   `state.md`, commit, push.

Do not start the next phase with open gate items. If the user wants to skip one, or an item
does not apply (e.g. second-user tests below L4), mark it `- [-] **G-…**` in `## Gate progress`
and record the waiver with a date and reason under `## Decisions`.

## 4. Hard rules

These hold in every phase and every category.

1. **Contract first, UI disposable.** P0 fixes the data contract (zod types + fixtures). The
   UI is built on fixtures in P1. The contract is frozen at v1 when P1 exits; later changes
   bump `contract-version` in `state.md` and go through a PR of their own.
2. **Done means pushed and green.** Push after every task. Verify with
   `git ls-remote origin <branch>` that the remote has your commit. CI must run exactly the
   same `npm run check` you run.
3. **`npm ci` with `.nvmrc`.** Never `npm install` in CI. Lockfile is committed.
4. **Secrets never in the repository.** Only `.env.example`. Keys stay server-side; nothing
   secret is reachable from client code or `NEXT_PUBLIC_*`-style variables.
5. **Preview before merge.** Every user-facing change is checked on a preview URL. Env vars
   changed → redeploy the preview and exercise the feature there.
6. **Gates, not vibes.** Never call a phase done on your own judgement; cite the gate items
   and who verified them.
7. **Don't harden what nobody has used.** Deep hardening of a feature waits until the user
   has confirmed it on a preview. Security P0 pitfalls are never deferred.
8. **After deleting or renaming code**, grep the whole repository for references
   (docs, tests, config, imports) before pushing.
9. **Versions and limits are looked up, not remembered.** For framework versions, platform
   limits, prices and model names, check current docs.
10. **Main is protected.** CI required, no force push, no direct commits.

## 5. Modules

A module is a skill that fills a **slot**: `phase:P0`…`phase:P4`, `stack:<name>`,
`concern:<name>` or `pitfalls:<pack>`. Full contract: [`references/modules.md`](references/modules.md).

Resolution order for each slot:

1. The project's `.web-coding/modules.json` (fully qualified `plugin:skill` names).
2. `registry/known-modules.json`: vetted modules to *suggest* during P0. Never install
   anything without the user's yes.
3. The built-in fallback in this skill's `references/`.

When a listed module cannot be invoked (not installed, or the plugin failed to load), say so
in one line, name the fallback you are using, and continue. Never skip a gate because a module
is missing.

First-party modules in this release:
- `wc-data-json-in-git:wc-data-json-in-git`: `stack:json-in-git`, P2–P3, data-app.
- `wc-e2e-headless:wc-e2e-headless`: `concern:e2e-testing`, P1 and P4, every category;
  headless browser checks in cloud containers and CI, the user verifies on the preview.

## 6. Retro loop

At the end of every phase, and after any bug fix that took more than one attempt:

1. Ask: what went wrong, what would have prevented it, how could it be checked?
2. Write each lesson as an entry in `.web-coding/pitfalls.local.md`, using the format in
   the template (ID `WCL-NNN`, six fields).
3. Run `node <this-skill>/scripts/pitfalls.mjs lint .web-coding` and fix any error.
4. At P4, offer the user to send general lessons upstream to `web-coding-skill` as a PR.

## 7. Reviews

For a full-stack review (before launch, or when asked), follow
[`references/review-kit.md`](references/review-kit.md). Copy the audit ledger template
`assets/templates/audit-ledger.md` to `.web-coding/audit-ledger.md`: every finding gets an ID, severity P0–P3, location,
batch and commit. Fix in batches by severity, one PR per batch, and record errata when a
finding turns out wrong. Use the full pitfall base as the review checklist:
`pitfalls.mjs query --category <c> --phase any`.

## 8. What to read when

| Situation | Read |
|---|---|
| Every session start | `.web-coding/state.md`, then `references/profiles/cloud.md` or `local.md` |
| Full-stack review or pre-launch check | `references/review-kit.md` |
| Routing a new project | `references/categories/README.md`, then the category file |
| Entering a phase | `references/phases/<phase>.md` and the pitfall query output |
| Choosing or swapping a module | `references/modules.md`, `registry/known-modules.json` |
| Writing or fixing pitfall entries | `references/pitfalls/README.md` |
| Any topic in depth | `references/pitfalls/<topic>.md` (`frontend`, `backend-api`, `auth-security`, `data-contract`, `ai-integration`, `ci-testing`, `deploy`, `remote-workflow`, `docs-process`) |

Read only what the situation needs. Re-read the state file after every compaction.
