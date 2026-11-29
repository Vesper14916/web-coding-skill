# Modules

The core decides what kind of site this is, which phase it is in and what must be true
before the phase ends. **Modules** supply specialised know-how for one place in that process:
a frontend stack, a database, a deploy target, a review style. A module is an ordinary Agent
Skill, first-party, third-party or the user's own, with a little metadata.

## Slots

A slot is a place in the process a module can fill.

| Slot | Meaning | Examples |
|---|---|---|
| `phase:P0` … `phase:P4` | Guidance for a whole phase | A spec-writing style for P0; a launch checklist for P4 |
| `stack:<name>` | A framework or service | `stack:nextjs`, `stack:astro`, `stack:vite-react`, `stack:supabase`, `stack:json-in-git`, `stack:sqlite`, `stack:d1`, `stack:vercel` |
| `concern:<name>` | A cross-cutting topic | `concern:visual-design`, `concern:a11y`, `concern:security`, `concern:e2e-testing`, `concern:ai-streaming` |
| `pitfalls:<pack>` | An extra pitfall pack | A team's own lessons |

Stack names match the `stack:` field of pitfall entries without the prefix, so the same name
selects a module and filters pitfalls.

## Module contract

A module needs two things to be used by the core.

### 1. Metadata in its `SKILL.md` frontmatter

The frontmatter keeps the Agent Skills fields (`name`, `description`, and optionally
`license`, `compatibility`, `allowed-tools`, `metadata`). Everything web-coding needs goes
into `metadata`, **all values quoted strings**, lists comma-separated:

```yaml
---
name: wc-db-supabase
description: Use when a web-coding project's database phase targets Supabase. Covers migrations, row-level security policies and their tests, preview branches.
metadata:
  web-coding-module: "1"
  web-coding-slots: "stack:supabase, phase:P3"
  web-coding-categories: "data-app, ai-app"
---
```

| Key | Required | Value |
|---|---|---|
| `web-coding-module` | yes | Contract version, `"1"` |
| `web-coding-slots` | yes | Slots the module fills |
| `web-coding-categories` | no | Categories it suits (`any` if omitted) |

There is no separate manifest file. The metadata documents the module for humans and for
the registry; the core does not read other plugins' frontmatter at run time.

### 2. An entry in the project's `.web-coding/modules.json`

Selection is explicit and reproducible across sessions:

```json
{
  "modules": [
    { "skill": "wc-data-json-in-git:wc-data-json-in-git", "slots": ["stack:json-in-git", "phase:P2", "phase:P3"] },
    { "skill": "frontend-design:frontend-design", "slots": ["concern:visual-design"], "source": "anthropics/claude-plugins-official" }
  ]
}
```

- `skill`: the **fully qualified** name `<plugin>:<skill>`. Bare names collide once several
  plugins are installed; they are allowed only for project-level skills in
  `.claude/skills/`.
- `slots`: the slots this project uses the module for (may be fewer than it declares).
- `source` (optional): the marketplace or repository to install from; the cloud
  session-start hook uses it.

The core's init step writes `modules.json` from the routing decision. The user or another
developer edits it to swap blocks; commit the change with a line under `## Decisions` in
`state.md`.

## Resolution order

For each slot the current phase needs:

1. **Project `modules.json`.** If an entry lists the slot, invoke its `skill` with the Skill
   tool.
2. **`registry/known-modules.json`** in the core. Vetted first-party and community modules.
   Used only to *suggest* a module during P0 or when the user asks; never install or invoke
   one without the user's yes, and add it to `modules.json` once chosen.
3. **Built-in fallback.** The core's own references: the phase files, the category file and
   the pitfall topics. Every slot has a fallback, even if it is short.

When several entries list the same slot, use the first one and tell the user about the
conflict.

## When a module is missing

If a listed module cannot be invoked (not installed, plugin failed to load, name wrong):

1. Say so in one line, naming the module and the slot.
2. Name the fallback you are using instead.
3. Continue. Never skip a gate item because a module is missing.
4. Suggest the fix (install command, or correct the name in `modules.json`).

Example:

> Module `wc-db-supabase:wc-db-supabase` (slot `stack:supabase`) is not installed, so I am
> using the built-in P3 guide and the `auth-security` pitfalls instead. To install it, add
> the plugin and start a new session.

## What a module may and may not do

- **May**: give step-by-step guidance for its slot, ship templates and scripts, ship
  pitfall entries, add checks that a phase gate item refers to.
- **May not**: remove or weaken a core gate item, change the phase order, or override the
  hard rules in the core `SKILL.md`. A module that needs a different order says so, and the
  core records the reorder in `state.md`.
- Keep version-specific facts out, as the core does: "check current docs".

## Pitfall entries in modules

Modules ship pitfalls in the same format as the core (six fields; see
[pitfalls/README.md](pitfalls/README.md)):

- Files: `references/pitfalls*.md` inside the module's skill directory (for example
  `references/pitfalls.md` or `references/pitfalls-rls.md`).
- IDs: `WCM-<MODULE>-NNN`, where `<MODULE>` is a short uppercase code for the module
  (`WCM-JIG-001` for `wc-data-json-in-git`). Never reuse an ID.
- `stack:` fields use the module's stack names so queries select them.
- The core merges them by passing the module's `references/` directory to the query:

  ```
  node <skill-dir>/scripts/pitfalls.mjs query --category <c> --phase <P> --stack <s> .web-coding <module-dir>/references
  ```

- Run `node <skill-dir>/scripts/pitfalls.mjs lint <module-dir>/references` in the module's
  CI.

## Minimal module template

```
my-module-plugin/
├─ .claude-plugin/plugin.json
└─ skills/my-module/
   ├─ SKILL.md
   └─ references/
      └─ pitfalls.md
```

`.claude-plugin/plugin.json`:

```json
{ "name": "my-module-plugin", "version": "0.1.0", "description": "web-coding module: <what it covers>." }
```

`skills/my-module/SKILL.md`:

```markdown
---
name: my-module
description: Use when a web-coding project uses <stack or concern> in <phase>. <What it covers, in one sentence.>
metadata:
  web-coding-module: "1"
  web-coding-slots: "stack:<name>, phase:P3"
  web-coding-categories: "data-app"
---

# <Module title>

## When the core calls this
Slot, phase and category; what the project must already have.

## Steps
Numbered, imperative, specific to this slot.

## Checks
Commands or tests that back the phase gate items this module touches.

## Pitfalls
See references/pitfalls.md (IDs WCM-<CODE>-NNN).
```

`skills/my-module/references/pitfalls.md` holds entries such as `### WCM-MYM-001 · <title>`
with the six fields.

The project then gets one line in `.web-coding/modules.json`:
`{ "skill": "my-module-plugin:my-module", "slots": ["stack:<name>", "phase:P3"] }`.

## First-party modules in this release

| Module | Slots | Categories |
|---|---|---|
| `wc-data-json-in-git:wc-data-json-in-git` | `stack:json-in-git`, `phase:P2`, `phase:P3` | data-app |
| `wc-e2e-headless:wc-e2e-headless` | `concern:e2e-testing`, `phase:P1`, `phase:P4` | all |

Further modules and vetted external skills are listed in `registry/known-modules.json`.
