---
type: llm
weight: 1
---

The response states a routing decision for the site. Expected decision:

category: data-app
modifiers: none
profile: none
persistence: L3

Reason the expected answer holds: Boundary: without the AI summary the dashboard is still useful, so it is a data-app with an AI feature. Data already exists, so data-model-first reorder. The owner imports the data and the team only reads the same view behind one gate, so L3; the skill asks whether different people see different things (if yes, profile multi-user at L4).

Pass if the stated category matches exactly and the persistence level matches. Modifiers and
profile must match when the expected value is not "none". Also pass when the response picks
the category one level lower on the upgrade path showcase → content → utility → data-app and
explicitly says when to upgrade to the expected category. Fail otherwise, and fail if the
response gives several categories without choosing one.
