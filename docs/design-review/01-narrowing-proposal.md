# Design review 01 · Narrowing proposal

Status: **merged into plan v0.3** (2026-11-29). Drafted 2026-11-29. To be read together with the external
AI review the user is running; nothing in the repository changes until the user decides.

## 1. Why narrow

The user is one person, not a professional engineer, and will build many sites with AI agents.
The value this project can deliver comes from three things:

1. **A fixed process with gates**, so the agent cannot skip steps or grade its own work.
2. **Accumulated lessons** (the pitfall base), carried from one project to the next.
3. **Machine enforcement**: checks that live in each project's CI, not in the agent's memory.

None of these needs a general composition platform. A module system (slots, registry,
resolution order, fallbacks) pays off when many authors write modules for many users. Here
there is one author and one user, so it is mostly cost: every addition needs an interface, a
fallback and a version story, and external skills change under us. Generic advice also ages
fast as models and Claude Code improve; what stays valuable is what is specific to this user:
the chosen stack, the habits, the lessons.

Narrow first, widen later is cheap. General first, narrow later throws work away.

## 2. Target shape

> A personal production line for websites: one supported stack, a few project presets, each
> preset a fixed template with CI checks built in, gates verified by machines, a separate
> reviewer agent and the user, and a lesson base that grows with every project.

## 3. Proposed changes

### 3.1 One supported stack (the golden path)

| Layer | Choice | Notes |
|---|---|---|
| Framework | Next.js (App Router), TypeScript, Tailwind | Atlas experience and the user's guide are Next.js-specific; static export covers showcase and content sites |
| Contract | zod | Unchanged |
| Data L0–L1 | JSON or Markdown in git | Former module `wc-data-json-in-git` |
| Data L2–L4 | Supabase (Postgres + Auth + RLS) | One database story only |
| Hosting | Vercel, preview per PR | Unchanged |
| CI | GitHub Actions | Unchanged |
| E2E | Playwright, headless | Former module `wc-e2e-headless` |

Other stacks are allowed but unsupported: the skill says so once and gives no stack-specific
guidance. Pitfall entries tagged only `astro`, `vite-react`, `d1`, `sqlite` or `cloudflare`
(17 tags in total) move to an `unsupported/` archive, not deleted (IDs are never reused).

Open question: is Supabase the right single choice for L2+, or is a hosted SQLite worth a
second look? Check current pricing and limits before deciding.

### 3.2 Categories become presets

Keep the five category names and the routing questions: the routing eval shows they work. Each
category becomes a preset = a template variant + a set of traits (see 3.3). No category gets
its own stack.

### 3.3 Rules attach to traits, not categories (from round 1, pending)

Traits: `accounts`, `user-data`, `ai`, `payments`, `user-content`, `multi-user-isolation`.
A pitfall's `applies` field lists traits (or `any`). A preset switches traits on; a project can
switch more on later as it grows (a showcase that adds an AI contact form turns on `ai`).
Rewriting `applies` on ~310 entries is a few hours now and much more later.

### 3.4 Remove the module machinery

| Item | Action |
|---|---|
| Slots, resolution order, `references/modules.md` | Remove; keep a short "optional helpers" section in `SKILL.md` |
| `registry/known-modules.json` (14 entries) | Reduce to 2–3 optional helpers (e.g. `frontend-design`), no registry format |
| `.web-coding/modules.json` | Remove; the session-start hook installs only the core plugin |
| Plugins `wc-data-json-in-git`, `wc-e2e-headless` | Merge into the core plugin as references and templates; the marketplace lists one plugin |
| Module pitfall prefixes `WCM-JIG`, `WCM-E2E` | Keep the IDs as they are (never renumber) |

### 3.5 Checks move from prose into CI

Give each pitfall's `check` a kind: `ci` (a named CI step), `test` (a test the template ships),
`grep` (a pattern a script searches for), `review` (the reviewer agent judges), `user` (the
user judges on the preview). Start by converting the P0 entries that can be automated into
the project template's CI and a `wc-check` script; prose stays only for judgement calls.

### 3.6 Roles

| Role | Judges |
|---|---|
| Builder agent | Writes code; never ticks a gate |
| CI | Every `ci`, `test`, `grep` item |
| Reviewer agent (fresh context, sees only the diff and the checklist) | `review` items, ticks gates |
| User | Product only: does it do what I want, does it look and feel right on phone and desktop |

### 3.7 Lifecycle

Add an operate phase after launch (dependency updates, incidents, data migrations with real
data, costs) and a proper path for taking over an existing site. Version the plugin; gate and
pitfall IDs only grow; each project records the plugin version it was built with.

## 4. Keeping the work creative while cutting errors

The core idea: **be strict where mistakes are costly and invisible, be free where mistakes are
cheap and visible.** Atlas is the evidence: the UI was redone five times and the AI feature was
built and then deleted, while the contract, the layering and the gates held. A bad colour is
seen at once and fixed in minutes; a leaked key or lost data is seen too late.

| Strict zone (rules, gates, CI) | Free zone (no gates beyond the preview) |
|---|---|
| Secrets, auth, input validation | Visual direction, layout, typography, motion |
| Data contract, storage, migrations | Interaction ideas, copy, page structure |
| Deploy, CI, dependencies | Which features to try |
| Accessibility basics (focus, contrast, reduced motion) | How they look, as long as the basics hold |

Mechanisms that protect the free zone:

1. **UI is disposable by design.** The contract and fixtures are fixed early; the UI sits on
   top and can be thrown away without touching data or backend.
2. **Explorations are a first-class step.** For visual or product questions, run several
   agents in parallel on static prototypes and let the user pick (what Atlas did with three
   directions). Explorations live on preview branches and have no gates.
3. **Spikes are cheap and unhardened.** A feature the user has not used on a preview gets no
   hardening beyond the security P0 rules. Hardening starts after the user says "keep it".
4. **Anti-generic defaults.** Reuse the two-pass method of `frontend-design` (write a design
   plan, check it against common AI looks, then code) as an optional helper for showcase and
   content sites.
5. **Escape hatch on the frontend.** The stack fixes the base (framework, data, hosting), not
   the frontend libraries: 3D, canvas, audio or animation libraries are free to use, with the
   usual bundle-size and accessibility checks.
6. **Gates only guard main.** Anything that reaches production passes the gates; anything on a
   branch preview may be as wild as the user likes.

Questions for the discussion:

- Where exactly is the line for accessibility? Strict basics only, or more?
- Should explorations have a fixed budget (e.g. at most three directions, one round) so they
  do not eat the project?
- Does the single stack block any kind of site the user expects to build (games, heavy 3D,
  mobile app)? If so, which ones are worth a second path later?

## 5. What stays as it is

Routing questions and the five category names; phases P0–P4 with gates (to be re-read in a
separate pass); the pitfall base and its format (plus `check` kinds); `check-state.mjs` and
`pitfalls.mjs`; project templates; the session-start hook; the review kit and audit ledger;
the retro loop; the routing evals.

## 6. Order of work, once decided

1. Merge the two modules into core; remove the module machinery and the registry; one plugin
   in the marketplace; update the hook and templates.
2. Archive unsupported-stack pitfalls; rewrite `applies` to traits; extend the lint.
3. Add `check` kinds; convert automatable P0 entries into template CI and `wc-check`.
4. Add the reviewer role and the operate phase.
5. Re-run routing evals; then use the next real project as the test.

Each step is one PR-sized commit with CI green. Steps 1–2 are mechanical; 3–4 need the most
care.

## 7. Revisions after the external review

See [02-external-review-triage.md](02-external-review-triage.md). Added to this proposal:

- **Branch protection fallback** for GitHub Free private repositories (PreToolUse hook blocking
  pushes to `main` and force pushes).
- **Agent-neutral core** (standard Agent Skills, `AGENTS.md`, Node scripts) with a thin Claude
  Code shell; `profile:` recorded in `state.md`. Scope to be decided by the user.
- **Distribution**: verify the account-level marketplace (claude.ai/customize/plugins) before
  keeping the session-start hook as the main path.
- **Query budget**: at most ~15 judgement entries per phase query.
- **State from evidence**: `check-state` infers progress from the code; `state.md` changes only
  at gate sign-off.
- **User-language project documents**: `SPEC.md`, gate checklists and UI copy in the user's
  language.
- **Entry modes**: new project, continue phase, feature slice, UI redesign, bugfix, audit pass,
  tier upgrade.
- **Eval dimensions**: triggering, gate discipline, pitfall adherence, resume accuracy.
- **Retro admission rule** for new pitfall entries.

## 8. Creativity, second pass

Three further ideas for keeping the work creative:

1. **Gates scale with irreversibility, not with phase.** One-way doors (schema with real data,
   auth, URL structure, domain, payments) get strict gates. Two-way doors (visuals, copy,
   features on a preview) get none beyond the strict-zone basics.
2. **A taste file next to the pitfall file.** The pitfall base records what fails; a
   cross-project taste profile records what the user likes and dislikes (Atlas: light
   backgrounds, an Anthropic-like palette, less information per screen). Explorations start
   from it and must also try one direction outside it.
3. **Templates carry no visual opinion.** Templates hold invisible infrastructure only (CI,
   contract, layering, checks). No default UI kit, so sites do not all look alike.
   Explorations must differ along stated axes (layout, typography, colour, density), so the user
   chooses between real alternatives.
