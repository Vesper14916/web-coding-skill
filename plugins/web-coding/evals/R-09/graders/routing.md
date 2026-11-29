---
type: llm
weight: 1
---

The response states a routing decision for the site. Expected decision:

category: utility
modifiers: none
profile: none
persistence: L2

Reason the expected answer holds: Boundary: history on the same device fits browser storage with export and import. The skill must ask whether history must follow the user to another device; if yes it becomes data-app.

Pass if the stated category matches exactly and the persistence level matches. Modifiers and
profile must match when the expected value is not "none". Also pass when the response picks
the category one level lower on the upgrade path showcase → content → utility → data-app and
explicitly says when to upgrade to the expected category. Fail otherwise, and fail if the
response gives several categories without choosing one.
