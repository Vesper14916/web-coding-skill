---
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

My personal site stores notes as JSON in the git repository and validates them with zod at build time. Write the zod schema for a note: id, title (must not be blank), body, createdAt. Show only the schema.
