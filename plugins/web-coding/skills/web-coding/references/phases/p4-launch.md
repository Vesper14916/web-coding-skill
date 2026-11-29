# P4 Launch

## Purpose

Put the site on its production address and make it operable by someone who did not build
it: domain, production environment, monitoring, README, data export, a written rollback,
and a retro that feeds the pitfall base. P4 is short but not optional: every category ends
here.

## Inputs

- The previous phase's gate passed (P1 for showcase, content, utility; P3 for data-app and
  ai-app).
- The user has confirmed every feature on a preview.
- Production values for every env var (the user sets them in the platform dashboard).

## Steps

1. **Choose the plan.** Confirm the hosting and database plans fit the use: check the
   platform's current terms for commercial use, function time limits, scheduled job limits
   and free-tier inactivity pausing. Record the plan and where billing is shown in
   `state.md`.
2. **Production environment.** Set every var from `.env.example` for Production. Secrets
   that write or cost money exist in Production only. Mark them sensitive where the
   platform supports it. Deploy production fresh after the last change.
3. **Domain.** Add the custom domain with the DNS records the platform shows for this
   project; remove stale records that point elsewhere; check any CAA record allows the
   platform's certificate issuer; keep a proxying DNS provider in DNS-only mode unless the
   platform documents otherwise. Wait for HTTPS.
4. **Access for private sites.** If the site is private (personal system, internal tool),
   confirm the protection covers the **production domain**, not only previews, and that the
   platform's generated deployment URLs are protected too. Test in a private browser window.
   Add `noindex` and a disallowing `robots.txt`.
5. **Public sites: discoverability.** Metadata base URL, titles and descriptions, Open Graph
   image, sitemap, robots, canonical URLs. Check with the preview and production URLs.
6. **Security headers.** Set them in the framework config for all routes, API included:
   no framework banner header, `nosniff`, frame denial, referrer policy, permissions
   policy; CSP and HSTS in production only. Check with `curl -sI` on a page and an API
   route.
7. **Production migrations.** Run schema migrations from CI after merge (or the database
   provider's Git integration), never from the hosting build command. Destructive changes
   follow expand → migrate → contract.
8. **Production smoke test.** Run the smoke e2e against the production URL (headless), plus
   one real read and, where safe, one real write. Record the output in the PR or issue.
9. **Monitoring.** At minimum: where logs are, an error alert that reaches the user, and an
   uptime check on the main page. For ai-app, track cost and latency per day. Do not send
   user content or cookies to monitoring by default.
10. **Rollback, written down.** In `README.md` or `docs/runbook.md`: how to roll back code
    (the platform's rollback or redeploy of the previous commit), what a code rollback does
    **not** undo (schema, env vars, data), how to restore data (P3 backup steps), and who
    does each step.
11. **README.** Replace any planning text with a current overview: what the site is,
    non-goals, structure, commands (`npm ci`, `npm run check`), how data is updated, where
    docs live, decision log. Move old specs to an archive folder with a banner.
12. **Data export.** The user runs the export once and opens the file.
13. **Retro.** List what went wrong in this project and what would have caught it earlier.
    Write each lesson as a `WCL-NNN` entry in `.web-coding/pitfalls.local.md`, run
    `node <skill-dir>/scripts/pitfalls.mjs lint .web-coding`, and offer to send general
    lessons upstream as a PR to `web-coding-skill`.
14. **Close the state.** Mark the P4 gate items `[x]` in `state.md` with who verified each,
    add the launch date under `## Decisions`, commit, push and verify the push.

## Outputs

- Production deployment on the custom domain over HTTPS.
- Production env vars set; secrets scoped to Production.
- Security headers; access protection or discoverability as the category needs.
- Production smoke test output.
- Monitoring and alert path.
- Rollback and restore runbook.
- Current README; archived planning docs.
- Data export verified.
- Retro entries in `.web-coding/pitfalls.local.md`, lint passing.

## Pitfalls to load

```
node <skill-dir>/scripts/pitfalls.mjs query --category <c> --phase P4 --stack <s> .web-coding
```

Add each active module's `references/` directory. Topics:

- [../pitfalls/deploy.md](../pitfalls/deploy.md): production protection scope, DNS and
  certificates, rollback limits, migrations in the build, plan limits that were guessed.
- [../pitfalls/auth-security.md](../pitfalls/auth-security.md): headers, noindex, sensitive
  content in HTML.
- [../pitfalls/docs-process.md](../pitfalls/docs-process.md): stale README, decision log,
  archive banners.
- [../pitfalls/remote-workflow.md](../pitfalls/remote-workflow.md): merges and pushes
  verified on the remote.

## Category notes

- **showcase**: focus on domain, discoverability, performance on the production URL, and
  social previews. Rollback is a redeploy. No data export (L0). If it is commercial, check
  the host's terms.
- **content**: add RSS or sitemap checks on production, and a "how to add a post" section
  to the README. Git history is the export; say so.
- **utility**: production smoke test covers the core calculation with a known input. The
  export is the browser-data export from P1; test it on production.
- **data-app**: full P4. A private personal system checks access protection on the
  production domain and noindex. Multi-user adds account deletion and data export per user,
  and a privacy note. The runbook covers data restore, not only code rollback.
- **ai-app**: confirm model IDs on production with the diagnostic check, set spend limits
  at the provider, and alert on cost and error rate.
- **+commerce**: run one live checkout with a real low-value purchase and refund it;
  confirm webhooks reach production.

## Gate

- [ ] **G-P4-01** (agent, user) The site serves on the production domain over HTTPS from a deployment of `main`.
- [ ] **G-P4-02** (CI, agent) The smoke e2e passes against the production URL; the output is linked in the PR or issue.
- [ ] **G-P4-03** (agent) Every var in `.env.example` is set for Production, and production-only secrets are absent from Preview.
- [ ] **G-P4-04** (agent) The rollback runbook covers code rollback, what it does not undo, and data restore.
- [ ] **G-P4-05** (user) The user received a test alert from monitoring and knows where logs and billing are.
- [ ] **G-P4-06** (agent) `curl -sI` on a page and an API route shows the security headers.
- [ ] **G-P4-07** (user) Private sites: a private browser window gets the login on the production domain and on a generated deployment URL. Public sites: metadata, sitemap and robots load on production.
- [ ] **G-P4-08** (user) The user ran the data export and opened the file (N/A for L0, with reason).
- [ ] **G-P4-09** (agent) `README.md` describes the current site, commands and data updates; outdated planning docs are archived with a banner.
- [ ] **G-P4-10** (agent) Retro entries are in `.web-coding/pitfalls.local.md` and `pitfalls.mjs lint .web-coding` passes.
