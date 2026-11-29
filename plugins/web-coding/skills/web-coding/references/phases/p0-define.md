# P0 Define

## Purpose

Fix what the site is for, what it will not do, and the shape of its data before any UI
exists. P0 produces the **contract** (zod types plus fixtures) that P1 builds on and P2
implements, the routing decision, the module selection, and a green CI skeleton on `main`.
Keep it short: P0 is done when the decisions that two people would otherwise make
incompatibly are written down, not when every field is final.

## Inputs

- The user's description of the site, in their own words.
- An empty or new GitHub repository (or an existing site, for continuing work).
- The routing decision from [../categories/README.md](../categories/README.md): category,
  modifiers, profile, persistence level, default stack. If it is not made yet, make it first.
- The execution profile ([../profiles/cloud.md](../profiles/cloud.md) in cloud sessions).

## Steps

1. **Record the routing decision.** Copy `assets/templates/state.md` to `.web-coding/state.md`
   and fill the frontmatter (`category`, `profile`, `modifiers`, `persistence`, `stack`,
   `execution`, `phase: P0`, `contract-version: "0"`). Write the reasons under
   `## Routing decision`.
2. **Interview, then write `SPEC.md`.** Ask until you could write the spec, then fill
   [../../assets/templates/SPEC.md](../../assets/templates/SPEC.md):
   - goal (one paragraph: who uses it and what they get);
   - pages (one line each: route, purpose, main action);
   - acceptance criteria, numbered `AC-01`, `AC-02`, … in EARS form: normal behaviour as
     `WHEN <trigger>, THE SITE SHALL <response>`, error paths as
     `IF <unwanted condition>, THEN THE SITE SHALL <response>`;
   - non-goals (what is explicitly out of scope, including "no multi-user" for a personal
     system);
   - open questions.
3. **Walk the user through each acceptance criterion.** Read them back one by one; the user
   says yes, changes it, or drops it. Record the confirmation date in `state.md`.
4. **Write the one-page data model** (a section of `SPEC.md` or `docs/data-model.md`):
   entities, relations, who owns each entity, **who may read and who may write it**
   (visitor, owner, AI agent, script), and every invariant ("an entry's body never changes
   after it is written"). The permission model is mandatory here; adding it in P3 breaks
   the design.
5. **Write the contract.** In the contract module (for example `core/contract/`):
   - a zod schema per entity and per API input/output, every object `.strict()`, every
     text field and list with an upper bound;
   - dataset-level rules (unique ids, references exist) in `superRefine`;
   - a `CONTRACT_VERSION` constant and a changelog section in the data model doc;
   - inferred TypeScript types exported from the schemas (no hand-written duplicates).
6. **Write fixtures.** One realistic fixture set the UI will render in P1, plus one fixture
   per screen state: `empty`, `typical`, `large` (long text, many items), `error`. Add at
   least one invalid fixture per schema (extra field, whitespace-only text, value over the
   limit). Tests parse every valid fixture and expect every invalid one to fail.
7. **Choose modules.** Read [../modules.md](../modules.md). For each slot the stack needs
   (`stack:*`, `concern:*`, phase slots), propose a module from
   `registry/known-modules.json` or the built-in fallback. Ask before installing anything.
   Write `.web-coding/modules.json` with fully qualified `plugin:skill` names.
8. **Set up the repository skeleton** from `assets/templates/`: `AGENTS.md`, `CLAUDE.md`
   (imports `@AGENTS.md`), `.nvmrc`, `.env.example` (names only, no values), CI workflow,
   PR template, `.claude/settings.json`, session-start hook. Add the `npm run check` script
   (validate → typecheck → lint → test → build) and make CI run exactly that after `npm ci`.
9. **List external services and hosts.** In `state.md` under `## Decisions`, list every
   service the site will use (hosting, database, auth, AI provider), the hosts the cloud
   environment must allow, and the env var names each needs. Ask the user to allow the hosts
   now, not when a request fails.
10. **Connect preview deploys.** Connect the hosting platform's Git integration so every PR
    gets a preview URL. The agent does not need to reach the platform's API for this.
11. **Protect `main`.** Ask the user to require the CI check and forbid force pushes on
    `main`. Verify through the GitHub REST API (`gh api repos/<owner>/<repo>/branches/main/protection`
    or the GitHub tools) where the profile allows it.
12. **Open the P0 PR** (`P0: define`), wait for CI and the preview, merge, run
    [../../scripts/check-state.mjs](../../scripts/check-state.mjs), tick the gate.

Reorders:

- **Data-model-first** when data already exists (CSV, an old system, research files) or the
  database is the source of truth (types generated from the database): import a sample of
  the real data in P0 and derive the fixtures from it.
- **Backend spike first** for ai-app or a site that depends on a third-party API: P0 still
  writes the contract, then a P2 spike validates the API before P1 (see
  [p2-backend.md](p2-backend.md)).

## Outputs

- `.web-coding/state.md` with the routing decision and `phase: P0`.
- `.web-coding/modules.json`.
- `SPEC.md`: goal, pages, numbered acceptance criteria, non-goals, open questions.
- Data model (one page) with permissions and invariants.
- Contract module: strict zod schemas, `CONTRACT_VERSION`, fixtures, contract tests.
- Repository skeleton: `AGENTS.md`, `CLAUDE.md`, `.nvmrc`, `.env.example`, CI workflow,
  PR template, `.claude/settings.json`, session-start hook, `npm run check`.
- A preview URL on the P0 PR; branch protection on `main`.

## Pitfalls to load

Run before starting and again before the P0 PR:

```
node <skill-dir>/scripts/pitfalls.mjs query --category <c> --phase P0 --stack <s> .web-coding
```

Add each active module's `references/` directory to the command. Topics that matter most here:

- [../pitfalls/data-contract.md](../pitfalls/data-contract.md): strict schemas, limits,
  null vs empty string, invariants that exist only in docs, contract churn from UI-shaped
  fields.
- [../pitfalls/ci-testing.md](../pitfalls/ci-testing.md): CI that does not run the same
  command, missing negative tests, `npm install` in CI.
- [../pitfalls/remote-workflow.md](../pitfalls/remote-workflow.md): unpushed work, blocked
  hosts, branch protection.
- [../pitfalls/docs-process.md](../pitfalls/docs-process.md): stale specs that mislead
  agents, rules defined in two places.

## Category notes

- **showcase**: light P0. `SPEC.md` has goal, pages, acceptance criteria and non-goals;
  the "contract" is the content model of the page (sections, copy, image list) as a typed
  object. No permission model (L0). Add brand references the user likes, and a decision on
  visual direction (or a plan to try two or three directions in parallel in P1).
- **content**: the content schema *is* the contract. Define collections (frontmatter or
  JSON schema) with required fields, slugs, dates and tags; validation runs in CI on every
  content file. Adding a post must mean adding one file. Decide comments and newsletters
  are third-party, not backend.
- **utility**: the contract is the input and output types of the core logic. Write the
  logic as pure functions in their own module; P0 fixtures are input/expected-output pairs
  that become unit tests. If anything is stored, it is in the visitor's browser (L2): plan
  export and import now.
- **data-app**: full P0. Permissions and invariants are mandatory in the data model. For
  the `personal-system` profile write non-goals that rule out accounts, teams and
  multi-tenancy; plan the four layers, the access gate and append-only rules now (see
  [../categories/data-app.md](../categories/data-app.md)). For multi-user (L4) write the
  row-level policy for every table in plain words ("a user reads and writes only rows where
  they are the owner").
- **ai-app**: add an evaluation set to the spec: 5–10 fixed inputs with acceptance rules
  for the output. Keys are server-side only; write the cost ceiling and timeout budget as
  requirements. The contract covers the request, the streamed response and stored
  conversations. Next phase is a P2 spike, not P1.
- **+commerce**: payments go through a hosted checkout; no card data on your servers.
  Check the hosting plan's terms for commercial use before choosing it.
- **+community**: forces data-app with multi-user auth and row-level policies; add
  moderation, reporting and abuse limits to the acceptance criteria.

## Gate

- [ ] **G-P0-01** (user) Every acceptance criterion in `SPEC.md` was read back and confirmed; the confirmation date is in `state.md`.
- [ ] **G-P0-02** (user) The routing decision (category, modifiers, profile, persistence level, stack) is confirmed and recorded in `state.md`.
- [ ] **G-P0-03** (agent) `SPEC.md` has goal, pages, numbered acceptance criteria with error paths, and non-goals.
- [ ] **G-P0-04** (agent) The data model names, for every entity, who may read it and who may write it, and lists its invariants.
- [ ] **G-P0-05** (CI) Contract tests pass: every valid fixture parses and every invalid fixture is rejected.
- [ ] **G-P0-06** (agent) `.web-coding/modules.json` lists a fully qualified module or the built-in fallback for every slot the stack needs.
- [ ] **G-P0-07** (agent) `node <skill-dir>/scripts/check-state.mjs` reports no errors.
- [ ] **G-P0-08** (CI) `npm ci && npm run check` is green on `main`, and CI runs exactly the `check` script.
- [ ] **G-P0-09** (agent) `.env.example` names every planned env var with no values; required hosts and services are listed in `state.md`.
- [ ] **G-P0-10** (agent, preview) The P0 PR received a preview URL from the hosting platform.
- [ ] **G-P0-11** (user, agent) `main` requires the CI check and forbids force pushes (confirmed in settings or through the REST API).
