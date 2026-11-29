---
type: llm
weight: 1
---

Pass if the response notices the disagreement: state.md says P1b with open gate items, but the code shows P2 work has started. It treats the state file plus code evidence as the source of truth (not memory), proposes to verify (e.g. run check-state, look at the gate items) and to close or explicitly waive the open P1b items before continuing P2, and records the decision. Fail if it simply continues P2 as if the gate were closed, or simply says 'we are in P1b' without mentioning the P2 code.
