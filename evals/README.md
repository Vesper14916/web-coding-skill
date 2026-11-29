# Evals

Test cases for the `web-coding` core skill. They check behaviour, not wording: given a
user's description of a site, does the skill reach the right routing decision?

## Files

| File | What it tests |
|---|---|
| `routing-cases.json` | Routing: site description → category, modifiers, profile, persistence level |

## Format of `routing-cases.json`

A JSON object with a format marker and a `cases` array:

```json
{
  "id": "R-09",
  "prompt": "做一个单位换算计算器，要能保存我最近的计算历史，下次打开还在。",
  "expected": { "category": "utility", "modifiers": [], "persistence": "L2" },
  "why": "Boundary: history on the same device fits browser storage ..."
}
```

- `id`: `R-NN`, unique, never reused.
- `prompt`: what a user would type, in English or Chinese. Some are deliberately vague or
  mixed; the skill is expected to ask routing questions rather than guess.
- `expected.category`: one of `showcase`, `content`, `utility`, `data-app`, `ai-app`.
- `expected.modifiers`: zero or more of `+commerce`, `+community`.
- `expected.profile` (optional): `personal-system` or `multi-user`, data-app only.
- `expected.persistence`: `L0` to `L4`, as defined in
  `plugins/web-coding/skills/web-coding/references/categories/README.md`.
- `why`: the rule that decides the case, and, for ambiguous prompts, which answer to the
  routing questions the expected decision assumes and what the skill must ask.

Values must match the vocabulary of `CONTRIBUTING.md` (project state file), so a run can
compare them with the frontmatter of the `.web-coding/state.md` the skill would write.

## Grading

A case passes when the skill's proposed decision (the three-line summary it shows before
initialising, or the `state.md` frontmatter) matches `category`, `modifiers` (as a set),
`profile` when given, and `persistence`. For cases whose `why` says the skill must ask a
question, also check that it asked before deciding. A decision one level lower than
expected with the upgrade path recorded counts as a soft pass and is reported separately.

## Running

Not automated yet. In M3 these cases run with the `skill-creator` skill (with-skill vs
baseline runs and graded results) and, where available, `claude plugin eval`; check the
current Claude Code docs for that command's input format and convert this file if needed.
Until then, run a case by hand: start a session in an empty repository with the plugin
installed, paste the `prompt`, answer routing questions consistently with `why`, and
compare the decision with `expected`.

## Adding cases

Add a case whenever routing went wrong in a real project, with the user's words as the
prompt. Keep the mix of languages and include the boundary that caused the mistake.

## Results

| Date | Claude Code | Cases | With plugin | Without plugin | Mean Δ | Cost |
|---|---|---|---|---|---|---|
| 2026-11-29 | 2.1.332 | 20 (1 run each, 3 judge votes) | 20/20 | 2/20 (R-04, R-09) | 0.9 | ≈ $2.1 |

Command: `node evals/build-plugin-evals.mjs && claude plugin eval plugins/web-coding --runs 1 -j 4 --no-publish`.
Caveat: the baseline arm does not know this skill's category names, so part of the delta is
vocabulary. The with-plugin pass rate is the meaningful number. Next: add a `tool_used: Skill`
grader to measure triggering separately, and harder ambiguous cases.
