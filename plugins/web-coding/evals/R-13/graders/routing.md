---
type: llm
weight: 1
---

The response states a routing decision for the site. Expected decision:

category: data-app
modifiers: none
profile: multi-user
persistence: L4

Reason the expected answer holds: Accounts and different people seeing different data: multi-user with row-level security. Payment was not mentioned; the skill asks question 5.

Pass if the stated category matches exactly and the persistence level matches. Modifiers and
profile must match when the expected value is not "none". Also pass when the response picks
the category one level lower on the upgrade path showcase → content → utility → data-app and
explicitly says when to upgrade to the expected category. Fail otherwise, and fail if the
response gives several categories without choosing one.
