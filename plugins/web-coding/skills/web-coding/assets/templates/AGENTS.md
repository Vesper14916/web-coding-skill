# AGENTS.md — {{project-name}}

Rules for every AI agent and every tool working in this repository (Claude Code, Codex,
Cursor, voice assistants, scripts). This file is the single entry point; when another
document disagrees with it, this file wins until it is updated.

Do not develop against anything under `docs/archive/`.

## 1. Before you start

1. Read `.web-coding/state.md`. It records the category, the current phase (`P0`…`P4`),
   the open gate items and past decisions. Work only on the current phase.
2. Read `SPEC.md` for the goal, pages and acceptance criteria (`AC-01`, `AC-02`, …).
3. Check which branch you may push to. In a cloud session it is usually the session's own
   branch; never push to `main`.
4. If you will touch data files, read section 4 first.

## 2. How work is done

- **One branch = one PR = one job.** Do not mix unrelated changes. Dependency changes and
  contract changes each get a PR of their own.
- **PR title starts with the phase**, e.g. `P1: add empty and error states to the list page`.
- **PR description** follows `.github/pull_request_template.md`: commands run with results,
  preview URL, pitfall IDs self-checked, gate items addressed.
- **Before every push run `npm run check`.** It is the same command CI runs. If you cannot
  run it, say so in the PR and treat the CI result as the verdict.
- **Push after every task, then verify** that the remote has your commit:
  `git ls-remote origin <branch>` must show the SHA of `git rev-parse HEAD`.
  Work that is not on the remote does not exist; cloud containers can be reclaimed.
- **Never force-push.** If a push is rejected, fetch, rebase or replay your change on the
  latest remote state, run `npm run check` again, then push.
- **After deleting or renaming a file, function, route or env var**, grep the whole
  repository (code, tests, docs, config) for the old name and fix every reference before
  pushing.
- **Don't harden what nobody has used.** Build the minimum until the user has confirmed a
  feature on the preview. Security rules below are never deferred.
- **Evidence, not claims.** "Tests pass" means you show the command and its exit status.

## 3. Hard rules

- **Never commit secrets.** No keys, tokens, passwords or production URLs with credentials
  in code, data, docs, commits or PR text. Only `.env.example` (variable names, no values)
  is committed. Server-side keys are never exposed to client code or to public
  (`NEXT_PUBLIC_*`-style) variables.
- **Install with `npm ci`.** Never change `package-lock.json` without a matching
  `package.json` change in the same PR. Do not add a dependency without saying why in the
  PR.
- **Node version:** `.nvmrc` controls it. Pin a major version there (for example `22`)
  once the stack is chosen, and keep `engines.node` in `package.json` in step.
- **Contract first.** The data contract (zod schemas + fixtures) is the source of truth.
  Changing a field means updating, in one PR: the schema, the contract notes, the data or
  fixtures, and the tests. Bump `contract-version` in `.web-coding/state.md`.
- **Versions and limits are looked up, not remembered.** Check current docs for framework
  versions, platform limits, prices and model names.
- **Never edit tests to make them pass** without saying in the PR which assertion changed
  and why.

## 4. Updating data (only if this project keeps data in git)

Skip this section if the project has no data files in git.

- Data lives in `{{data-dir}}` and must parse with the contract. Run `npm run validate`
  before committing.
- Data commits contain only data files and use the prefix `data:`. Code commits must not
  change data files (`git diff --stat -- {{data-dir}}` is empty).
- History records are append-only: add new records, never rewrite or delete old ones.
  Corrections are new records.
- On a rejected push: fetch, re-apply your append on top of the latest version, validate,
  push. Never overwrite someone else's change.
- A new kind of writer (a new agent, script or assistant) makes its first write through a
  PR that a person reviews.

## 5. Changing code

- Read order: `.web-coding/state.md` → `SPEC.md` → the files you will change.
- Layering: {{layering-summary, e.g. "data/ → core/ (contract, pure functions) → server/ → ui/ → app/; enforced by ESLint"}}.
- Run `npm run check` (validate, typecheck, lint, test, build) before pushing.

## 6. Decisions

Long-lived permissions from the user (for example "you may merge your own PRs when CI is
green") are written in `.web-coding/state.md` under `## Decisions`, with the date and the
conditions. A permission that is not written down does not exist.
