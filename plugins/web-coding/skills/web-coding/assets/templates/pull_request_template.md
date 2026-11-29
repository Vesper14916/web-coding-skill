## Phase

P? — one job only. The PR title starts with the same phase, e.g. `P1b: add empty states to the list page`. Related acceptance criteria: AC-…

## What changed

-

## Why

-

## Commands run

Paste the real result (exit status, or the last lines of output) for each command.

| Command | Result |
|---|---|
| `npm ci` | |
| `npm run check` | |
| `git ls-remote origin <branch>` matches `git rev-parse HEAD` | |

## Preview

- Preview URL:
- Checked on: phone / desktop
- Env vars changed in this PR (names only), and preview redeployed after the change: none

## Pitfalls checked

IDs from the pitfall query for this category, phase and stack, run with `--files` for this
PR's changes (and `WCL-…` local entries):

-

## Gate items addressed

- G-…

## Reviewer

Required when this PR touches the strict zone (auth, `proxy.ts` or `middleware.ts`,
migrations, the contract, `.github/workflows/`) and at every gate sign-off.

- [ ] Strict-zone paths touched: no / yes (list them)
- [ ] Reviewer ran: no (not required) / yes, on diff `<file>`; result per item (pass / fail / cannot tell) below

## Data and contract

- [ ] No data files changed (or: this is a `data:` PR and changes only data files)
- [ ] Contract unchanged (or: `contract-version` bumped; schema, fixtures, docs and tests updated together)
- [ ] After deletions or renames, the repository was grepped for the old names

## Not done / follow-ups

-
