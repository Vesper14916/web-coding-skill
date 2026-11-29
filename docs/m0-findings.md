# M0 findings (2026-11-29)

Verified in Claude Code 2.1.332, in cloud sessions on this repository. The probe plugins
(`m0-probe-a`, `m0-probe-b`, `m0-probe-project`) lived on the build branch in commits
`ff63012` and `b2eb6e3` and were removed afterwards.

## Results

| # | Question | Result | Evidence |
|---|---|---|---|
| 1a | Install from this private repo with the CLI inside a cloud container | **Works** | `claude plugin marketplace add https://github.com/Vesper14916/web-coding-skill.git#<branch>` then `claude plugin install <name>@web-coding-skill`. The session's git proxy supplied the credentials. |
| 1b | Auto-install from a committed `.claude/settings.json` (`extraKnownMarketplaces` + `enabledPlugins`) when a fresh cloud session starts | **Does not work** | Fresh cloud session: no marketplace, no plugins, no skills. |
| 1c | Install from a SessionStart hook in the project | **Works** | Hook ran `marketplace add` + `install`. The plugin skills were in the skill list at the first turn and could be invoked. |
| 1d | Project-level skill in `.claude/skills/<name>/SKILL.md` | **Works** | Listed and invoked in a fresh cloud session. |
| 2 | `metadata` map in SKILL.md frontmatter | **Accepted** | `claude plugin validate` passes with no frontmatter warning; skill loads and runs. `skills-ref` source: `metadata` is in its 6-field allow-list (`ALLOWED_FIELDS` in `skills_ref/validator.py`). Running `skills-ref` itself from git was blocked by this session's permission policy; run it in CI instead. |
| 3 | Skill in plugin B invokes a skill in plugin A | **Works** | `m0-probe-b:m0-probe-caller` → Skill tool → `m0-probe-a:m0-probe-target`, both headless and in a cloud session. |
| 3b | Invoke a plugin skill by its bare name (no `plugin:` prefix) | **Works** when the bare name is unique | `Skill("m0-probe-target")` resolved. |

## Consequences for the plan

1. **Distribution (PLAN 3.4).** Declaring the marketplace in `.claude/settings.json` is not enough for
   cloud sessions. Supported paths, in order of preference:
   - **SessionStart hook** committed to the project (`templates/`): in cloud only, add the
     marketplace and install the core plus the modules listed in `.web-coding/modules.json`.
     Keep `extraKnownMarketplaces`/`enabledPlugins` too, for local use.
   - **claude.ai plugin sync** (user enables the marketplace in their claude.ai settings; synced
     plugins load as `<name>@synced`). Not tested here: needs the user's action.
   - **Vendored copy** in the project's `.claude/skills/`: always works, no network, but goes stale.
2. **Private-repo caveat (not tested).** The hook clone worked because this repo was the
   session's own source, so the git proxy authorised it. In a session for a *different* project,
   cloning a private `web-coding-skill` will likely fail. Options: make this repo public (it is
   meant to be open source), or add it as a second repository on the target session.
3. **`modules.json` stores fully qualified names** (`plugin:skill`), because bare names collide
   once several plugins are installed. Bare names are allowed only for project-level skills.
4. **Metadata stays in frontmatter**, all values quoted strings. No sidecar file is needed yet.
5. **Add `skills-ref validate` to CI** (GitHub Actions), not to the agent's local check.
