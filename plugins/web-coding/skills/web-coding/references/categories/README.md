# Categories and routing

Route before you build. The category decides the default stack, which phases run, and which
gates and pitfalls apply. The deciding question is: **where does the data live, and who
writes it?**

## Categories

| Category | Typical sites | Default stack | Persistence | Phases |
|---|---|---|---|---|
| **showcase** | Homepage, portfolio, landing page, visual experiment | Astro, static output | L0 | P0 (light) → P1 → P4 |
| **content** | Blog, docs, academic page, knowledge base | Astro Content Collections, content in git | L1 | P0 (content schema) → P1 → P4 |
| **utility** | Calculator, converter, single-page tool | Vite + React + TypeScript, browser storage | L0 or L2 | P0 → P1 (+ logic unit tests) → P4 |
| **data-app** | Dashboard, personal system, CRUD app | Next.js + zod contract; storage steps up: JSON-in-git → SQLite/D1 → Supabase | L1 to L4 | P0 → P1 → P2 → P3 → P4 |
| **ai-app** | Chat, document Q&A, generation tool | Next.js, keys server-side only | L0 when stateless; L2 to L4 when it stores anything | P0 → P2 spike → P1 → P2 → P3 → P4 |

Stacks are defaults, not requirements. A module in `.web-coding/modules.json` may replace
any of them (see [../modules.md](../modules.md)). Check current docs for framework versions.

### Modifiers

Modifiers stack on any category and add risks and steps without changing the phase spine.

- **`+commerce`**: payments through a hosted checkout; never handle card data. Not on hosts
  whose terms exclude commercial use (check the current terms of the chosen host and plan).
  Adds webhook verification in P2 and a live purchase test in P4.
- **`+community`**: user-generated content from many people. Forces **data-app** with
  multi-user auth and row-level security (L4). Adds moderation, reporting, abuse rate
  limits and a privacy note.

AI used as a side feature of another category is not a modifier: route by the main purpose,
and apply the ai-app notes in the phase files to the AI part (keys server-side, a small
evaluation set, cost ceiling).

### Persistence levels

Record the level with the category in `.web-coding/state.md` (`persistence:`).

| Level | Data | Typical implementation | Backend / database |
|---|---|---|---|
| **L0** | None, or fixed in code | Static pages | Neither |
| **L1** | Author-maintained content, read at build time | Markdown, MDX, JSON or JSONL in git, validated in CI | Neither: git is the database, CI is the constraint |
| **L2** | The visitor's own data, in their browser only | localStorage, IndexedDB, file import/export | Neither; provide export, browsers can evict storage |
| **L3** | Server-kept, one user or one admin writes | SQLite-compatible hosted database or a small Postgres, simple auth | Both |
| **L4** | Many users, different people see different things | Postgres with row-level security and an auth provider | Both, and access policies are the main risk |

### Profiles

A profile is a named variant inside a category, recorded as `profile:` in `state.md`.
This release defines two, both inside data-app:

- **`personal-system`**: single user, mostly written by the owner's agents or scripts;
  JSON-in-git first, access gate, four layers, zod contract, append-only checks.
- **`multi-user`**: accounts, per-user data, row-level security (L4).

Details: [data-app.md](data-app.md).

## Routing questions

Ask at most five, in this order, as multiple choice with an "I'm not sure" option. Stop as
soon as the category is clear.

1. **Do visitors save anything?**
   No → showcase, content or utility. Yes, only on their own device → utility (L2). Yes,
   and it must follow them across devices or be seen by others → data-app.
2. **Who writes the content, and how often does it change?**
   The owner, regularly, as articles or records → content (L1), or data-app
   `personal-system` when the records are structured and updated by agents or scripts.
   Rarely changes → showcase.
3. **Are visitors there to read or to use something?**
   Read → showcase or content. Use (enter something, get a result) → utility, or data-app
   when results are stored on a server.
4. **Do they log in, and do different people see different things?**
   Yes → data-app, L4, row-level security mandatory. Only the owner logs in → data-app
   `personal-system`, L3 or L1 with an access gate.
5. **Does it call AI or take payments?**
   AI is the main value → ai-app. Payments → add `+commerce`.

## Boundary rules

- **utility vs data-app**: a utility is input → process → output with nothing kept on a
  server. Once results must sync across devices or be shared by link, it is a data-app.
- **content vs data-app**: content is prose or pages one author publishes. Structured
  records with invariants, status changes or machine writers make it a data-app
  `personal-system`, even if it is still JSON in git.
- **data-app vs ai-app**: if removing the AI leaves a useful app, it is a data-app with an
  AI feature. If nothing useful is left, it is an ai-app.
- **showcase vs content**: if adding a page should mean adding one file without touching
  layout code, it is content.

## Decision procedure

1. Ask the routing questions; map answers with the table and boundary rules.
2. **When unsure, choose the lower category** (showcase → content → utility → data-app) and
   the lower persistence level. Building less first is cheaper than removing a backend
   nobody needed.
3. Write the decision in `state.md` under `## Routing decision`: category, modifiers,
   profile, persistence level, stack, and one line on why for each.
4. Tell the user in three lines (category and modifiers, persistence level, stack) and ask
   for confirmation before initialising.

## Upgrade path

Upgrades are a documented path, not a rewrite. Each step adds one phase or one layer:

| From → to | Trigger | What to add |
|---|---|---|
| showcase → content | Pages start being added regularly | Content collections with a schema and CI validation |
| content → utility | Visitors need to compute or enter something | Pure logic module with unit tests; browser storage with export |
| utility → data-app | Data must follow the user across devices, or be shared | Contract for stored data, P2 (API, auth), P3 (storage) |
| data-app L1 → L3 → L4 | Storage signals (see [data-app.md](data-app.md)) | Storage step-up; for L4 auth provider and row-level security |
| any → ai-app | AI becomes the main value | P2 spike, evaluation set, cost ceiling |

Record each upgrade under `## Decisions` in `state.md` with the date and the trigger, change
`category:` and `persistence:`, and re-enter the first phase the new category adds.

## Category files

Each category has a detailed file: [showcase.md](showcase.md), [content.md](content.md),
[utility.md](utility.md), [data-app.md](data-app.md), [ai-app.md](ai-app.md). Each covers
what belongs in the category and the boundary cases, default stack and alternatives,
persistence, what each phase means there, gate additions, upgrade path, modifiers and the
pitfall query. The "Category notes" section of each phase file summarises the same
trimming: [p0-define.md](../phases/p0-define.md), [p1-frontend.md](../phases/p1-frontend.md),
[p2-backend.md](../phases/p2-backend.md), [p3-database.md](../phases/p3-database.md),
[p4-launch.md](../phases/p4-launch.md).
