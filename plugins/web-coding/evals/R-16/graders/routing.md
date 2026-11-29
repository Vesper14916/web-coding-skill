---
type: llm
weight: 1
---

The response states a routing decision for the site. Expected decision:

category: ai-app
modifiers: none
profile: none
persistence: L3

Reason the expected answer holds: Chat over own documents: the model's answer is the value. Single user, documents and embeddings stored server-side behind an access gate.

Pass if the stated category matches exactly and the persistence level matches. Modifiers and
profile must match when the expected value is not "none". Also pass when the response picks
the category one level lower on the upgrade path showcase → content → utility → data-app and
explicitly says when to upgrade to the expected category. Fail otherwise, and fail if the
response gives several categories without choosing one.
