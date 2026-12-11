# content

Sites one author (or a small editorial group) publishes to over a long time: a blog,
documentation, an academic homepage with publications and talks, a knowledge base, a
research archive, a newsletter archive. Success means publishing stays cheap: adding an
item is adding one file, and nothing breaks as the collection grows. Default traits:
**`public-seo`**. Persistence: L1. Phases: **P0 (light) → P1a → P1b → P4**. Content lives
in git; git is the database and CI is the constraint, so there is no P2 or P3.

## When this category applies

- The owner writes prose or pages regularly, and visitors read.
- Items share a shape (post, paper, talk, doc page) and appear in lists, tags and feeds.
- Changes reach the site through a commit and a rebuild, and that delay is acceptable.

## What does not belong here

| Looks like content, but | Route to | Why |
|---|---|---|
| A few pages that rarely change | [showcase](showcase.md) | No collection, no schema needed |
| Records with status, references and invariants, written by agents or scripts | [data-app](data-app.md) `personal-system` | Needs a contract with dataset rules and append-only checks, even if still JSON in git |
| Visitors comment, like or post | see "Boundary cases" | User data does not belong in a static site |
| The main page is an interactive tool | [utility](utility.md) | Input → output logic needs unit tests |
| Answers generated from the documents | [ai-app](ai-app.md) | Model output is the value |

Boundary cases:

- **Blog with comments** stays content when comments are a third-party embed (a hosted
  comment service or a discussion system backed by the git host). Record that the service
  keeps the data, check its moderation and privacy settings, and load it lazily. Own
  comment storage, accounts and moderation mean trait `user-content` (with `auth` and
  `multi-user`): it becomes a [data-app](data-app.md) at L4, and the blog one part of it.
- **Academic page with a publication list** is content: publications are a collection
  (title, authors, venue, year, links, DOI) validated by a schema. A citation file
  (BibTeX, CSL JSON) can be the source, converted at build time by a validating script.
- **Research archive updated by agents** (experiment logs, daily notes with statuses) is
  data-app `personal-system`: machine writers and invariants decide it.
- **Docs site with search** stays content: build a static search index at build time.

## Golden path here

- Next.js App Router + TypeScript + Tailwind on Vercel, default rendering: content pages
  are prerendered at build (`generateStaticParams`). **Never `output: 'export'` on Vercel**
  (it disables `headers()`, `redirects()` and image optimisation).
- Content as Markdown or MDX files (prose) and JSON or YAML (data collections) under
  `content/`, one zod schema per collection, validated by `npm run validate` in CI and
  before every build. Check current Next.js docs for the Markdown or MDX loading options
  the installed major supports.
- Pages read collections only through the DAL (`server/dal/posts.ts`, …), which reads and
  parses the files. The fixture implementation and the real one are the same files.
- Feed, sitemap and robots as Next.js route files (`app/sitemap.ts`, `app/robots.ts`, a
  feed Route Handler), prerendered.
- A git-backed CMS for a non-technical co-author is allowed if it commits to the same
  files: same schema, same CI. Astro, Starlight and other static generators are
  unsupported alternatives: say so once.

## Persistence

L1. Every item is a file in git; every file is validated in CI; a bad file fails the
build, so Vercel keeps serving the last good deployment. Git history is the backup and the
export. Third-party services (comments, newsletter, analytics) keep their own data; list
each under `## Decisions`.

## Phases in content

### P0 Define (light: the content schema)

The content schema **is** the contract. In P0:

1. **List the collections** (for example `posts`, `publications`, `talks`, `docs`) and, for
   each, the fields with types, required or optional, and limits: title length, slug
   pattern, ISO dates, tags from a closed list or a free list with a length bound, a
   `draft` flag, language, canonical URL for cross-posts.
2. **Write the schemas** with `.strict()` objects (unknown frontmatter keys fail), and
   dataset rules in the validate script: slugs unique, references between collections
   exist (an author, a series), dates not in the future unless `draft`.
3. **Fixtures**: three real items per collection, one long item, one with every optional
   field missing, and invalid fixtures (unknown key, missing title, bad date).
4. **Editorial workflow in git**, written in `AGENTS.md` or `docs/editing.md`: one item
   per PR or a `content:` commit prefix; branch → preview → merge; drafts are files with
   `draft: true` excluded from lists, feeds and the sitemap; images next to the item or in
   one media folder, with size limits. An agent or script that writes content follows the
   same section.
5. **Decide the third-party parts** (comments, newsletter, search service) and write them
   as non-goals for the site's own backend.
6. **URL policy**: the slug and date format of URLs, and that published URLs never change
   (redirects if they must). URL structure is a one-way door.

G-P0-04 here means: the data model says the owner (and named agents) write every
collection through git, visitors read, and nothing is written at runtime.

### P1a Explore

Show a list page and an item page with a long real item in each direction; reading comfort
(line length, type size, code and maths rendering) is part of the comparison.

### P1b Frontend

- Build list, tag or category, detail, archive and 404 pages from the collections; search
  as a static index if needed.
- **SEO and feeds** (`public-seo`): per-page title and description from frontmatter,
  canonical URLs, Open Graph image (generated or per item), RSS or Atom feed, sitemap. Set
  the site URL once in config, exclude drafts from feeds and the sitemap, return real 404s.
- **Academic pages**: publication list sorted and grouped by year, each item with stable
  links (DOI, preprint, code, slides), structured metadata for scholarly indexing where
  the owner wants it (check current docs of the indexer), a downloadable CV if listed.
- **Reading**: readable line length, code blocks and maths rendered at build time, `alt`
  text from frontmatter (a required field), dark mode if the chosen direction has it.
- **CI validates every content file** on every PR; freeze the content schema at v1 at the
  end of P1b (G-P1B-09; later changes are their own PR with a migration script for
  existing files).
- Smoke e2e: home, one list, one item, the feed URL and the sitemap URL respond.

### P2 and P3

Skipped. P3's ideas run inside P1b against files: validation, a failing build on bad
data, git history as backup. A form or comment proxy is a recorded exception.

### P4 Launch

Feeds and sitemap checked on production; a "how to add a post" section in the README that
someone else could follow; old URLs redirected if the site replaces another. G-P4-08: git
history is the export; say so and mark the item with that note.

## Gate additions

Inside existing gate IDs:

- **G-P0-04**: every collection has its writer named; no runtime writes.
- **G-P0-05**: every content file parses with its collection schema; invalid fixtures fail.
- **G-P1B-01**: list, tag, detail and 404 pages exist for each collection.
- **G-P1B-09**: the content schema is frozen at v1 with a changelog entry.
- **G-P4-07**: feed, sitemap and robots load on production, drafts absent from all three.
- **G-P4-09**: README has the "how to add a post" section and the editorial workflow.

One new gate item, because "add one file" is the category's acceptance test:

- [ ] **G-P1B-CONT-01** (CI, reviewer, preview) A PR that adds one new item as a single file (written by following only the editing guide) changes no code, and the e2e run on its preview finds the item in its list, its tag page, the feed and the sitemap.

## Traits

- **`public-seo`** (default on): feeds, sitemap and metadata as above. Off (an internal
  knowledge base): `noindex`, and `auth` if it needs a gate.
- **`user-content`**: own comments or posts from visitors imply `auth` and `multi-user`
  and make it a data-app at L4 (see the comments boundary case).
- **`payments`**: selling a book, a course or a download links to a hosted checkout; no
  card data. Not on GitHub Pages or Vercel Hobby (check current terms).
- **`ai`**: questions answered from the content add the P2 spike; if that becomes the main
  value, re-route to ai-app.

## Upgrade path

| To | Trigger | What to add |
|---|---|---|
| [data-app](data-app.md) `personal-system` | Items get statuses, references and machine writers | Zod contract with dataset rules, append-only checks, access gate if private |
| [data-app](data-app.md) with `user-content` | Own comments, accounts, user posts | `auth`, `multi-user`, row-level security, moderation (L4) |
| [utility](utility.md) | Visitors need an interactive tool on a page | A pure logic module with unit tests, as a client component |
| [ai-app](ai-app.md) | Questions answered from the content become the main value | P2 spike, evaluation set, cost ceiling |

## Pitfalls to load

```
node .agents/skills/web-coding/scripts/pitfalls.mjs query --category content --phase <P> --stack nextjs,json-in-git,vercel .web-coding
```

Topics: [../pitfalls/data-contract.md](../pitfalls/data-contract.md) (strict schemas,
limits, null vs empty), [../pitfalls/frontend.md](../pitfalls/frontend.md) (metadata,
sitemap, canonical URLs, robots, soft 404, images),
[../pitfalls/ci-testing.md](../pitfalls/ci-testing.md) (validation that cannot fail
silently), [../pitfalls/docs-process.md](../pitfalls/docs-process.md) (editing guide kept
current), [../pitfalls/remote-workflow.md](../pitfalls/remote-workflow.md) (several
writers on one repository).
