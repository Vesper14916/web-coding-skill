# content

Sites one author (or a small editorial group) publishes to over a long time: a blog,
documentation, an academic homepage with publications and talks, a knowledge base, a
research archive, a newsletter archive. Success means publishing stays cheap: adding an
item is adding one file, and nothing breaks as the collection grows. Phases:
**P0 (content schema) → P1 → P4**. Content lives in git (L1); git is the database and CI
is the constraint, so there is no P2 or P3.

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
  keeps the data, check its moderation and privacy settings, and load it lazily. If the
  user wants own comment storage, accounts and moderation, it is
  [data-app](data-app.md) `+community` at L4, and the blog becomes one part of it.
- **Academic page with a publication list** is content: publications are a collection
  (title, authors, venue, year, links, DOI) validated by a schema. A citation file
  (BibTeX, CSL JSON) can be the source, converted at build time with a validating script.
- **Research archive updated by agents** (experiment logs, daily notes with statuses) is
  data-app `personal-system`: machine writers and invariants decide it.
- **Docs site with search** stays content: build a static search index at build time.

## Default stack

- **Astro with Content Collections**: Markdown or MDX for prose, JSON or YAML for data
  collections, a schema per collection (Astro uses zod for collection schemas). Static
  output, preview deploys per PR. Check current docs for the collection API, which has
  changed between major versions.
- **Alternatives**, recorded in `state.md` if chosen:

  | Stack | Use when | Watch for |
  |---|---|---|
  | Starlight (Astro docs theme) | Documentation | Keep its conventions; do not fork the theme |
  | Next.js with MDX | The site will grow into a data-app | More moving parts; keep it static until P2 is needed |
  | A git-backed CMS on top of Astro | A non-technical co-author edits in a browser | It commits to the repository: same schema, same CI |

- Modules: `stack:astro`, `stack:<host>`, `concern:visual-design` (layout and typography,
  usually `frontend-design:frontend-design`), `concern:a11y`, `concern:e2e-testing`. See
  [../modules.md](../modules.md).

## Persistence

L1. Every item is a file in git; every file is validated in CI; a bad file fails the
build, so the host keeps serving the last good deployment. Git history is the backup and
the export. Third-party services (comments, newsletter, analytics) keep their own data;
list each in `state.md`.

## Phases in content

### P0 Define (content schema)

The content schema **is** the contract. In P0:

1. **List the collections** (for example `posts`, `publications`, `talks`, `docs`) and, for
   each, the fields with types, required or optional, and limits: title length, slug
   pattern, dates as ISO dates, tags from a closed list or a free list with a length
   bound, `draft` flag, language, canonical URL for cross-posts.
2. **Write the schemas** with `.strict()` objects (unknown frontmatter keys fail), and
   dataset rules in a CI script: slugs unique, references between collections exist
   (an author, a series), dates not in the future unless `draft`.
3. **Fixtures**: three real items per collection, one long item, one with every optional
   field missing, and invalid fixtures (unknown key, missing title, bad date).
4. **Editorial workflow in git**, written in `AGENTS.md` or `docs/editing.md`: one item
   per PR or a `content:` commit prefix; branch → preview → merge; drafts are files with
   `draft: true` excluded from lists, feeds and the sitemap; images next to the item or in
   one media folder, with size limits; who may push directly, if anyone. An agent or
   script that writes content follows the same section.
5. **Decide the third-party parts** (comments, newsletter, search service) and write them
   as non-goals for the site's own backend.
6. **URL policy**: the slug and date format of URLs, and that published URLs never change
   (redirects if they must).

G-P0-04 here means: the data model says the owner (and named agents) write every
collection through git, visitors read, and nothing is written at runtime.

### P1 Frontend

- Build list, tag or category, detail, archive and 404 pages from the collections; search
  as a static index if needed. Pages read collections through one helper per collection.
- **SEO and feeds**: per-page title and description from frontmatter, canonical URLs,
  Open Graph image (generated or per item), RSS or Atom feed, sitemap. Configure the site
  URL in the framework config, exclude drafts from feeds and sitemap, return real 404s.
- **Academic pages**: publication list sorted and grouped by year, each item with stable
  links (DOI, preprint, code, slides), structured metadata for scholarly indexing where
  the user wants it (check current docs of the indexer), a downloadable CV if listed.
- **Typography and reading**: readable line length, code blocks and maths rendered at
  build time, images with `alt` from frontmatter (required field), dark mode if the
  design calls for it.
- **CI validates every content file** on every PR; freeze the content schema at v1 at the
  end of P1 (G-P1-09 applies to the content schema; later changes are their own PR with
  a migration script for existing files).
- Smoke e2e: home, one list, one item, the feed URL and the sitemap URL respond.

### P2 and P3

Skipped. P3's ideas run inside P1 against files: validation, a failing build on bad data,
git history as backup. A form or comment proxy is a recorded exception.

### P4 Launch

Feeds and sitemap checked on production; a "How to add a post" section in the README that
someone else could follow; old URLs redirected if the site replaces another. G-P4-08: git
history is the export; say so and mark the item done with that note.

## Gate additions

Inside existing gate IDs:

- **G-P0-04**: every collection has its writer named; no runtime writes.
- **G-P0-05**: every content file parses with its collection schema; invalid fixtures fail.
- **G-P1-01**: list, tag, detail and 404 pages exist for each collection.
- **G-P1-09**: the content schema is frozen at v1 with a changelog entry.
- **G-P4-07**: feed, sitemap and robots load on production, drafts absent from all three.
- **G-P4-09**: README has the "How to add a post" section and the editorial workflow.

One new gate item, because "add one file" is the category's acceptance test:

- [ ] **G-P1-CONT-01** (user, preview) The user (or the agent following only the editing
  guide) added one new item as a single file in a PR, and it appeared in its list, its
  tag page, the feed and the sitemap on the preview without any code change.

## Upgrade path

| To | Trigger | What to add |
|---|---|---|
| [data-app](data-app.md) `personal-system` | Items get statuses, references and machine writers | Zod contract with dataset rules, append-only checks, access gate if private |
| [data-app](data-app.md) `+community` | Own comments, accounts, user posts | Multi-user auth, row-level security, moderation (L4) |
| [utility](utility.md) | Visitors need an interactive tool on a page | A pure logic module with unit tests, as an island |
| [ai-app](ai-app.md) | Questions answered from the content become the main value | P2 spike, evaluation set, cost ceiling |

## Modifiers

- **`+commerce`**: selling a book, a course or a download links to a hosted checkout; no
  card data. Not on GitHub Pages; check the host's plan allows commercial use.
- **`+community`**: forces data-app L4 (see the comments boundary case).

## Pitfalls to load

```
node <skill-dir>/scripts/pitfalls.mjs query --category content --phase <P> --stack astro,<host> .web-coding
```

Topics: [../pitfalls/data-contract.md](../pitfalls/data-contract.md) (strict schemas,
limits, null vs empty),
[../pitfalls/frontend.md](../pitfalls/frontend.md) (metadata, sitemap, canonical URLs,
robots, soft 404, images),
[../pitfalls/ci-testing.md](../pitfalls/ci-testing.md) (validation that cannot fail
silently), [../pitfalls/docs-process.md](../pitfalls/docs-process.md) (editing guide kept
current), [../pitfalls/remote-workflow.md](../pitfalls/remote-workflow.md) (several
writers on one repository).
