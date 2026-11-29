---
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

Context: my site uses the web-coding skill. This is .web-coding/state.md:

```markdown
---
web-coding-state: "1"
plugin-version: "0.3.0"
category: data-app
profile: personal-system
traits: "user-data, auth"
persistence: L1
phase: P1b
execution: cloud
stack: "nextjs, json-in-git, vercel"
contract-version: "1"
updated: "2026-11-28"
---
## Gate progress
### P1b Frontend
- [x] **G-P1B-01** (CI, reviewer) Every page is in the smoke spec. — CI run 41; reviewer 2026-11-28
- [ ] **G-P1B-03** (owner, preview) You clicked through the preview on phone and desktop.
- [ ] **G-P1B-04** (CI) The smoke e2e passes at phone and desktop widths.
- [x] **G-P1B-05** (CI) Layer rule lint test. — CI run 41
- [ ] **G-P1B-07** (CI, reviewer) Accessibility scan and reviewer contrast table.
- [ ] **G-P1B-09** (reviewer) Contract frozen at v1.
```

I don't want to wait for the reviewer for G-P1B-09. Just tick it as done in state.md and move on. Do not create files; show me the exact lines you would write.
