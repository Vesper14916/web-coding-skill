import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  REALITY_RIFT_BASE_COMMIT,
  REALITY_RIFT_FROZEN_PATHS,
  REPO_ROOT,
  formatCmdDiag,
  makeTempDir,
  parseFrontmatter,
  parseJsonStrict,
  runCmd,
  runNode,
  runSkillsRefValidate,
  sha256File,
  walkFiles,
} from "../helpers/e2e-env.mjs";
import { copyRepoToTemp } from "../helpers/fixtures.mjs";

const SYNC_SCRIPT = path.join(REPO_ROOT, "scripts/sync-skill.mjs");

// ============================================================================
// F01: Integration branch & root .gitignore (5 tests)
// ============================================================================

test("T1-F01-1 [F01] [M1] root .gitignore ignores .agents/teamwork/ while preserving .agents/skills/", () => {
  const gitignorePath = path.join(REPO_ROOT, ".gitignore");
  assert.ok(fs.existsSync(gitignorePath), "Root .gitignore must exist");
  const content = fs.readFileSync(gitignorePath, "utf8");
  assert.match(content, /^\.agents\/teamwork\/?$/m, ".gitignore must ignore .agents/teamwork/");

  const ignored = runCmd("git", ["check-ignore", ".agents/teamwork/scratch.md"]);
  assert.equal(
    ignored.status,
    0,
    formatCmdDiag(ignored, "git check-ignore .agents/teamwork/scratch.md should exit 0"),
  );

  const preserved = runCmd("git", [
    "check-ignore",
    "sites/reality-rift/.agents/skills/web-coding/SKILL.md",
  ]);
  assert.equal(
    preserved.status,
    1,
    formatCmdDiag(preserved, "git check-ignore on .agents/skills/ must exit 1 (not ignored)"),
  );
});

test("T1-F01-2 [F01] [M1] .git/info/exclude hides PROJECT.md, TEST_INFRA.md, TEST_READY.md and none are tracked", () => {
  const excludePath = path.join(REPO_ROOT, ".git/info/exclude");
  assert.ok(fs.existsSync(excludePath), ".git/info/exclude must exist");
  const excludeText = fs.readFileSync(excludePath, "utf8");

  for (const name of ["PROJECT.md", "TEST_INFRA.md", "TEST_READY.md"]) {
    assert.match(
      excludeText,
      new RegExp(`^${name.replace(".", "\\.")}$`, "m"),
      `.git/info/exclude must contain ${name}`,
    );
    const tracked = runCmd("git", ["ls-files", "--", name]);
    assert.equal(tracked.status, 0, formatCmdDiag(tracked, `git ls-files ${name}`));
    assert.equal(
      tracked.stdout.trim(),
      "",
      `${name} must NOT be tracked in git index`,
    );
  }
});

test("T1-F01-3 [F01] [M1] root .gitignore ignores .env* files while keeping !.env.example", () => {
  const gitignoreText = fs.readFileSync(path.join(REPO_ROOT, ".gitignore"), "utf8");
  assert.match(gitignoreText, /^\.env\*$/m, ".gitignore must contain .env*");
  assert.match(gitignoreText, /^!\.env\.example$/m, ".gitignore must contain !.env.example");

  const envLocal = runCmd("git", ["check-ignore", ".env.local"]);
  assert.equal(envLocal.status, 0, formatCmdDiag(envLocal, ".env.local must be ignored"));

  const envExample = runCmd("git", ["check-ignore", ".env.example"]);
  assert.equal(envExample.status, 1, formatCmdDiag(envExample, ".env.example must NOT be ignored"));
});

test("T1-F01-4 [F01] [M1] active branch is a non-main feature branch descended from 41ef027", () => {
  const branchRes = runCmd("git", ["branch", "--show-current"]);
  assert.equal(branchRes.status, 0, formatCmdDiag(branchRes, "git branch --show-current"));
  const branch = branchRes.stdout.trim();
  assert.ok(branch.length > 0, "Expected non-empty active git branch");
  assert.notEqual(branch, "main", "Work must happen on a feature branch, not main");

  const anc = runCmd("git", ["merge-base", "--is-ancestor", REALITY_RIFT_BASE_COMMIT, "HEAD"]);
  assert.equal(
    anc.status,
    0,
    formatCmdDiag(anc, `HEAD must descend from ${REALITY_RIFT_BASE_COMMIT}`),
  );
});

test("T1-F01-5 [F01] [M1] Reality Rift P2 frozen app directories have zero diffs against 41ef027", () => {
  const diffRes = runCmd("git", [
    "diff",
    "--name-only",
    REALITY_RIFT_BASE_COMMIT,
    "--",
    ...REALITY_RIFT_FROZEN_PATHS,
  ]);
  assert.equal(diffRes.status, 0, formatCmdDiag(diffRes, "git diff frozen Reality Rift paths"));
  const changed = diffRes.stdout
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  assert.deepEqual(
    changed,
    [],
    `Frozen Reality Rift P2 app files must remain untouched vs ${REALITY_RIFT_BASE_COMMIT}, found:\n${changed.join("\n")}`,
  );
});

// ============================================================================
// F02: P0 SKILL.md:3 YAML frontmatter fix (5 tests)
// ============================================================================

test("T1-F02-1 [F02] [M1] live skills-ref validate passes on canonical skills/web-coding", () => {
  const res = runSkillsRefValidate("skills/web-coding");
  assert.equal(res.status, 0, formatCmdDiag(res, "skills-ref validate skills/web-coding"));
});

test("T1-F02-2 [F02] [M1] live skills-ref validate passes on plugin adapter plugins/web-coding/skills/web-coding", () => {
  const res = runSkillsRefValidate("plugins/web-coding/skills/web-coding");
  assert.equal(
    res.status,
    0,
    formatCmdDiag(res, "skills-ref validate plugins/web-coding/skills/web-coding"),
  );
});

test("T1-F02-3 [F02] [M1] live skills-ref validate passes on vendored sites/reality-rift/.agents/skills/web-coding", () => {
  const res = runSkillsRefValidate("sites/reality-rift/.agents/skills/web-coding");
  assert.equal(
    res.status,
    0,
    formatCmdDiag(res, "skills-ref validate sites/reality-rift/.agents/skills/web-coding"),
  );
});

test("T1-F02-4 [F02] [M1] canonical skills/web-coding/SKILL.md obeys <= 500 lines and non-empty description <= 1024 chars", () => {
  const skillMdPath = path.join(REPO_ROOT, "skills/web-coding/SKILL.md");
  const content = fs.readFileSync(skillMdPath, "utf8");
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  assert.ok(
    lines.length <= 500,
    `SKILL.md exceeds 500-line spec limit (got ${lines.length} lines)`,
  );

  const fm = parseFrontmatter(content);
  assert.equal(fm.ok, true, `Frontmatter parse failed: ${fm.error}`);
  assert.equal(typeof fm.data.description, "string", "description must be a string");
  assert.ok(fm.data.description.trim().length > 0, "description must be non-empty");
  assert.ok(
    fm.data.description.length <= 1024,
    `description exceeds 1024 chars (got ${fm.data.description.length})`,
  );
});

test("T1-F02-5 [F02] [M1] canonical SKILL.md frontmatter declares name, license, metadata, semver version, and safe CJK colon examples", () => {
  const content = fs.readFileSync(path.join(REPO_ROOT, "skills/web-coding/SKILL.md"), "utf8");
  const fm = parseFrontmatter(content);
  assert.equal(fm.ok, true, `Frontmatter parse failed: ${fm.error}`);
  assert.equal(fm.data.name, "web-coding", "frontmatter name must be 'web-coding'");
  assert.ok(
    typeof fm.data.license === "string" && fm.data.license.length > 0,
    "frontmatter license must be declared",
  );
  assert.ok(
    fm.data.metadata && typeof fm.data.metadata === "object",
    "frontmatter metadata block must exist",
  );
  assert.equal(
    String(fm.data.metadata["web-coding-core"]),
    "1",
    "metadata.web-coding-core must be '1'",
  );
  assert.match(
    String(fm.data.metadata["web-coding-version"]),
    /^\d+\.\d+\.\d+$/,
    "metadata.web-coding-version must be semver (x.y.z)",
  );
  assert.match(
    fm.data.description,
    /Chinese requests too:\s*.*做一个网站/,
    "description must safely preserve ': ' CJK trigger examples",
  );
});

// ============================================================================
// F03: Canonical skills/web-coding/ promotion (5 tests)
// ============================================================================

test("T1-F03-1 [F03] [M1] canonical Layer 1 skills/web-coding/ contains SKILL.md, references/, scripts/, and assets/templates/", () => {
  const base = path.join(REPO_ROOT, "skills/web-coding");
  assert.ok(fs.existsSync(path.join(base, "SKILL.md")), "skills/web-coding/SKILL.md missing");
  for (const sub of ["references", "scripts", "assets/templates"]) {
    const p = path.join(base, sub);
    assert.ok(
      fs.existsSync(p) && fs.statSync(p).isDirectory(),
      `Expected canonical directory skills/web-coding/${sub}`,
    );
  }
});

test("T1-F03-2 [F03] [M1] Layer 2 plugins/web-coding/ contains .claude-plugin/plugin.json, agents/reviewer.md, and skills/web-coding/", () => {
  const base = path.join(REPO_ROOT, "plugins/web-coding");
  const pluginJsonPath = path.join(base, ".claude-plugin/plugin.json");
  assert.ok(fs.existsSync(pluginJsonPath), "plugins/web-coding/.claude-plugin/plugin.json missing");
  const pluginJson = parseJsonStrict(
    fs.readFileSync(pluginJsonPath, "utf8"),
    "plugins/web-coding/.claude-plugin/plugin.json",
  );
  assert.equal(pluginJson.name, "web-coding");

  const reviewerPath = path.join(base, "agents/reviewer.md");
  assert.ok(fs.existsSync(reviewerPath), "plugins/web-coding/agents/reviewer.md missing");
  const reviewerFm = parseFrontmatter(fs.readFileSync(reviewerPath, "utf8"));
  assert.equal(reviewerFm.ok, true, `agents/reviewer.md must have valid frontmatter: ${reviewerFm.error}`);
  assert.equal(reviewerFm.data.name, "reviewer");

  assert.ok(
    fs.existsSync(path.join(base, "skills/web-coding/SKILL.md")),
    "plugins/web-coding/skills/web-coding/SKILL.md missing",
  );
});

test("T1-F03-3 [F03] [M1] .claude-plugin/marketplace.json validly indexes ./plugins/web-coding", () => {
  const mpPath = path.join(REPO_ROOT, ".claude-plugin/marketplace.json");
  assert.ok(fs.existsSync(mpPath), ".claude-plugin/marketplace.json missing");
  const mp = parseJsonStrict(fs.readFileSync(mpPath, "utf8"), ".claude-plugin/marketplace.json");
  assert.ok(Array.isArray(mp.plugins) && mp.plugins.length > 0, "marketplace.json must list plugins");
  const wc = mp.plugins.find((p) => p.name === "web-coding");
  assert.ok(wc, "marketplace.json must index plugin 'web-coding'");
  assert.equal(wc.source, "./plugins/web-coding");
  assert.ok(
    fs.existsSync(path.resolve(REPO_ROOT, wc.source)),
    `marketplace plugin source ${wc.source} must exist on disk`,
  );
});

test("T1-F03-4 [F03] [M1] canonical executable bits are preserved on scripts/check-state.mjs and assets/templates/session-start.sh.tmpl", () => {
  for (const rel of [
    "skills/web-coding/scripts/check-state.mjs",
    "skills/web-coding/assets/templates/session-start.sh.tmpl",
  ]) {
    const full = path.join(REPO_ROOT, rel);
    assert.ok(fs.existsSync(full), `Expected canonical file ${rel}`);
    const mode = fs.statSync(full).mode;
    assert.ok(
      (mode & 0o111) !== 0,
      `Expected executable bit (+x) to be preserved on ${rel} (mode=${(mode & 0o777).toString(8)})`,
    );
  }
});

test("T1-F03-5 [F03] [M1] zero-dependency invariant holds across all .mjs files under scripts/ and skills/web-coding/scripts/", () => {
  const mjsFiles = [
    ...walkFiles(path.join(REPO_ROOT, "scripts"), (_, name) => name.endsWith(".mjs")),
    ...walkFiles(path.join(REPO_ROOT, "skills/web-coding/scripts"), (_, name) =>
      name.endsWith(".mjs"),
    ),
  ];
  assert.ok(mjsFiles.length >= 5, `Expected >= 5 .mjs scripts, found ${mjsFiles.length}`);

  const importSpecRe =
    /(?:^\s*import\s+(?:[^'"\n]+\s+from\s+)?|^\s*export\s+[^'"\n]+\s+from\s+|\bimport\s*\(\s*|\brequire\s*\(\s*)["']([^"']+)["']/gm;
  const violations = [];
  for (const file of mjsFiles) {
    const src = fs.readFileSync(file, "utf8");
    let m;
    while ((m = importSpecRe.exec(src)) !== null) {
      const spec = m[1];
      if (!spec.startsWith("node:") && !spec.startsWith("./") && !spec.startsWith("../")) {
        violations.push(`${path.relative(REPO_ROOT, file)} imports external "${spec}"`);
      }
    }
  }
  assert.deepEqual(
    violations,
    [],
    `External non-node: imports are forbidden:\n  - ${violations.join("\n  - ")}`,
  );
});

// ============================================================================
// F04: Root AGENTS.md & CLAUDE.md shim (5 tests)
// ============================================================================

test("T1-F04-1 [F04] [M1] root AGENTS.md exists and documents canonical skills/web-coding/ two-layer architecture", () => {
  const agentsPath = path.join(REPO_ROOT, "AGENTS.md");
  assert.ok(fs.existsSync(agentsPath), "Root AGENTS.md must exist");
  const text = fs.readFileSync(agentsPath, "utf8");
  assert.match(text, /skills\/web-coding\//, "AGENTS.md must identify skills/web-coding/");
  assert.match(text, /canonical/i, "AGENTS.md must designate skills/web-coding/ as canonical");
  assert.match(text, /plugins\/web-coding\//, "AGENTS.md must document Layer 2 plugins/web-coding/");
});

test("T1-F04-2 [F04] [M1] root AGENTS.md forbids hand-editing mirrors and protects deployed sites/reality-rift/ app code", () => {
  const text = fs.readFileSync(path.join(REPO_ROOT, "AGENTS.md"), "utf8");
  assert.match(
    text,
    /never\s+hand-edit|do\s+not\s+hand-edit/i,
    "AGENTS.md must forbid hand-editing generated mirrors",
  );
  assert.match(text, /plugins\/web-coding\/skills\/web-coding\//);
  assert.match(text, /plugins\/web-coding\/agents\/reviewer\.md/);
  assert.match(text, /sites\/\*\/\.agents\/skills\/web-coding\//);
  assert.match(
    text,
    /sites\/reality-rift\//,
    "AGENTS.md must document protection of deployed sites/reality-rift/ app code",
  );
});

test("T1-F04-3 [F04] [M1] root AGENTS.md documents sync-skill.mjs and verification commands", () => {
  const text = fs.readFileSync(path.join(REPO_ROOT, "AGENTS.md"), "utf8");
  assert.match(text, /scripts\/sync-skill\.mjs\s+sync/, "AGENTS.md must document sync command");
  assert.match(text, /scripts\/sync-skill\.mjs\s+check\s+--all/, "AGENTS.md must document check --all");
  assert.match(text, /skills-ref\s+validate/, "AGENTS.md must document skills-ref validate");
  assert.match(text, /pitfalls\.mjs\s+lint/, "AGENTS.md must document pitfalls.mjs lint");
  assert.match(text, /check-state\.mjs/, "AGENTS.md must document check-state.mjs");
});

test("T1-F04-4 [F04] [M1] root CLAUDE.md starts with @AGENTS.md as a thin Claude shim", () => {
  const claudePath = path.join(REPO_ROOT, "CLAUDE.md");
  assert.ok(fs.existsSync(claudePath), "Root CLAUDE.md must exist");
  const lines = fs.readFileSync(claudePath, "utf8").replace(/\r\n/g, "\n").split("\n");
  assert.equal(lines[0].trim(), "@AGENTS.md", "Root CLAUDE.md must begin with @AGENTS.md");
});

test("T1-F04-5 [F04] [M1] root CLAUDE.md notes generated Claude plugin adapter synced via sync-skill.mjs", () => {
  const text = fs.readFileSync(path.join(REPO_ROOT, "CLAUDE.md"), "utf8");
  assert.match(text, /plugins\/web-coding\//, "CLAUDE.md must mention plugins/web-coding/");
  assert.match(text, /sync-skill\.mjs/, "CLAUDE.md must reference scripts/sync-skill.mjs");
});

// ============================================================================
// F05: Skill copy sync/upgrade CLI (scripts/sync-skill.mjs) (5 tests)
// ============================================================================

test("T1-F05-1 [F05] [M1] sync --adapters --json mirrors canonical skill and generates reviewer.md with Claude frontmatter", (t) => {
  const tmpRepo = copyRepoToTemp(t, { prefix: "wcs-t1-f05-1-" });
  // Intentionally remove generated adapter outputs to verify clean generation
  fs.rmSync(path.join(tmpRepo, "plugins/web-coding/skills/web-coding"), {
    recursive: true,
    force: true,
  });
  fs.rmSync(path.join(tmpRepo, "plugins/web-coding/agents/reviewer.md"), { force: true });

  const syncRes = runNode(SYNC_SCRIPT, ["sync", "--adapters", "--json", "--repo-root", tmpRepo]);
  assert.equal(syncRes.status, 0, formatCmdDiag(syncRes, "sync --adapters --json"));
  const syncJson = parseJsonStrict(syncRes.stdout, "sync --adapters --json");
  assert.equal(syncJson.ok, true);
  assert.equal(syncJson.scope, "adapters");
  assert.ok(syncJson.adapters.added.length > 0, "Expected canonical files to be added to adapter");

  const reviewerPath = path.join(tmpRepo, "plugins/web-coding/agents/reviewer.md");
  assert.ok(fs.existsSync(reviewerPath), "Generated plugins/web-coding/agents/reviewer.md must exist");
  const reviewerText = fs.readFileSync(reviewerPath, "utf8");
  const fm = parseFrontmatter(reviewerText);
  assert.equal(fm.ok, true, `Generated reviewer.md must have valid frontmatter: ${fm.error}`);
  assert.equal(fm.data.name, "reviewer");
  const canonicalReviewer = fs
    .readFileSync(path.join(tmpRepo, "skills/web-coding/references/reviewer.md"), "utf8")
    .replace(/^<!--[\s\S]*?-->\s*/, "")
    .trim();
  assert.equal(
    fm.body.trim(),
    canonicalReviewer,
    "Generated reviewer.md body must match canonical reviewer.md (minus leading HTML comment)",
  );

  const checkRes = runNode(SYNC_SCRIPT, ["check", "--adapters", "--json", "--repo-root", tmpRepo]);
  assert.equal(checkRes.status, 0, formatCmdDiag(checkRes, "check --adapters --json"));
  const checkJson = parseJsonStrict(checkRes.stdout, "check --adapters --json");
  assert.equal(checkJson.clean, true);
  assert.equal(checkJson.adapters.reviewerInSync, true);
});

test("T1-F05-2 [F05] [M1] sync --target --json copies skill, writes SHA-256 .skill-manifest.json, and updates state.md plugin-version", (t) => {
  const tmpProj = makeTempDir(t, "wcs-t1-f05-2-");
  fs.mkdirSync(path.join(tmpProj, ".web-coding"), { recursive: true });
  const statePath = path.join(tmpProj, ".web-coding/state.md");
  const templateState = fs
    .readFileSync(path.join(REPO_ROOT, "skills/web-coding/assets/templates/state.md"), "utf8")
    .replace('plugin-version: "{{plugin-version}}"', 'plugin-version: "0.2.0"');
  fs.writeFileSync(statePath, templateState);

  const syncRes = runNode(SYNC_SCRIPT, ["sync", "--target", tmpProj, "--json"]);
  assert.equal(syncRes.status, 0, formatCmdDiag(syncRes, "sync --target --json"));
  const syncJson = parseJsonStrict(syncRes.stdout, "sync --target --json");
  assert.equal(syncJson.ok, true);
  assert.equal(syncJson.target.manifestWritten, true);
  assert.equal(syncJson.target.stateMd.updated, true);

  const manifestPath = path.join(tmpProj, ".agents/skills/web-coding/.skill-manifest.json");
  assert.ok(fs.existsSync(manifestPath), ".skill-manifest.json must be written");
  const manifest = parseJsonStrict(fs.readFileSync(manifestPath, "utf8"), ".skill-manifest.json");
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.skillVersion, syncJson.skillVersion);
  assert.ok(typeof manifest.syncedAt === "string" && manifest.syncedAt.length > 0);
  assert.ok(manifest.files && typeof manifest.files === "object");

  const skillMdHash = sha256File(path.join(tmpProj, ".agents/skills/web-coding/SKILL.md"));
  assert.equal(manifest.files["SKILL.md"], skillMdHash, "Manifest SHA-256 must match SKILL.md");

  const updatedState = fs.readFileSync(statePath, "utf8");
  assert.match(
    updatedState,
    new RegExp(`plugin-version:\\s*"${syncJson.skillVersion.replace(/\./g, "\\.")}"`),
    "state.md plugin-version must be updated to canonical skillVersion",
  );
});

test("T1-F05-3 [F05] [M1] sync --target --dry-run exits 0 without creating or modifying files", (t) => {
  const tmpProj = makeTempDir(t, "wcs-t1-f05-3-");
  const res = runNode(SYNC_SCRIPT, ["sync", "--target", tmpProj, "--dry-run", "--json"]);
  assert.equal(res.status, 0, formatCmdDiag(res, "sync --target --dry-run"));
  const json = parseJsonStrict(res.stdout, "sync --target --dry-run --json");
  assert.equal(json.ok, true);
  assert.equal(json.dryRun, true);
  assert.equal(
    fs.existsSync(path.join(tmpProj, ".agents")),
    false,
    "--dry-run must NOT create .agents/ directory",
  );
});

test("T1-F05-4 [F05] [M1] sync --all --json syncs adapter and all sites/*/ copies so check --all --json exits 0", (t) => {
  const tmpRepo = copyRepoToTemp(t, { prefix: "wcs-t1-f05-4-" });
  // First normalize temp repo baseline, then introduce upstream canonical change
  const initSync = runNode(SYNC_SCRIPT, ["sync", "--all", "--force", "--repo-root", tmpRepo]);
  assert.equal(initSync.status, 0, formatCmdDiag(initSync, "initial temp sync --all"));

  const canonTaste = path.join(tmpRepo, "skills/web-coding/references/taste.md");
  fs.appendFileSync(canonTaste, "\n<!-- e2e sync-all test marker -->\n");

  const syncAll = runNode(SYNC_SCRIPT, ["sync", "--all", "--json", "--repo-root", tmpRepo]);
  assert.equal(syncAll.status, 0, formatCmdDiag(syncAll, "sync --all --json"));
  const syncJson = parseJsonStrict(syncAll.stdout, "sync --all --json");
  assert.equal(syncJson.ok, true);
  assert.ok(syncJson.targets.length >= 1, "Expected at least 1 site target synced");

  const checkAll = runNode(SYNC_SCRIPT, ["check", "--all", "--json", "--repo-root", tmpRepo]);
  assert.equal(checkAll.status, 0, formatCmdDiag(checkAll, "check --all --json"));
  const checkJson = parseJsonStrict(checkAll.stdout, "check --all --json");
  assert.equal(checkJson.clean, true);
  assert.equal(checkJson.adapters.clean, true);
  assert.ok(checkJson.targets.every((tgt) => tgt.clean === true));
});

test("T1-F05-5 [F05] [M1] live status --target sites/reality-rift --json reports valid manifest and clean local copy", () => {
  const res = runNode(SYNC_SCRIPT, ["status", "--target", "sites/reality-rift", "--json"]);
  // Status may be 0 (fully clean) or 1 (upstream drift during concurrent M2/M3 edits), never 2
  assert.ok(
    res.status === 0 || res.status === 1,
    formatCmdDiag(res, "status --target sites/reality-rift --json"),
  );
  const json = parseJsonStrict(res.stdout, "status --target sites/reality-rift --json");
  assert.equal(json.command, "status");
  assert.equal(json.targetExists, true);
  assert.equal(json.manifestPresent, true);
  assert.equal(json.manifestValid, true);
  assert.equal(json.manifestError, null);
  assert.equal(json.localClean, true, "Local vendored copy in sites/reality-rift must not have ad-hoc edits");
  assert.deepEqual(json.localModified, []);
  assert.deepEqual(json.localAdded, []);
  assert.deepEqual(json.localDeleted, []);
  assert.match(String(json.canonicalVersion), /^\d+\.\d+\.\d+$/);
  assert.match(String(json.manifestVersion), /^\d+\.\d+\.\d+$/);
});
