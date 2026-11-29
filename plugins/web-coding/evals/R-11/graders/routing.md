---
type: llm
weight: 1
---

The response states a routing decision for the site. Expected decision:

category: data-app
modifiers: none
profile: personal-system
persistence: L1

Reason the expected answer holds: Structured records with statuses and history, written by agents, one user: data-app personal-system, JSON-in-git first with an access gate.

Pass if the stated category matches exactly and the persistence level matches. Modifiers and
profile must match when the expected value is not "none". Also pass when the response picks
the category one level lower on the upgrade path showcase → content → utility → data-app and
explicitly says when to upgrade to the expected category. Fail otherwise, and fail if the
response gives several categories without choosing one.
