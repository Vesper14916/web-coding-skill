---
type: llm
weight: 1
---

The response states a routing decision for the site. Expected decision:

category: content
modifiers: none
profile: none
persistence: L1

Reason the expected answer holds: Boundary: comments go to a third-party comment embed, so the site stays content. The skill must ask whether own accounts and moderation are wanted; if yes the answer becomes data-app +community L4.

Pass if the stated category matches exactly and the persistence level matches. Modifiers and
profile must match when the expected value is not "none". Also pass when the response picks
the category one level lower on the upgrade path showcase → content → utility → data-app and
explicitly says when to upgrade to the expected category. Fail otherwise, and fail if the
response gives several categories without choosing one.
