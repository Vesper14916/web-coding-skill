# Categories and routing

Route before you build. A category is a **preset**: a template variant plus default traits.
The **traits** decide which rules, gates and pitfalls apply; a project switches more traits
on as it grows. The deciding question is: **where does the data live, and who writes it?**

## Categories

| Category | Typical sites | Default traits | Persistence | Phases |
|---|---|---|---|---|
| **showcase** | Homepage, portfolio, landing page, visual experiment | `public-seo` | L0 | P0 (light) → P1a → P1b → P4 |
| **content** | Blog, docs, academic page, knowledge base | `public-seo` | L1 | P0 (light) → P1a → P1b → P4 |
| **utility** | Calculator, converter, single-page tool | `public-seo` (L2 if it saves in the browser) | L0–L2 | P0 → P1a (waivable) → P1b (+ logic unit tests) → P4; P2–P3 only with `user-data` |
| **data-app** | Dashboard, personal system, CRUD app | `user-data` (+ `auth`; + `multi-user` at L4) | L1–L4 | P0 → P1a → P1b → P2 → P3 → P4 |
| **ai-app** | Chat, document Q&A, generation tool | `ai` | L0–L4 | P0 → P2 spike → P1a → P1b → P2 → P3 → P4 |

Any category with trait `ai` takes the ai-app phase order. After P4 every site is in P5
(operate): recurring checks, new work through the `feature`, `redesign` and `bugfix` modes.

## Stack (one supported path)

Every category uses the same golden path: Next.js App Router + TypeScript + Tailwind, a zod
contract, a data access layer (`server/dal/`), data in git (L0–L1) or Supabase (L3–L4),
Vercel with a preview per PR, GitHub Actions, Playwright headless. Showcase and content
sites use Next.js's default rendering on Vercel, which prerenders static pages; never set
`output: 'export'` on Vercel (it turns off `headers()`, `redirects()` and image
optimisation, so the template's security headers stop working). Read the installed Next.js
major version before relying on version-specific files (`middleware.ts` vs `proxy.ts`), and
check current docs for versions.

Other stacks (Astro, Vite, SQLite, D1, other hosts) are allowed but unsupported: say so
once, and expect the templates and pitfall checks not to fit.

## Traits

| Trait | Means | Switch on when |
|---|---|---|
| `auth` | Access is gated: a single-owner access gate or real logins | Anything is private, or anyone signs in |
| `multi-user` | Several people log in and see different data (row-level isolation, L4) | Two people must not see each other's data |
| `user-data` | The site stores data that visitors or the owner write at runtime | Anything is saved beyond the git repository |
| `ai` | The site calls an AI model | Any model call at runtime |
| `payments` | The site takes money | Any checkout or paid unlock (not on Vercel Hobby or GitHub Pages: check current terms) |
| `user-content` | Visitors publish content others see | Comments, posts, uploads shown to others; implies `auth` and `multi-user` |
| `public-seo` | Meant to be found: metadata, Open Graph images, sitemap, indexing | Public sites; off means `noindex` |

AI as a side feature of another category is not a category change: route by the main
purpose and switch on trait `ai` (a data-app with AI is `data-app` + `ai`).

### Persistence levels

Record the level with the category in `.web-coding/state.md` (`persistence:`).

| Level | Data | Implementation on the golden path |
|---|---|---|
| **L0** | None, or fixed in code | Typed content object in the repository |
| **L1** | Author-maintained content, read at build time | Markdown, MDX, JSON or JSONL in git, validated in CI |
| **L2** | The visitor's own data, in their browser only | Browser storage behind a client DAL; export and import |
| **L3** | Server-kept, one owner writes | Supabase (Postgres) with the server-side session check |
| **L4** | Many users, different people see different things | Supabase with Auth and row-level security |

Prefer L1 for personal sites; step up to L3 only when the data needs it. Supabase's free
plan has limits that matter for someone with many sites (active project cap, pause after
inactivity, no automatic backups: check current terms); P0 tells the owner, P3 and P4 add
the backup.

### Profiles

A profile is a named variant inside a category, recorded as `profile:` in `state.md`. One
exists: **`personal-system`** inside data-app (single owner, mostly written by the owner's
agents or scripts; `auth` as a single-owner gate, no `public-seo`; JSON in git first, four
layers, zod contract, append-only checks). Details: [data-app.md](data-app.md).

## Routing questions

Ask at most five, in this order, as multiple choice with an "I'm not sure" option, in the
owner's language. Stop as soon as the category and traits are clear.

1. **Do visitors save anything?**
   No → showcase, content or utility. Yes, only on their own device → utility (L2). Yes,
   and it must follow them across devices or be seen by others → data-app (`user-data`).
2. **Who writes the content, and how often does it change?**
   The owner, regularly, as articles or records → content (L1), or data-app
   `personal-system` when the records are structured and updated by agents or scripts.
   Rarely changes → showcase.
3. **Are visitors there to read or to use something?**
   Read → showcase or content. Use (enter something, get a result) → utility, or data-app
   when results are stored on a server.
4. **Do they log in, and do different people see different things?**
   Only the owner → `auth` (single-owner gate), data-app `personal-system`, L1 or L3.
   Different people see different things → `auth` + `multi-user`, L4.
5. **Does it call AI or take payments?**
   AI is the main value → ai-app; AI is a side feature → trait `ai` on the category.
   Payments → trait `payments`.

## Boundary rules

- **utility vs data-app**: a utility is input → process → output with nothing kept on a
  server. Once results must sync across devices or be shared by link, it is a data-app.
- **content vs data-app**: content is prose or pages one author publishes. Structured
  records with invariants, status changes or machine writers make it a data-app
  `personal-system`, even if it is still JSON in git.
- **data-app vs ai-app**: if removing the AI leaves a useful app, it is a data-app with
  trait `ai`. If nothing useful is left, it is an ai-app.
- **showcase vs content**: if adding a page should mean adding one file without touching
  layout code, it is content.

## Decision procedure

1. Ask the routing questions; map answers with the tables and boundary rules.
2. **When unsure, choose the lower category** (showcase → content → utility → data-app),
   the lower persistence level and fewer traits. Building less first is cheaper than
   removing a backend nobody needed.
3. Write the decision in `state.md`: frontmatter `category`, `profile`, `traits`,
   `persistence`, `stack`; under `## Routing decision` one line on why for each.
4. Tell the owner in three plain lines (what kind of site, what it keeps and who writes it,
   what it is built with) and ask for a yes before initialising.

## Upgrade path

Upgrades are a documented path, not a rewrite. Each step adds traits, a phase or a layer;
the contract and the DAL interface stay, only the DAL implementation changes:

| From → to | Trigger | What to add |
|---|---|---|
| showcase → content | Pages start being added regularly | Content files with a schema and CI validation |
| content → utility | Visitors need to compute or enter something | Pure logic module with unit tests; browser storage with export |
| utility → data-app | Data must follow the user across devices, or be shared | `user-data`; contract for stored data; P2 (real DAL, auth), P3 (storage) |
| data-app L1 → L3 → L4 | Storage signals (see [data-app.md](data-app.md)) | Supabase behind the same DAL; for L4 `multi-user` and row-level security |
| any → trait `ai` | The site starts calling a model | P2 spike, evaluation set, cost ceiling |
| any → trait `payments` | The site takes money | Hosted checkout, webhook verification, a live purchase test in P4 |

Record each upgrade under `## Decisions` with the date and the trigger, update `category:`,
`traits:` and `persistence:`, and re-enter the first phase the change adds.

## Category files

Each category has a file: [showcase.md](showcase.md), [content.md](content.md),
[utility.md](utility.md), [data-app.md](data-app.md), [ai-app.md](ai-app.md). Each covers
what belongs in it and the boundary cases, the golden-path specifics, persistence, what
each phase means there, gate additions, traits and the upgrade path. The "Category notes"
section of each phase file summarises the same trimming:
[p0-define.md](../phases/p0-define.md), [p1a-explore.md](../phases/p1a-explore.md),
[p1b-frontend.md](../phases/p1b-frontend.md), [p2-backend.md](../phases/p2-backend.md),
[p3-database.md](../phases/p3-database.md), [p4-launch.md](../phases/p4-launch.md).
