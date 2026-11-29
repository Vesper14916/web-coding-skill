# Upgrades: stepping up persistence or adding a trait

A site moves up when a signal appears, not in advance. Upgrades keep the contract, keep the
DAL interface and swap only what is behind it. Run them in the `upgrade` mode (SKILL.md
section 2): one branch per step, the reviewer on every step (the contract and storage are
strict zone).

## Signals

| From → to | Signal |
|---|---|
| L0 → L1 | Content changes more than once a month, or someone other than a developer edits it |
| L1 → L2 | Visitors want to keep something between visits on one device |
| L1 or L2 → L3 | Data must follow the owner across devices, or writes come from a form, a phone shortcut or an agent faster than commits can carry them |
| L3 → L4 | A second person logs in and must not see the first person's data |
| + `ai` | The site calls a model (keys server-side, mocks in CI, cost limits) |
| + `payments` | Money changes hands (hosting plan terms, webhook signatures, idempotency) |
| + `public-seo` | The owner finished the privacy review and wants to be found |

## Steps (persistence)

1. **Record the decision** under `## Decisions` with the signal that triggered it.
2. **Contract first.** Bump `contract-version` only if the shape changes; most upgrades do
   not change it.
3. **New storage behind the same DAL.** Implement the DAL functions on the new storage
   (for L3–L4: schema first, permission matrix, generated types, RLS tests; see
   [phases/p3-database.md](phases/p3-database.md)). The UI must not change (G-P2-10).
4. **Idempotent import.** A script reads the old store, parses with the contract and writes
   to the new one; running it twice changes nothing. Keep the old store read-only until the
   new one has run in production for a while.
5. **Switch** with a flag or an env var, preview first, production second; rollback is
   switching back.
6. **Remove the old store** in a later PR, after an export of it is kept.

## Steps (traits)

Add the trait to `traits:` in `state.md`, load the pitfalls again (the query now returns the
trait's entries), and add the gate items the trait's phase notes name (for example P2 auth
items for `auth`). For `public-seo`: remove `noindex`, add metadata, OG image, sitemap and
robots, and run the discoverability checks in P4.
