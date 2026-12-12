import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  REPO_ROOT,
  cleanGitEnv,
  formatCmdDiag,
  makeTempDir,
  runCmd,
} from "./e2e-env.mjs";

const SKIP_NAMES = new Set(["node_modules", ".next", ".git", "teamwork", "coverage"]);

function copyFiltered(src, dest, extraSkip = new Set()) {
  if (!fs.existsSync(src)) return;
  const st = fs.lstatSync(src);
  if (st.isSymbolicLink()) return;
  if (st.isFile()) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    fs.chmodSync(dest, st.mode & 0o777);
    return;
  }
  if (!st.isDirectory()) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (SKIP_NAMES.has(entry.name) || extraSkip.has(entry.name)) continue;
    copyFiltered(path.join(src, entry.name), path.join(dest, entry.name), extraSkip);
  }
}

/**
 * Initialize an isolated git repository inside `dir` with clean git env.
 */
export function initTempGitRepo(dir, initialBranch = "main") {
  const env = cleanGitEnv();
  let res = runCmd("git", ["init", "-b", initialBranch], { cwd: dir, env });
  if (res.status !== 0) {
    // Fallback for older git versions without -b
    res = runCmd("git", ["init"], { cwd: dir, env });
    assert.equal(res.status, 0, formatCmdDiag(res, "git init"));
    res = runCmd("git", ["symbolic-ref", "HEAD", `refs/heads/${initialBranch}`], {
      cwd: dir,
      env,
    });
  }
  assert.equal(res.status, 0, formatCmdDiag(res, "git init"));

  for (const [k, v] of [
    ["user.name", "E2E Test"],
    ["user.email", "e2e@example.invalid"],
    ["commit.gpgsign", "false"],
  ]) {
    const cfg = runCmd("git", ["config", k, v], { cwd: dir, env });
    assert.equal(cfg.status, 0, formatCmdDiag(cfg, `git config ${k}`));
  }
  return env;
}

/**
 * Copy a lightweight subset of the repository into an isolated temp dir.
 * Never copies node_modules/, .next/, .git/, or .agents/teamwork/.
 */
export function copyRepoToTemp(t, opts = {}) {
  const {
    prefix = "wcs-e2e-repo-",
    gitInit = false,
    initialBranch = "main",
    initialCommit = false,
    includeTests = true,
  } = opts;

  const tmpRepo = makeTempDir(t, prefix);

  const rootFiles = [
    "AGENTS.md",
    "CLAUDE.md",
    "README.md",
    "CONTRIBUTING.md",
    ".gitignore",
  ];
  for (const rel of rootFiles) {
    const src = path.join(REPO_ROOT, rel);
    if (fs.existsSync(src)) {
      copyFiltered(src, path.join(tmpRepo, rel));
    }
  }

  const dirs = [
    "skills",
    "plugins",
    "scripts",
    "evals",
    "docs",
    "lessons",
    ".github",
    ".claude-plugin",
  ];
  for (const rel of dirs) {
    copyFiltered(path.join(REPO_ROOT, rel), path.join(tmpRepo, rel));
  }

  if (includeTests) {
    const testsDir = path.join(REPO_ROOT, "tests");
    if (fs.existsSync(testsDir)) {
      fs.mkdirSync(path.join(tmpRepo, "tests"), { recursive: true });
      for (const entry of fs.readdirSync(testsDir, { withFileTypes: true })) {
        if (entry.isFile() && entry.name.endsWith(".mjs")) {
          copyFiltered(
            path.join(testsDir, entry.name),
            path.join(tmpRepo, "tests", entry.name),
          );
        }
      }
    }
  }

  // Minimal sites/reality-rift subset (never app/ui/node_modules/.next)
  const rrItems = [
    "sites/reality-rift/AGENTS.md",
    "sites/reality-rift/CLAUDE.md",
    "sites/reality-rift/SPEC.md",
    "sites/reality-rift/.web-coding",
    "sites/reality-rift/.agents/skills/web-coding",
  ];
  for (const rel of rrItems) {
    const src = path.join(REPO_ROOT, rel);
    if (fs.existsSync(src)) {
      copyFiltered(src, path.join(tmpRepo, rel));
    }
  }

  if (gitInit) {
    const env = initTempGitRepo(tmpRepo, initialBranch);
    if (initialCommit) {
      const add = runCmd("git", ["add", "-A"], { cwd: tmpRepo, env });
      assert.equal(add.status, 0, formatCmdDiag(add, "git add"));
      const commit = runCmd("git", ["commit", "-m", "chore: e2e temp repo seed"], {
        cwd: tmpRepo,
        env,
      });
      assert.equal(commit.status, 0, formatCmdDiag(commit, "git commit"));
    }
  }

  return tmpRepo;
}

/**
 * Mount guard-push.sh.tmpl into a temp project alongside canonical scripts
 * copied to .agents/skills/web-coding/scripts/ so both self-contained and
 * guard-push-core.mjs-delegating implementations work identically.
 */
export function mountGuardPushHook(t, opts = {}) {
  const {
    dir = makeTempDir(t, "wcs-e2e-guard-"),
    branch = "feat/demo",
    initGit = true,
  } = opts;

  const tmplPath = path.join(
    REPO_ROOT,
    "skills/web-coding/assets/templates/guard-push.sh.tmpl",
  );
  assert.ok(fs.existsSync(tmplPath), `Missing template: ${tmplPath}`);

  const hookPath = path.join(dir, ".claude/hooks/guard-push.sh");
  fs.mkdirSync(path.dirname(hookPath), { recursive: true });
  fs.copyFileSync(tmplPath, hookPath);
  fs.chmodSync(hookPath, 0o755);

  const canonicalScripts = path.join(REPO_ROOT, "skills/web-coding/scripts");
  const destScripts = path.join(dir, ".agents/skills/web-coding/scripts");
  copyFiltered(canonicalScripts, destScripts);

  let gitEnv = cleanGitEnv();
  if (initGit) {
    gitEnv = initTempGitRepo(dir, branch);
    fs.writeFileSync(path.join(dir, "README.md"), "# temp\n");
    runCmd("git", ["add", "README.md"], { cwd: dir, env: gitEnv });
    runCmd("git", ["commit", "-m", "init"], { cwd: dir, env: gitEnv });
  }

  return { dir, hookPath, gitEnv };
}

/**
 * Mount githooks/pre-push.tmpl into a temp project alongside canonical scripts
 * copied to .agents/skills/web-coding/scripts/ with executable mode 0o755.
 */
export function mountPrePushHook(t, opts = {}) {
  const {
    dir = makeTempDir(t, "wcs-e2e-prepush-"),
    initGit = false,
    branch = "main",
  } = opts;

  const tmplPath = path.join(
    REPO_ROOT,
    "skills/web-coding/assets/templates/githooks/pre-push.tmpl",
  );
  assert.ok(
    fs.existsSync(tmplPath),
    `Expected agent-neutral git pre-push template to exist at ${tmplPath}`,
  );

  const hookPath = path.join(dir, ".githooks/pre-push");
  fs.mkdirSync(path.dirname(hookPath), { recursive: true });
  fs.copyFileSync(tmplPath, hookPath);
  fs.chmodSync(hookPath, 0o755);

  const canonicalScripts = path.join(REPO_ROOT, "skills/web-coding/scripts");
  const destScripts = path.join(dir, ".agents/skills/web-coding/scripts");
  copyFiltered(canonicalScripts, destScripts);

  let gitEnv = cleanGitEnv();
  if (initGit) {
    gitEnv = initTempGitRepo(dir, branch);
  }

  return { dir, hookPath, gitEnv };
}

/**
 * Create a realistic offline P2/P3 data-app (auth, user-data, L3, P3, nextjs/supabase/vercel)
 * project fixture in os.tmpdir().
 */
export function createP2P3Fixture(t, opts = {}) {
  const { useGitHook = true } = opts;
  const dir = makeTempDir(t, "wcs-e2e-p2p3-");

  const gitEnv = initTempGitRepo(dir, "feat/p3-work");

  // .web-coding/state.md
  fs.mkdirSync(path.join(dir, ".web-coding"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, ".web-coding/state.md"),
    `---
web-coding-state: "1"
plugin-version: "0.3.0"
category: data-app
profile: ""
traits: "auth, user-data"
persistence: L3
phase: P3
execution: local
stack: "nextjs, supabase, vercel"
contract-version: "1.0.0"
updated: "2026-12-11"
---

# Project state

## Routing decision
- Category: data-app
- Traits: auth, user-data
- Persistence: L3 (Supabase Postgres with RLS)

## Gate progress

### P3 Database
- [ ] G-P3-01 RLS policies verified for every user table (reviewer)

## Decisions

| Date | Decision | Status |
|---|---|---|
| 2026-12-11 | Initialize offline P2/P3 fixture. | active |

## Pitfalls checked

- P2 2026-12-11: WC-AUTH-001, WC-SEC-001
- P3 2026-12-11: WC-DATA-001, WC-AUTH-002

## Open questions

- None.
`,
  );

  // .env.example (blank values only)
  fs.writeFileSync(
    path.join(dir, ".env.example"),
    [
      "# Server and client env vars (names only, never values)",
      "NEXT_PUBLIC_SUPABASE_URL=",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY=",
      "SUPABASE_SERVICE_ROLE_KEY=",
      "",
    ].join("\n"),
  );

  // .nvmrc
  fs.writeFileSync(path.join(dir, ".nvmrc"), "22\n");

  // package.json + package-lock.json
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify(
      {
        name: "e2e-p2p3-fixture",
        version: "0.1.0",
        private: true,
        scripts: {
          validate: "node scripts/validate.mjs",
          build: "npm run validate && next build",
          check: "npm run validate",
        },
        dependencies: {
          next: "16.0.0",
          react: "19.0.0",
        },
      },
      null,
      2,
    ) + "\n",
  );
  fs.writeFileSync(
    path.join(dir, "package-lock.json"),
    JSON.stringify(
      {
        name: "e2e-p2p3-fixture",
        version: "0.1.0",
        lockfileVersion: 3,
        packages: {},
      },
      null,
      2,
    ) + "\n",
  );

  // src/server/dal.ts
  fs.mkdirSync(path.join(dir, "src/server"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "src/server/dal.ts"),
    [
      'import "server-only";',
      "",
      "export async function getCurrentUser(supabase: { auth: { getUser: () => Promise<unknown> } }) {",
      "  return supabase.auth.getUser();",
      "}",
      "",
    ].join("\n"),
  );

  // supabase/migrations/0001_rls.sql
  fs.mkdirSync(path.join(dir, "supabase/migrations"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "supabase/migrations/0001_rls.sql"),
    [
      "create table if not exists public.notes (",
      "  id uuid primary key default gen_random_uuid(),",
      "  owner_id uuid not null,",
      "  body text not null",
      ");",
      "alter table public.notes enable row level security;",
      "create policy notes_owner_select on public.notes",
      "  for select using (auth.uid() = owner_id);",
      "",
    ].join("\n"),
  );

  // Workflows from templates (or clean minimal fallback if template missing)
  fs.mkdirSync(path.join(dir, ".github/workflows"), { recursive: true });
  const tmplDir = path.join(REPO_ROOT, "skills/web-coding/assets/templates");
  for (const [tmplName, outName] of [
    ["ci.yml.tmpl", "ci.yml"],
    ["main-guard.yml.tmpl", "main-guard.yml"],
  ]) {
    const src = path.join(tmplDir, tmplName);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(dir, ".github/workflows", outName));
    }
  }

  // Copy canonical scripts into .agents/skills/web-coding/scripts/
  copyFiltered(
    path.join(REPO_ROOT, "skills/web-coding/scripts"),
    path.join(dir, ".agents/skills/web-coding/scripts"),
  );

  // Push guard hook
  const prePushTmpl = path.join(tmplDir, "githooks/pre-push.tmpl");
  if (useGitHook && fs.existsSync(prePushTmpl)) {
    fs.mkdirSync(path.join(dir, ".githooks"), { recursive: true });
    fs.copyFileSync(prePushTmpl, path.join(dir, ".githooks/pre-push"));
    fs.chmodSync(path.join(dir, ".githooks/pre-push"), 0o755);
  } else {
    // Also wire .claude/hooks/guard-push.sh + settings.json so guard-hook passes even pre-M3
    fs.mkdirSync(path.join(dir, ".claude/hooks"), { recursive: true });
    const guardTmpl = path.join(tmplDir, "guard-push.sh.tmpl");
    if (fs.existsSync(guardTmpl)) {
      fs.copyFileSync(guardTmpl, path.join(dir, ".claude/hooks/guard-push.sh"));
      fs.chmodSync(path.join(dir, ".claude/hooks/guard-push.sh"), 0o755);
    }
    fs.writeFileSync(
      path.join(dir, ".claude/settings.json"),
      JSON.stringify(
        {
          hooks: {
            PreToolUse: [
              {
                matcher: "Bash",
                hooks: [
                  {
                    type: "command",
                    command: 'bash "$CLAUDE_PROJECT_DIR/.claude/hooks/guard-push.sh"',
                    timeout: 30,
                  },
                ],
              },
            ],
          },
        },
        null,
        2,
      ) + "\n",
    );
  }

  // Commit clean fixture files so git-aware wc-check rules run smoothly
  runCmd("git", ["add", "-A"], { cwd: dir, env: gitEnv });
  runCmd("git", ["commit", "-m", "chore: seed p2p3 fixture"], {
    cwd: dir,
    env: gitEnv,
  });

  return { dir, gitEnv };
}
