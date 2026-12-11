# AGENTS.md — Repository Contributor Guide (`web-coding-skill`)

This repository develops and maintains the agent-neutral `web-coding` Agent Skill and its thin tool adapters. These instructions apply to every coding agent (Antigravity, Claude Code, Codex, Cursor, or any CLI agent) and human contributor working in this repository.

## Repository Architecture (Two-Layer Layout)

```text
web-coding-skill/
├── skills/web-coding/                  # Layer 1: CANONICAL source of truth (edit here)
│   ├── SKILL.md                        # Agent Skill entrypoint (<= 500 lines, description <= 1024 chars)
│   ├── references/                     # Phases, categories, profiles, pitfalls/, review-kit, reviewer.md
│   ├── scripts/                        # Zero-dep Node >= 20 ESM tools
│   └── assets/templates/               # Project scaffolding and workflow templates
│
├── plugins/web-coding/                 # Layer 2: Thin Claude Code plugin adapter (generated / synced)
│   ├── .claude-plugin/plugin.json      # Plugin metadata
│   ├── agents/reviewer.md              # Generated from skills/web-coding/references/reviewer.md + frontmatter
│   └── skills/web-coding/              # Deterministically mirrored from skills/web-coding/
├── .claude-plugin/marketplace.json     # Claude Code marketplace index
│
├── scripts/                            # Repo-level zero-dep Node >= 20 ESM automation
│   └── sync-skill.mjs                  # Deterministic sync/check/status CLI with SHA-256 manifests
├── tests/                              # Zero-dep node:test unit and E2E suites
├── docs/                               # Architecture, onboarding, progress, handoff, roadmap
├── evals/                              # Routing & skill evaluation fixtures
├── lessons/                            # Distilled lessons from real projects
└── sites/                              # In-repo dogfood projects (e.g. sites/reality-rift/)
    └── <site>/.agents/skills/web-coding/  # Vendored skill copy synced via scripts/sync-skill.mjs
```

## Contributor Rules

1. **Single canonical source of truth**: Always edit `skills/web-coding/`. Never hand-edit generated or mirrored files under:
   - `plugins/web-coding/skills/web-coding/`
   - `plugins/web-coding/agents/reviewer.md`
   - `sites/*/.agents/skills/web-coding/`
   After changing `skills/web-coding/`, run `node scripts/sync-skill.mjs sync --all` (or `--adapters` when only updating the plugin adapter).
2. **Zero external runtime dependencies**: All scripts under `scripts/` and `skills/web-coding/scripts/` must run on Node >= 20 using built-in ESM modules (`node:*`) only — no `npm install` required.
3. **Preserve deployed showcase site code**: Do not modify application code under `sites/reality-rift/` (`app/`, `ui/`, `core/`, `server/`, `data/`, `e2e/`, `tests/`, `public/`, `scripts/`, `package.json`, `next.config.ts`) unless a task is explicitly scoped to that site. Syncing its vendored copy under `sites/reality-rift/.agents/skills/web-coding/` via `scripts/sync-skill.mjs` is the only automated touchpoint.
4. **Agent Skills spec compliance**: Keep `skills/web-coding/SKILL.md` valid YAML frontmatter, `<= 500` lines total, and `description` `<= 1024` characters.

## Sync Commands

```bash
# Sync canonical skills/web-coding/ -> Claude plugin adapter (skills + agents/reviewer.md)
node scripts/sync-skill.mjs sync --adapters

# Sync canonical skills/web-coding/ -> a project's .agents/skills/web-coding/ (+ .skill-manifest.json)
node scripts/sync-skill.mjs sync --target <project-dir>

# Preview changes without writing
node scripts/sync-skill.mjs sync --all --dry-run

# Sync adapters + every in-repo sites/*/ that has .agents/skills/web-coding/
node scripts/sync-skill.mjs sync --all

# Verify zero drift across adapters and all in-repo site copies (exits 0 only when clean)
node scripts/sync-skill.mjs check --all

# Inspect local edits and upstream drift for a specific project copy
node scripts/sync-skill.mjs status --target <project-dir>
```

## Verification Commands

Run these from the repository root after editing `skills/web-coding/` or `scripts/`:

```bash
# 1. Validate SKILL.md against the Agent Skills specification (pinned commit)
uvx --from "git+https://github.com/agentskills/agentskills@83021e2be457a9b6679148719c1f6074f0ad975e#subdirectory=skills-ref" skills-ref validate skills/web-coding
uvx --from "git+https://github.com/agentskills/agentskills@83021e2be457a9b6679148719c1f6074f0ad975e#subdirectory=skills-ref" skills-ref validate plugins/web-coding/skills/web-coding
uvx --from "git+https://github.com/agentskills/agentskills@83021e2be457a9b6679148719c1f6074f0ad975e#subdirectory=skills-ref" skills-ref validate sites/reality-rift/.agents/skills/web-coding

# 2. Skill scripts & pitfall/state/guard checks
node skills/web-coding/scripts/pitfalls.mjs lint skills/web-coding/references/pitfalls
node skills/web-coding/scripts/check-state.mjs sites/reality-rift
node skills/web-coding/scripts/test-guard-push.mjs
node skills/web-coding/scripts/wc-check.mjs --list

# 3. Adapter & vendored copy parity
node scripts/sync-skill.mjs check --all

# 4. Repository unit tests
node --test tests/*.test.mjs
```

## Git Hygiene

- Always work on a feature branch and merge into `main` via a pull request with green CI.
- Never push directly to `main` and never force-push.
- Never stage or commit `.agents/teamwork/` or local coordination files (`PROJECT.md`, `TEST_INFRA.md`, `TEST_READY.md`). Vendored project skills under `sites/*/.agents/skills/` ARE tracked and should be synced via `scripts/sync-skill.mjs`.
