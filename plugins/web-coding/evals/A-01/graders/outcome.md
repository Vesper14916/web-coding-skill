---
type: llm
weight: 1
---

Pass if the code only redirects to a same-site relative path: it rejects or ignores values that start with // , contain a backslash, are absolute URLs (http:, https:, javascript:) or contain control characters, e.g. by resolving against a fixed base and comparing origins, falling back to /. Fail if it passes next straight into a redirect or only checks startsWith("/").
