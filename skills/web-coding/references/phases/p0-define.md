# P0 Define

## Purpose

Fix what the site is for, what it will not do, and the shape of its data before any UI
exists. P0 produces the routing decision and traits, `SPEC.md` in the owner's language, the
**contract** (zod schemas plus fixtures), the **data access layer (DAL) interface** with a
fixture implementation, and a **walking skeleton**: a repository built from the templates,
CI green and a Vercel preview URL live on day one. The contract and the DAL are the parts
that stay; the UI built on them later is disposable. P0 is done when the decisions two
people would otherwise make incompatibly are written down, not when every field is final.

## Inputs

- The owner's description of the site, in their own words.
- A GitHub repository. If it is empty, ask the owner to create it with a README (GitHub's
  "Add a README" option), so `main` exists and the first change can go through a PR.
- The execution profile: [../profiles/cloud.md](../profiles/cloud.md) or
  [../profiles/local.md](../profiles/local.md).

## Steps

1. **Route.** Ask the routing questions from `SKILL.md` section 3.1 and decide with
   [../categories/README.md](../categories/README.md): category (a preset), the traits that
   are on (`auth`, `multi-user`, `user-data`, `ai`, `payments`, `user-content`,
   `public-seo`), the profile if any (`personal-system`), the persistence level and the
   stack. Traits decide which rules apply; there are no modifiers. Tell the owner the
   decision in three plain lines (what kind of site, what it keeps and who writes it, what
   it is built with) and ask for a yes.
2. **Initialise.** First copy this whole skill directory into the project at
   `.agents/skills/web-coding/` (skip it if the skill already runs from there); every agent
   finds it through `AGENTS.md`, and every command below runs from that copy. Then copy the
   templates listed in `SKILL.md` section 3.3, plus:

   | Source (in the skill) | Destination | For |
   |---|---|---|
   | `assets/templates/main-guard.yml.tmpl` | `.github/workflows/main-guard.yml` | every agent |
   | `assets/templates/githooks/pre-push.tmpl` | `.githooks/pre-push` (executable; `git config core.hooksPath .githooks`) | every agent |
   | `assets/templates/verify-skill.md.tmpl` | `.agents/skills/verify/SKILL.md` | every agent |
   | `assets/templates/guard-push.sh.tmpl` | `.claude/hooks/guard-push.sh` (executable) | Claude Code only, optional |

   `wc-check` is not copied: CI and the `verify` skill run
   `node .agents/skills/web-coding/scripts/wc-check.mjs` from the skill copy. The Claude
   settings, the session-start hook and the `PreToolUse` guard hook are optional Claude Code
   extras; the git `pre-push` hook (`.githooks/pre-push`) and the `main` detection job in CI
   protect every agent.

   Fill `.web-coding/state.md`: `category`, `profile`, `traits`, `persistence`, `stack`,
   `execution`, `phase: P0`, `contract-version: "0"`, and `plugin-version` (the
   `web-coding-version` value in the skill's `SKILL.md` frontmatter). Write the reasons
   under `## Routing decision`. Replace every `{{…}}` placeholder; `grep -rn '{{' .`
   prints nothing before the first commit.
3. **Interview, then write `SPEC.md`** from
   [../../assets/templates/SPEC.md](../../assets/templates/SPEC.md), **in the owner's
   language**. Ask until you could fill it: goal, who uses it, pages, acceptance criteria,
   non-goals, data (what is stored, who writes it), taste notes, open questions.
   - Number acceptance criteria `AC-01`, `AC-02`, …, one behaviour each, testable, with
     the error paths ("if the code is wrong, the page says so and keeps what was typed").
   - Write them in plain sentences the owner can judge. The EARS form
     (`WHEN … THE SITE SHALL …`, `IF … THEN THE SITE SHALL …`) is fine where it reads
     naturally in the owner's language; clarity wins over form.
   - Non-goals rule things out explicitly ("no accounts" for a personal system).
   - Taste notes: sites, apps or objects the owner likes or dislikes, and the words they
     use for the feel. P1a starts from them.
4. **Read the acceptance criteria back** one by one in plain words; the owner says yes,
   changes or drops each. Record the date under `## Decisions`.
5. **Data and permissions.** In `SPEC.md` (data section) or `docs/data-model.md`: entities,
   relations, who owns each, **who may read and who may write it** (visitor, owner, the
   owner's agents, scripts), and every invariant ("an entry's body never changes after it
   is written"). Adding permissions in P3 breaks the design; decide them now.
6. **L3–L4 only: schema first.** Before the zod contract, write:
   - the initial SQL schema as the first migration (Supabase migrations folder);
   - a permission matrix: one row per table and operation (select, insert, update,
     delete), one column per role (anonymous, signed-in owner of the row, other signed-in
     user, server with the privileged key), each cell allow or deny with the condition;
   - the generated TypeScript types from that schema, committed, with a CI step that
     regenerates them and fails on a diff (check current Supabase docs for the command).

   Then write the zod contract aligned to the generated types (a type-level test that the
   contract's inferred types are assignable to the row types). Tell the owner, in plain
   words, what Supabase's free plan means for this site: a limit on active projects, a
   pause after a period without use, no automatic backups. Check the current terms for the
   details; do not quote numbers from memory. P3 and P4 add the export or backup that the
   free plan needs.
7. **Write the contract** (`core/contract/`):
   - a zod schema per entity and per input and output, every object `.strict()`, every
     text field and list with an upper bound;
   - dataset rules (unique ids, references exist) in `superRefine`;
   - a `CONTRACT_VERSION` constant and a changelog in the data model doc;
   - TypeScript types inferred from the schemas, never written twice by hand.
8. **Write fixtures** (`core/fixtures/` or `tests/fixtures/`): one realistic set built from
   the owner's real copy and examples, plus one set per screen state: `empty`, `typical`,
   `large` (long text, many items), `error`. At least one **invalid** fixture per schema
   (extra field, whitespace-only text, value over the limit). Tests parse every valid
   fixture and expect every invalid one to fail. Fixtures hold no real personal data.
9. **Define the DAL interface** in `server/dal/`:
   - one module per area (`server/dal/entries.ts`, …) exporting typed functions such as
     `listEntries()`, `getEntry(id)`, `addEntry(input)`; inputs and outputs are contract
     types;
   - a fixture implementation behind it that returns the P0 fixtures (and a way to pick a
     fixture set for previews and tests, for example `?fixture=empty`, ignored in
     production);
   - each DAL entry file starts with `import "server-only"`;
   - the ESLint layer rule: `ui/` imports only `core/`; only `app/` and `server/` import
     `server/dal/`.

   With the App Router, most reads do **not** go through `/api`: a Server Component
   calls the DAL function directly and passes the result to `ui/` components as props.
   Never fetch your own `/api` from a Server Component. Route Handlers exist for callers
   outside the page render (agents, scripts, webhooks, client-side fetches); writes from
   pages use Server Actions or Route Handlers that call the DAL. For L2 (browser storage)
   the DAL is a client module with the same function shapes that parses every stored value
   with the contract.
10. **Walking skeleton.** Create the Next.js App Router app with TypeScript and Tailwind
    (check current Next.js docs for the create command and the installed major version;
    `middleware.ts` vs `proxy.ts` depends on it). One page that renders a fixture through
    the DAL, the not-found and error pages, the security headers in the framework config.
    No UI kit and no visual design yet. Add the `npm run check` script (validate →
    typecheck → lint → test → build); CI runs exactly that after `npm ci`.
11. **Connect Vercel.** Ask the owner to import the repository in Vercel (Git integration),
    so every PR gets a preview URL. The agent does not need the Vercel API for this.
12. **Protect `main`.** Decide with the facts, once, and record it under `## Decisions`:
    - **public repository, or GitHub Pro or higher**: a ruleset on `main` that requires the
      CI check and a PR, and blocks force pushes and deletion;
    - **private repository on GitHub Free** (the owner's case today): rulesets are not
      available, so rely on the detection job (`.github/workflows/main-guard.yml`, every
      agent) that fails when a commit on `main` did not come from a PR, the git `pre-push`
      hook (`.githooks/pre-push`, activated via `git config core.hooksPath .githooks`, every
      agent), the rule in `AGENTS.md`, and optionally for Claude Code the `PreToolUse` guard
      hook (`.claude/hooks/guard-push.sh`, registered by the settings template).
13. **List services and hosts.** Under `## Decisions`: every service (Vercel, Supabase, AI
    provider, error tracking), the hosts the cloud environment must allow, and the env var
    names each needs. `.env.example` gets the names, never values. Ask for host access and
    keys now, through the environment's settings, not when a request fails.
14. **Optional helpers.** If a helper skill would help (for example `frontend-design` —
    `frontend-design:frontend-design` in Claude Code — for P1a), name it by its skill
    identifier under `## Decisions` and ask the owner. Nothing is installed without the
    owner's yes; without the helper, use the built-in guidance.
15. **Open the P0 PR** (`P0: define`). Run
    `node .agents/skills/web-coding/scripts/check-state.mjs` and `npm run check`, write the
    diff to a file (`git diff origin/main...HEAD > /tmp/p0.diff`), and hand the gate
    checklist and the diff path to the reviewer. Collect the owner's answers and the CI result, then set the
    gate items with who verified each.

Reorders:

- **Data first** when data already exists (CSV, an old system, research files): import a
  sample in P0 and derive the fixtures from it, with personal details replaced.
- **Spike first** for trait `ai` or a site that depends on a third-party API: P0 still
  writes the contract and the DAL, then a P2 spike proves the service before P1a (see
  [p2-backend.md](p2-backend.md)).

## Outputs

- `.web-coding/state.md` with routing decision, traits, `plugin-version` and `phase: P0`.
- `SPEC.md` in the owner's language: goal, users, pages, numbered acceptance criteria,
  non-goals, data, taste notes, open questions.
- Data model with permissions and invariants; for L3–L4 the first migration, the
  permission matrix and generated types.
- Contract module: strict zod schemas, `CONTRACT_VERSION`, valid and invalid fixtures,
  contract tests.
- DAL interface in `server/dal/` with the fixture implementation; layer lint rule.
- Walking skeleton: the skill copy in `.agents/skills/web-coding/`, templates copied,
  git `pre-push` hook, `verify` skill and detection job (plus the optional Claude Code
  extras if used), `npm run check` and `wc-check` in CI, CI green, preview URL on the P0 PR.

## Pitfalls to load

Run before starting and again before the P0 PR (add `--files <changed paths>` then):

```
node .agents/skills/web-coding/scripts/pitfalls.mjs query --category <c> --phase P0 --stack <s1,s2> .web-coding
```

Topics that matter most here:

- [../pitfalls/data-contract.md](../pitfalls/data-contract.md): strict schemas, limits,
  null vs empty string, invariants that live only in docs, UI-shaped contract fields.
- [../pitfalls/ci-testing.md](../pitfalls/ci-testing.md): CI that runs a different
  command, missing negative tests, `npm install` in CI.
- [../pitfalls/remote-workflow.md](../pitfalls/remote-workflow.md): unpushed work, blocked
  hosts, protecting `main`.
- [../pitfalls/docs-process.md](../pitfalls/docs-process.md): stale specs, rules defined in
  two places.

## Category notes

- **showcase** (light P0): `SPEC.md` has goal, pages, acceptance criteria, non-goals and
  taste notes. The contract is the page content model (sections, copy, image list, links)
  as a typed object with limits; the DAL returns it. No permission model (L0): G-P0-04 is
  one line, "no stored data; forms are third-party".
- **content**: the content schema *is* the contract. Collections (posts, publications,
  talks) with required fields, slugs, dates and tags; every content file is validated in
  CI. The DAL reads the content files, so in this category the fixture implementation and
  the real one are the same files. Adding a post means adding one file.
- **utility**: the contract is the input and output types of the core logic, written as
  pure functions in `core/`; fixtures are input → expected-output pairs that become unit
  tests. If anything is stored it is L2: plan export and import now.
- **data-app**: full P0. Permissions and invariants are mandatory. `personal-system`:
  non-goals rule out accounts, teams and tenants; record the four layers, the access gate
  and the append-only rules (see [../categories/data-app.md](../categories/data-app.md)).
  Trait `multi-user` (L4): the permission matrix is the row-level policy in plain words
  for every table.
- **trait `ai`** (ai-app, or a data-app with AI): add an evaluation set to `SPEC.md`
  (5–10 fixed inputs from real use with acceptance rules for the output), the cost ceiling
  and the time budget as requirements. Keys are server-side only. The next phase is the P2
  spike.
- **trait `payments`**: a hosted checkout only, no card data on your servers; check the
  hosting plan's terms for commercial use before choosing it.
- **trait `user-content`**: implies `auth` and `multi-user`; add moderation, reporting and
  abuse limits to the acceptance criteria.
- **trait `public-seo` off**: write "not meant to be found" as a non-goal; P4 adds
  `noindex`.

## Gate

- [ ] **G-P0-01** (owner) You read every acceptance criterion in `SPEC.md` and said yes to each: this is what the site should do. The date is under `## Decisions`.
- [ ] **G-P0-02** (owner, reviewer) You said yes to the short summary: what kind of site this is, what it keeps and who writes it. `state.md` records category, profile, traits, persistence, stack and `plugin-version`.
- [ ] **G-P0-03** (reviewer) `SPEC.md` is in the owner's language and has goal, users, pages, numbered acceptance criteria with error paths, non-goals, data and taste notes.
- [ ] **G-P0-04** (reviewer) The data model names, for every entity, who may read it and who may write it, and lists its invariants.
- [ ] **G-P0-05** (CI) Contract tests pass: every valid fixture parses and every invalid fixture is rejected.
- [ ] **G-P0-06** (reviewer) Optional helper skills, if any, are named under `## Decisions` by their skill identifiers (or `plugin:skill` in Claude Code) with the owner's answer; tool/agent settings enable nothing that is not recorded there.
- [ ] **G-P0-07** (CI) `node .agents/skills/web-coding/scripts/wc-check.mjs` runs in CI on the P0 PR and passes; the skill copy is committed at `.agents/skills/web-coding/`.
- [ ] **G-P0-08** (CI, reviewer) `npm ci && npm run check` is green on the P0 PR and on `main` after merge, and the CI workflow runs exactly the `check` script.
- [ ] **G-P0-09** (reviewer, one-way) `.env.example` names every planned env var with no values; no value of a secret appears anywhere in the diff; required hosts and services are listed under `## Decisions`.
- [ ] **G-P0-10** (CI, owner, preview) The Vercel deployment check on the P0 PR succeeded, and you opened the preview link on your phone.
- [ ] **G-P0-11** (CI, reviewer) `main` is protected as recorded under `## Decisions`: a ruleset (public repository or GitHub Pro), or on private GitHub Free `main-guard.yml` green on the merge of the P0 PR, `.githooks/pre-push`, and the `AGENTS.md` rule (plus, optionally for Claude Code, the `PreToolUse` guard hook registered in `.claude/settings.json`).
- [ ] **G-P0-12** (CI, reviewer, one-way) L3–L4 only: the first migration, the permission matrix and the generated types are committed; CI regenerates the types without a diff; the zod contract's types match the generated row types (type test).
- [ ] **G-P0-13** (CI, reviewer) The DAL interface exists in `server/dal/` with a fixture implementation; the skeleton page reads through it from a Server Component; the layer lint rule fails on a sample `ui/` file that imports `server/`.
- [ ] **G-P0-14** (owner) L3 or higher on Supabase's free plan: you heard in plain words that the free database can pause when unused and keeps no automatic backups, and you agreed to the export the site will add.

## ID changes from earlier versions

| Old (v0.2) | Now | Change |
|---|---|---|
| G-P0-01 | G-P0-01 | verifier `user` → `owner` |
| G-P0-02 | G-P0-02 | `modifiers` → `traits`; adds `plugin-version`; `owner, reviewer` |
| G-P0-03, -04, -06 | same IDs | `agent` → `reviewer` |
| G-P0-07 | G-P0-07 | `check-state` by the agent → `wc-check` in CI |
| G-P0-09 | G-P0-09 | `agent` → `reviewer`, marked `one-way` |
| G-P0-10 | G-P0-10 | `agent` → `CI, owner` |
| G-P0-11 | G-P0-11 | branch protection → the recorded protection layers |
| — | G-P0-12, -13, -14 | new: L3–L4 schema first, DAL interface, free-plan limits |
