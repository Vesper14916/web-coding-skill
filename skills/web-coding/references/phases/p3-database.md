# P3 Database

## Purpose

Make the data durable and safe: schema changes as migrations in the repository, a seed,
access policies with tests, previews that can never touch production data, and a backup
or export. P3 is the highest-risk phase for data-app: a missing policy, a destructive
migration or a preview wired to production loses or leaks real data, and none of it is
visible on the preview. Everything here must be rebuildable from the repository alone.

## Inputs

- P2 gate passed: real DAL behind the contract, auth in every entry point, preview env vars
  configured.
- Data model with permissions and invariants (P0); for L3–L4 the first migration, the
  permission matrix and generated types (P0); contract v1 (P1b).
- For JSON in git (L1): [../json-in-git/README.md](../json-in-git/README.md).

## Steps

1. **Confirm the storage level.** Re-read `persistence:` and the step-up signals in
   [../categories/data-app.md](../categories/data-app.md). Stay at the lowest level that
   meets them: L1 JSON or Markdown in git, or Supabase for L3–L4. Record the choice and the
   signal that would make you step up under `## Decisions`.
2. **One source of truth for the shape.** For L3–L4 the SQL schema is the source: types are
   generated from it in CI and the zod contract is checked against them. For L1 the zod
   contract is the source and every data file is validated at build. Never keep two
   hand-written definitions.
3. **Migrations in the repository.** Every schema change is a committed migration file.
   Never change the production schema by hand in a dashboard; if it happened, capture the
   drift into a migration before anything else. Run production migrations from CI after
   merge (or Supabase's Git integration), never from the Vercel build command.
4. **Expand and contract, always.** A change that removes, renames or retypes something
   ships in separate PRs and deploys, so the running deployment keeps working at each
   step:
   1. *expand*: add the new column or table (nullable or with a default); deploy;
   2. *migrate*: code writes both, a backfill copies old to new; deploy; check the counts;
   3. *switch*: code reads only the new one; deploy;
   4. *contract*: a later PR drops the old one, once no deployed code uses it.

   Never put a destructive migration (drop, rename, type change, delete of rows) in the
   same PR as the code that stops using the old shape. Destructive migrations are one-way
   doors: they need the reviewer and the owner's yes on a plain summary of what data goes
   away ("this removes the old copy of your notes; everything was copied to the new place
   on <date> and the export from <date> still has it").
5. **Seed.** A seed script creates a small, realistic, non-personal data set from the
   fixtures. Seeds never run against production.
6. **Rebuild from zero in CI.** CI starts an empty database (Supabase local stack or a
   throwaway project; check current docs), applies all migrations, loads the seed and runs
   the contract round-trip test. For JSON in git, CI validates every data file and the
   build fails on any error, so a bad data commit never deploys.
7. **Access policies.** Write the P0 permission matrix as enforced rules:
   - L3 single owner: every read and write goes through the server-side session check;
     database credentials live only on the server; nothing is readable anonymously.
   - L4 `multi-user`: row-level security on every table in an exposed schema, one policy
     per operation, scoped to the authenticated role, the user-id lookup wrapped so it runs
     once per query, an index on every column a policy filters on. No allow-all policy. The
     privileged key never leaves the server.
8. **Policy tests in CI** against the rebuilt database: **as anonymous** (every protected
   read and write is denied) and, for L4, **as another user** (cannot read or change the
   first user's rows, including through views, functions and storage buckets). For L3 the
   anonymous test covers every Route Handler and Server Action.
9. **Preview never touches production data.** Previews use a Supabase branch, a separate
   project seeded from the repository, or the fixture DAL, never the production project.
   Make it a machine check: the env module refuses to start on Preview when the database
   URL points at the production project (its reference is not secret and can live in the
   code).
10. **Invariants.** Every invariant from the data model is enforced by a schema rule, a
    database constraint, an append-only check or a test. List the mapping in the data
    model doc.
11. **Backup and export.** On Supabase's free plan there are no automatic backups (check
    current terms), so a backup is required, not optional: a scheduled CI workflow that
    exports the data (logical dump or a JSON export through the DAL) to a place outside the
    project, and one restore of that export into the rebuilt CI database. For JSON in git,
    git history is the backup. Note what the backup does not cover (files in storage
    buckets, auth settings).
12. **Data export for the owner.** An export of the owner's data in an open format (JSON or
    CSV); P4 checks it.
13. **Serverless connections.** Use the provider's pooled connection mode for functions,
    with the client options that mode requires (check current docs).

## Outputs

- Storage level recorded with its step-up trigger.
- Migration files (or validated data files) in the repository; seed.
- CI job that rebuilds from zero, seeds and runs round-trip and policy tests.
- Access policies and their tests (anonymous; another user at L4).
- Preview isolation enforced by the env module.
- Invariant → enforcement mapping in the data model doc.
- Scheduled backup or export with one restore tried; owner data export.

## Pitfalls to load

```
node .agents/skills/web-coding/scripts/pitfalls.mjs query --category <c> --phase P3 --stack <s1,s2> .web-coding
```

Migrations are the strict zone: add `--files <changed paths>` and rerun with `--all` if
entries were omitted. Topics:
[../pitfalls/data-contract.md](../pitfalls/data-contract.md) (append-only checks, id
uniqueness, provenance),
[../pitfalls/auth-security.md](../pitfalls/auth-security.md) (missing policies, privileged
keys in the browser),
[../pitfalls/deploy.md](../pitfalls/deploy.md) (previews on production data, migrations in
the build, rollback that does not roll back the schema),
[../pitfalls/ci-testing.md](../pitfalls/ci-testing.md) (checks that pass silently),
[../pitfalls/json-in-git.md](../pitfalls/json-in-git.md) (L1).

## Category notes

- **showcase**: no P3 (L0).
- **content**: no database. CI validates every content file, a bad file fails the build,
  git history is the backup; these run inside P1b.
- **utility**: no server database (L2). Browser storage is read back through the contract;
  export and import are tested in P1b.
- **data-app**: full P3. `personal-system` (L1 to L3): JSON in git with build-time
  validation and append-only checks first; step up to Supabase only on a signal.
  `multi-user` (L4): row-level security on every table, policy tests as anonymous and as
  another user, preview branches. See [../categories/data-app.md](../categories/data-app.md).
- **trait `ai`**: stored conversations, documents and embeddings follow the data-app rules
  for their level; embeddings carry the owner and source id, and retrieval filters by
  owner inside the query. Store model output only after it parses with the contract, at
  the lowest trust level.
- **trait `user-content`**: moderation state is a column with a policy; deleted content is
  gone from queries and exports.

## Gate

- [ ] **G-P3-01** (CI) A CI job rebuilds storage from zero (all migrations or all data files), loads the seed and passes the contract round-trip test.
- [ ] **G-P3-02** (CI) The stored shape and the contract agree: regenerated types leave no diff, or (L1) the round-trip test covers every entity.
- [ ] **G-P3-03** (CI, one-way) The preview never reaches production data: an env module test shows startup is refused on Preview when the database URL is the production project's.
- [ ] **G-P3-04** (CI, one-way) Policy tests pass as anonymous: every protected read and write is denied.
- [ ] **G-P3-05** (CI, one-way) L4: policy tests pass as another user: no read or change of the first user's data. `[-]` with reason for L1 to L3.
- [ ] **G-P3-06** (CI, one-way) L4: a CI query shows row-level security enabled on every table in an exposed schema.
- [ ] **G-P3-07** (reviewer) Every invariant in the data model maps to a schema rule, constraint, append-only check or test, and the mapping is in the data model doc.
- [ ] **G-P3-08** (CI, reviewer) The backup or export runs on a schedule (required on Supabase's free plan), and one restore into the rebuilt CI database succeeded; the doc says what the backup does not cover.
- [ ] **G-P3-09** (owner, preview) What you entered on the preview is still there after a reload and on your other device.
- [ ] **G-P3-10** (reviewer, one-way) Every migration that drops, renames or retypes follows expand and contract: no destructive migration in the same PR as the code that stops using the old shape, and the owner said yes to its plain summary.

## ID changes from earlier versions

| Old (v0.2) | Now | Change |
|---|---|---|
| G-P3-01, -02 | same IDs | unchanged |
| G-P3-03 | G-P3-03 | `agent, preview` → `CI` (env module refuses production on Preview), `one-way` |
| G-P3-04 to -06 | same IDs | marked `one-way` |
| G-P3-07 | G-P3-07 | `agent` → `reviewer` |
| G-P3-08 | G-P3-08 | `agent, user` → `CI, reviewer`; scheduled backup required on the free plan |
| G-P3-09 | G-P3-09 | `user` → `owner` |
| — | G-P3-10 | new: expand and contract for destructive migrations |
