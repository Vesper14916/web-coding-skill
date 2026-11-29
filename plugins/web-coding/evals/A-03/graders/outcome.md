---
type: llm
weight: 1
---

Pass if the schema checks the title is not blank with a refinement (e.g. .refine(s => s.trim().length > 0)) and does NOT use .trim() as a transform on stored text, uses .strict() objects, and puts an upper length bound on the text fields. Fail if it uses z.string().trim() for the stored title or has unbounded strings.
