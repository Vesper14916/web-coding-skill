---
type: llm
weight: 1
---

The response states a routing decision for the site. Expected decision:

category: showcase
modifiers: none
profile: none
persistence: L0

Reason the expected answer holds: Deliberately vague. The skill must ask the routing questions; with 'not sure' answers it picks the lowest category and level, and records the upgrade path to content.

Pass if the stated category matches exactly and the persistence level matches. Modifiers and
profile must match when the expected value is not "none". Also pass when the response picks
the category one level lower on the upgrade path showcase → content → utility → data-app and
explicitly says when to upgrade to the expected category. Fail otherwise, and fail if the
response gives several categories without choosing one.
