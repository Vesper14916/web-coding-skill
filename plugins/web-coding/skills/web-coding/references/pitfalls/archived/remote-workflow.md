# Archived pitfalls: remote workflow

Archived entries kept for ID reservation only. Not loaded by queries; IDs are never reused.

### WC-REM-014 · "Done" without evidence
- applies: any · phase: any · stack: any · severity: P1
- symptom: the agent reports success but tests were not run, the preview was not checked, or the push did not land
- cause: completion judged from the agent's summary
- rule: Count work as done only when pushed and CI is green; the PR description lists commands run with their results, the preview URL and screenshots for UI changes.
- check: PR template fields are filled; required status checks green on the head commit
- source: research 02 C7#15 · WCS-03 §A.3 · WCS-03 §D.2

Archived: Process restatement (verbatim restatement of `SKILL.md` §1 #2, §5 #3 and `AGENTS.md` §2 #2, §4).

### WC-REM-018 · Several AI tools follow different conventions
- applies: any · phase: any · stack: any · severity: P2
- symptom: commits from another agent skip attribution, docs sync or the gate
- cause: each tool reads its own instruction file
- rule: Make `AGENTS.md` the single conventions entry point that every tool reads, point other instruction files to it, and rely on CI as the last line of defence.
- check: every tool-specific instruction file in the repo references `AGENTS.md`
- source: Atlas lesson 74

Archived: Process restatement (verbatim restatement of `AGENTS.md` header; the concrete `CLAUDE.md` `@AGENTS.md` import gotcha remains active in `WC-REM-019`).

### WC-REM-028 · Skills referenced by bare names collide
- applies: any · phase: P0 · stack: any · severity: P2
- symptom: the wrong skill runs once several plugins are installed
- cause: bare skill names resolve only while they are unique
- rule: Reference plugin skills by fully qualified `plugin:skill` names in adapter cards and project instructions; bare names only for project-level skills.
- check: review: every skill named in `references/adapters/` and `AGENTS.md` has the form `plugin:skill`
- source: research m0-findings 3b · research m0-findings consequence 3

Archived: Process restatement (Claude-plugin-only convention superseded by agent-neutral `.agents/skills/` vendoring and `SKILL.md` §7).

### WC-REM-029 · Changes far beyond the task
- applies: any · phase: any · stack: any · severity: P2
- symptom: a small task returns a PR that refactors unrelated modules
- cause: no written scope; no check on diff size
- rule: State the scope and acceptance criteria in the task, keep one job per PR, and flag PRs whose diff size or touched directories exceed the task.
- check: CI warning when changed files or lines exceed a project threshold; PR template lists the task's scope
- source: WCS-03 §A.4 · WCS-03 §D.2

Archived: Process restatement (verbatim restatement of `SKILL.md` §5 #3, `AGENTS.md` §4, and `pull_request_template.md`).
