# P4 Launch

## Purpose

Put the site on its production address and make it operable by someone who did not build
it: domain, production environment, error tracking, README, data export, a rollback plan
that covers the database, a production smoke test, and a retro that feeds the pitfall
base. P4 is short but not optional: every category ends here. After it the site is in P5
(operate), see [p5-operate.md](p5-operate.md).

## Inputs

- The previous phase's gate passed (P1b for showcase, content, utility; P3 for data-app
  and trait `ai`).
- The owner has confirmed every feature on a preview.
- Production values for every env var (the owner sets secrets in the Vercel dashboard or
  through the environment's secret settings, never in chat).

## Steps

1. **Check the plans.** Confirm that the Vercel and Supabase plans fit the use: commercial
   use (trait `payments`), function time limits, scheduled job limits, inactivity pausing,
   log retention. Check the current terms; do not quote limits from memory. Record the
   plans and where billing is shown under `## Decisions`.
2. **Production environment.** Set every var from `.env.example` for Production; secrets
   that write or cost money exist in Production only, marked sensitive where the platform
   supports it. Redeploy production after the last change; the env module's startup
   validation must pass.
3. **Domain.** Add the custom domain with the DNS records Vercel shows for this project;
   remove stale records that point elsewhere; check that any CAA record allows Vercel's
   certificate issuer; keep a proxying DNS provider in DNS-only mode unless Vercel
   documents otherwise. Wait for HTTPS. The domain and the URL structure are one-way
   doors: once people link to them, changes need redirects that stay.
4. **Private sites** (trait `auth` without `public-seo`): the protection covers the
   **production domain** and Vercel's generated deployment URLs, not only previews. Add
   `noindex` and a disallowing `robots.txt`.
5. **Public sites** (trait `public-seo`): metadata base URL, titles and descriptions, Open
   Graph image, sitemap, robots, canonical URLs, checked on the production URL.
6. **Security headers** in the framework config for all routes, Route Handlers included:
   no framework banner, `nosniff`, frame denial, referrer policy, permissions policy; CSP
   and HSTS in production only. The production smoke test asserts them.
7. **Production migrations** run from CI after merge (or Supabase's Git integration),
   never from the Vercel build command; destructive changes follow expand and contract
   ([p3-database.md](p3-database.md)).
8. **Production smoke test.** Run the smoke e2e headless against the production URL, plus
   one real read and, where safe, one real write that is cleaned up. Link the run.
9. **Error tracking.** Do not rely on the host's runtime logs: their retention is short on
   most plans (check current terms). Add an error tracker that keeps errors long enough to
   act on them, with an alert that reaches the owner (email or phone), and an uptime check
   on the main page. Do not send user content, prompts or cookies to it by default. Trait
   `ai`: track cost and error rate per day and set a spend limit at the provider.
10. **Rollback plan that covers the database**, in `README.md` or `docs/runbook.md`:
    - code: Vercel's instant rollback or a redeploy of the previous commit;
    - what a code rollback does **not** undo: migrations, env vars, data written since,
      browser storage formats;
    - for each migration since the previous release: whether the previous code still works
      with the new schema (expand and contract says it should), and if not, the forward
      fix;
    - data: how to restore from the P3 backup or export, and who does each step.
11. **README.** Replace planning text with a current overview: what the site is, non-goals,
    structure, commands (`npm ci`, `npm run check`), how data is updated, where docs live,
    the decision log. Move old specs to an archive folder with a banner.
12. **Data export.** The owner runs the export once and opens the file. On Supabase's free
    plan, the scheduled backup from P3 has run at least once on production.
13. **Retro.** List what went wrong and what would have caught it earlier. Prefer a check
    (lint, test, CI step); otherwise write a `WCL-NNN` entry in
    `.web-coding/pitfalls.local.md`, run `node .agents/skills/web-coding/scripts/pitfalls.mjs lint .web-coding`,
    and offer to send general lessons upstream to `web-coding-skill`.
14. **Close the gate.** Collect the verifiers' results, set the items with who verified
    each, add the launch date under `## Decisions`, set `phase: P5`, commit, push and
    verify the push.

## Outputs

- Production deployment on the custom domain over HTTPS.
- Production env vars set; secrets scoped to Production.
- Security headers; access protection or discoverability as the traits need.
- Production smoke test run, linked.
- Error tracking with an alert path and an uptime check.
- Rollback plan covering code, migrations and data restore.
- Current README; archived planning docs.
- Data export verified; scheduled backup running where the free plan needs it.
- Retro done: checks added or `WCL` entries that lint clean.

## Pitfalls to load

```
node .agents/skills/web-coding/scripts/pitfalls.mjs query --category <c> --phase P4 --stack <s1,s2> .web-coding
```

Topics: [../pitfalls/deploy.md](../pitfalls/deploy.md) (protection scope, DNS and
certificates, rollback limits, migrations in the build, guessed plan limits),
[../pitfalls/auth-security.md](../pitfalls/auth-security.md) (headers, noindex),
[../pitfalls/docs-process.md](../pitfalls/docs-process.md) (stale README, archive
banners), [../pitfalls/remote-workflow.md](../pitfalls/remote-workflow.md) (merges and
pushes verified on the remote). Before launch, also run the pre-launch checklist in
[../review-kit.md](../review-kit.md).

## Category notes

- **showcase**: domain, discoverability, performance on the production URL, social
  previews. Rollback is a redeploy. G-P4-08 is `[-]` (L0, nothing stored).
- **content**: feed and sitemap checks on production, and a "how to add a post" section in
  the README. Git history is the export; say so for G-P4-08.
- **utility**: the production smoke test covers the core calculation with a known input.
  The export is the browser-data export from P1b, tried on production.
- **data-app**: full P4. A private `personal-system` checks protection on the production
  domain and `noindex`. `multi-user` adds account deletion, per-user export and a privacy
  note. The rollback plan covers data restore, not only code.
- **trait `ai`**: confirm the configured model IDs on production with a diagnostic check,
  set the provider spend limit, alert on cost and error rate.
- **trait `payments`**: one live checkout with a real low-value purchase, then refund it;
  confirm webhooks reach production.

## Gate

- [ ] **G-P4-01** (CI, owner, one-way) The production deployment of `main` serves on the custom domain over HTTPS (production smoke run), and you opened your address on your phone and on a computer and saw the site.
- [ ] **G-P4-02** (CI) The smoke e2e passes against the production URL; the run is linked in the PR or issue.
- [ ] **G-P4-03** (CI, one-way) The production deployment passed the env module's startup validation, and its tests show a production-only secret is refused on Preview.
- [ ] **G-P4-04** (reviewer, one-way) The rollback plan covers code rollback, what it does not undo (migrations, env vars, data), each migration since the last release, and data restore.
- [ ] **G-P4-05** (owner) You received a test error alert where you will notice it, and you know where to see errors and billing.
- [ ] **G-P4-06** (CI) The production smoke test asserts the security headers on a page and on a Route Handler.
- [ ] **G-P4-07** (CI, owner) Private sites: the smoke test gets the login (or 401) on the production domain and on a generated deployment URL, and in a private browser window you were asked for your code. Public sites: metadata, sitemap and robots load on production.
- [ ] **G-P4-08** (owner) You downloaded your data and could open the file. `[-]` with reason for L0.
- [ ] **G-P4-09** (reviewer) `README.md` describes the current site, commands and how data is updated; outdated planning docs are archived with a banner.
- [ ] **G-P4-10** (reviewer) The retro is done: each lesson became a check in the repository or a six-field `WCL` entry in `.web-coding/pitfalls.local.md`.
- [ ] **G-P4-11** (CI) L3 or higher on Supabase's free plan: the scheduled backup or export workflow has run green against production at least once.

## ID changes from earlier versions

| Old (v0.2) | Now | Change |
|---|---|---|
| G-P4-01 | G-P4-01 | `agent, user` → `CI, owner`, `one-way` |
| G-P4-02 | G-P4-02 | `CI, agent` → `CI` |
| G-P4-03 | G-P4-03 | `agent` → `CI` (env module validation), `one-way` |
| G-P4-04 | G-P4-04 | `agent` → `reviewer`, `one-way`; covers migrations |
| G-P4-05, -08 | same IDs | `user` → `owner`; error tracking instead of host logs |
| G-P4-06 | G-P4-06 | `agent` (`curl -sI`) → `CI` (smoke test asserts headers) |
| G-P4-07 | G-P4-07 | `user` → `CI, owner` |
| G-P4-09, -10 | same IDs | `agent` → `reviewer` |
| — | G-P4-11 | new: scheduled backup on the free plan |

## After launch: P5 operate

P5 has no one-time exit gate; its full recurring checklist lives in
[p5-operate.md](p5-operate.md). Run it on a schedule the owner chooses (monthly is a good
start) and after any incident: dependency and security updates (Next.js and Supabase
advisories; check current ones), the error tracker and uptime alerts, costs against the
plans, the backup ran and one restore still works, and migrations on real data follow expand
and contract. New work does not reopen P0–P4: it uses the `feature`, `redesign`, `bugfix`
and `upgrade` modes in `SKILL.md` section 2.
