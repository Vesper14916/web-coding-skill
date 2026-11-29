# M4a step 1 · Findings (2026-11-29)

Read from the current Claude Code documentation by a research agent; quotes and URLs are in
the session record. Confidence is the agent's.

| Question | Result | Confidence |
|---|---|---|
| Can a private GitHub repo be added as a marketplace at claude.ai/customize/plugins? | Yes: connect GitHub and give the Claude GitHub App access to the repository (claude.com/docs/plugins/overview) | high |
| Do account plugins reach cloud sessions? | "Add it to your claude.ai account at claude.ai/customize/plugins, then start a new session" (code.claude.com/docs/en/plugins/install) | high |
| …in a session whose repository is another repo? | Not stated; implied by account scope. **Owner to test once** | medium |
| Installed id and updates | `<name>@synced`; terminal sessions sync at start; a new version syncs automatically, and `version` in `plugin.json` pins users until it changes | high |
| Limits | Up to 25 self-added marketplaces per account per organisation; per plugin 5,000 files and 200 MB; skill description listing truncated at 1,536 characters; skills re-attached after compaction share 25,000 tokens | high |
| Repo `extraKnownMarketplaces` in cloud sessions | Not added | high |
| SessionStart hooks from a repo's `.claude/settings.json` in cloud | Run (single-repository sessions, outside project threads) | high |
| `.claude/skills/verify/SKILL.md` | With Claude Code ≥ 2.1.286, the commit instructions tell Claude to run a project skill named `verify` right before each commit, except docs or test changes. It is an instruction, not a harness hook. Plugin skills and claude.ai skills do not count; the model must be allowed to invoke it | high |
| Reserved skill names | `synced`, `anthropic-skills` (and names with control characters, `<`, `>`) | high (list may be incomplete) |
| Plugin `agents/` | Supported; name `<plugin>:<name>`; `tools: Read, Grep, Glob` makes an agent read-only; Bash cannot be narrowed to read-only; plugin agents ignore `permissionMode`, `hooks`, `mcpServers` | high |

## Consequences

1. Distribution: the account-level marketplace is the main path once the owner has tested it
   on a project repository; the session-start hook stays as the fallback and now exits early
   when `web-coding@synced` is present.
2. The project template ships `.claude/skills/verify/SKILL.md`, which runs `npm run check`.
   CI stays the hard check, because the `verify` skill is an instruction.
3. The reviewer is the plugin agent `web-coding:reviewer` with `tools: Read, Grep, Glob`.
   The builder writes the diff to a file for it, since it has no Bash.
4. Bump `version` in `plugin.json` on every release, so synced users get updates.

## For the owner

To test the account path once: at claude.ai/customize/plugins choose Add marketplace, pick
`Vesper14916/web-coding-skill` (give the Claude GitHub App access if asked), install
`web-coding`, then start a new cloud session on another repository and check that
`web-coding` is listed.
