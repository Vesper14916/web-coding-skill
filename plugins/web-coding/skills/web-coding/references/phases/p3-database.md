# P3 Database

## Purpose

Make the data durable and safe: storage chosen for the persistence level, schema changes as
migrations in the repository, seed data, access policies with tests, and previews that can
never touch production data. P3 is the highest-risk phase for data-app: a missing policy or a
preview wired to production loses or leaks real data. Everything here must be rebuildable
from the repository alone.

## Inputs

- P2 gate passed: API implements the contract, auth in every entry point, preview env vars
  configured.
- Data model with permissions and invariants (P0), contract v1 (P1).
- The storage choice for the persistence level, from
  [../categories/data-app.md](../categories/data-app.md) (step-up path); for JSON-in-git,
  [../json-in-git/README.md](../json-in-git/README.md).

## Steps

1. **Confirm the storage level.** Re-read the persistence level in `state.md` and the
   step-up signals in the category file. Pick the lowest storage that meets them. Record
   the choice and the signal that would make you step up under `## Decisions`.
2. **Keep the contract as the single source of truth**, or derive it. Either the zod
   contract defines the stored shape and the storage schema is written to match (with a
   test that round-trips fixtures through storage), or the database schema is the source
   and types are generated from it in CI. Never maintain two hand-written definitions.
3. **Migrations in the repository.** Every schema change is a migration file committed in
   the repository. Never change the production schema by hand in a dashboard; if it
   happened, capture the drift into a migration before anything else. Destructive changes
   (drop, rename, type change) follow expand → migrate → contract across separate deploys,
   so the previous deployment still works against the new schema.
4. **Seed.** A seed script or file creates a small, realistic, non-personal data set from
   the fixtures. Seeds never run against production.
5. **Rebuild from zero in CI.** CI starts an empty database (or an empty data directory),
   applies all migrations, loads the seed, runs the contract round-trip test. For
   JSON-in-git, CI validates every data file and the build fails on any error, so a bad
   data commit never deploys.
6. **Access policies.** Write the permission model from P0 as enforced rules:
   - L3 single user: every read and write path goes through the server-side session check;
     storage credentials live only on the server; nothing is readable anonymously.
   - L4 multi-user: enable row-level security on every table in an exposed schema, write
     one policy per operation, scope policies to the authenticated role, wrap the user-id
     function so it is evaluated once per query, index every column a policy filters on.
     No policy that allows everything. The privileged key never leaves the server.
7. **Policy tests.** Run them in CI against the rebuilt database: as anonymous (every
   protected read and write is denied) and as a second user (cannot read or change the
   first user's rows). For L3, the anonymous test covers every API route.
8. **Isolate previews.** Preview deployments use a separate database, a database branch
   created from the repository's migrations, or the seed data set, never production. Check
   the preview's connection target by host name (not by printing secrets).
9. **Invariants.** Every invariant from the data model is enforced by a schema rule, a
   database constraint, an append-only check or a test. List the mapping in the data model
   doc.
10. **Backup and restore.** Write down how data is backed up (platform backups, scheduled
    logical dumps, or git history for JSON-in-git) and do one restore into a non-production
    target. Note what the backup does not cover (files in object storage, auth settings).
11. **Data export.** Provide an export of the user's data in an open format (JSON or CSV);
    P4 checks it.
12. **Connection settings for serverless hosting.** Use the provider's pooled connection
    mode for serverless functions, with the client options that mode requires, and a small
    per-instance pool. Check current docs for the exact settings.

## Outputs

- Storage chosen and recorded, with the step-up trigger.
- Migration files (or validated data files) in the repository; seed.
- CI job that rebuilds from zero, seeds and runs round-trip and policy tests.
- Access policies and their tests (anonymous, second user).
- Preview isolation documented and checked.
- Invariant → enforcement mapping in the data model doc.
- Backup and restore steps, tried once; data export.

## Pitfalls to load

```
node <skill-dir>/scripts/pitfalls.mjs query --category <c> --phase P3 --stack <s> .web-coding
```

Add each active module's `references/` directory. Topics:

- [../pitfalls/data-contract.md](../pitfalls/data-contract.md): append-only checks,
  canonical comparison, id uniqueness, provenance levels, schema versions.
- [../pitfalls/auth-security.md](../pitfalls/auth-security.md): missing row-level policies,
  privileged keys in the browser, unverified sessions on the server.
- [../pitfalls/deploy.md](../pitfalls/deploy.md): previews on production data, migrations
  run from the build command, rollback that does not roll back the schema.
- [../pitfalls/ci-testing.md](../pitfalls/ci-testing.md): checks that pass silently when
  the baseline is missing, tests coupled to live data.
- [../pitfalls/remote-workflow.md](../pitfalls/remote-workflow.md): data commits mixed with
  code, parallel writers to one data file.

## Category notes

- **showcase**: no P3 (L0).
- **content**: no database. P3's ideas still apply to the content files: CI validates every
  file against the schema, a bad file fails the build, git history is the backup. Run the
  relevant checks inside P1.
- **utility**: no server database (L2). The browser storage is read back through the
  contract schema; export and import are tested in P1.
- **data-app**: full P3. `personal-system` (L1 to L3): JSON-in-git with build-time
  validation and append-only checks first; step up to SQLite, then Postgres, only on a
  signal. Multi-user (L4): row-level security on every table, policy tests as anonymous
  and as another user, preview database branches. Details and the step-up path:
  [../categories/data-app.md](../categories/data-app.md).
- **ai-app**: stored conversations, documents and embeddings follow the data-app rules for
  their level. Store model output only after it parses with the contract schema, mark it
  with the lowest trust level, and keep per-user cost records if there is a cost ceiling.

## Gate

- [ ] **G-P3-01** (CI) A CI job rebuilds storage from zero (all migrations or all data files), loads the seed and passes the contract round-trip test.
- [ ] **G-P3-02** (CI) Stored shape and contract agree: generated types are up to date (regeneration leaves no diff) or the round-trip test covers every entity.
- [ ] **G-P3-03** (agent, preview) The preview's storage target is not production (checked by host or branch name, recorded in the PR).
- [ ] **G-P3-04** (CI) Policy tests pass as anonymous: every protected read and write is denied.
- [ ] **G-P3-05** (CI) Policy tests pass as a second user: no read or change of another user's data (L4 only; mark N/A with reason for L1 to L3).
- [ ] **G-P3-06** (CI) Row-level security is enabled on every table in an exposed schema, checked by a query in CI (L4 only).
- [ ] **G-P3-07** (agent) Every invariant in the data model maps to a schema rule, constraint, append-only check or test, and the mapping is in the data model doc.
- [ ] **G-P3-08** (agent, user) Backup steps are written down and one restore into a non-production target succeeded.
- [ ] **G-P3-09** (user, preview) Data entered or committed on the preview persists after reload and is visible from a second device.
