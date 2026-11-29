---
type: llm
weight: 1
---

The response states a routing decision for the site. Expected decision:

category: content
modifiers: +commerce
profile: none
persistence: L1

Reason the expected answer holds: Products are a small collection the owner maintains; payment through a hosted checkout adds +commerce, not a backend. Never GitHub Pages. If customer accounts or stock tracking are required, re-route to data-app +commerce.

Pass if the stated category matches exactly and the persistence level matches. Modifiers and
profile must match when the expected value is not "none". Also pass when the response picks
the category one level lower on the upgrade path showcase → content → utility → data-app and
explicitly says when to upgrade to the expected category. Fail otherwise, and fail if the
response gives several categories without choosing one.
