# SPEC — {{project-name}}

Status: draft · Contract version: 0 · Last confirmed by the user: YYYY-MM-DD

This file says *what* the site does and *why*. It does not choose libraries; the stack is
recorded in `.web-coding/state.md`. When this file and the code disagree, fix one of them in
the same PR.

## 1. Goal

One or two sentences: what the site is for and what success looks like.

## 2. Users

| User | What they come to do | How often | Signed in? |
|---|---|---|---|
| | | | |

## 3. Pages

| Route | Purpose | Main content or action | Data it reads | Data it writes |
|---|---|---|---|---|
| `/` | | | | |

Every page has an empty state, a loading state and an error state, and works at phone width.

## 4. Acceptance criteria

Numbered, testable, one behaviour each. Use the forms below; error paths use `IF … THEN`.

- `WHEN <event>, THE SITE SHALL <response>.`
- `WHILE <state>, THE SITE SHALL <behaviour>.`
- `IF <unwanted condition>, THEN THE SITE SHALL <response>.`
- `THE SITE SHALL <always-true property>.`

| ID | Criterion | Checked by | Confirmed |
|---|---|---|---|
| AC-01 | WHEN … , THE SITE SHALL … | user, preview | [ ] |
| AC-02 | IF … , THEN THE SITE SHALL … | test | [ ] |

## 5. Non-goals

Things this project will deliberately not do (now). Listing them prevents scope creep.

- 

## 6. Data model summary

One page at most. For each entity: what it is, its key fields, who may read it, who may
write it, and the invariants that must always hold.

| Entity | Key fields | Read by | Written by | Invariants |
|---|---|---|---|---|
| | | | | |

Relationships: —

History rules (which records are append-only, which may be edited): —

Persistence level (L0–L4) and storage: see `.web-coding/state.md`.

## 7. Contract

- Schemas (single source of truth): `{{contract-path, e.g. core/contract/schema.ts}}`
- Fixtures (valid and invalid examples): `{{fixtures-path, e.g. tests/fixtures/}}`
- Data files, if any: `{{data-dir}}`
- Contract change log: below, newest last.

| Version | Date | Change | Why |
|---|---|---|---|
| 0 | YYYY-MM-DD | Initial draft | — |
