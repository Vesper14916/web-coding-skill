import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");
const CLI_PATH = path.join(REPO_ROOT, "scripts", "sync-skill.mjs");

const tempDirs = [];

function makeTempDir(prefix = "sync-skill-test-") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function sha256(content) {
  return createHash("sha256").update(content).digest("hex");
}

function writeFile(filePath, content, mode = null) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
  if (mode !== null) {
    fs.chmodSync(filePath, mode);
  }
}

function snapshotTree(rootDir) {
  const result = {};
  if (!fs.existsSync(rootDir)) return result;
  function walk(cur, prefix) {
    const entries = fs.readdirSync(cur, { withFileTypes: true });
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const e of entries) {
      const abs = path.join(cur, e.name);
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.isDirectory()) {
        walk(abs, rel);
      } else if (e.isFile()) {
        const st = fs.statSync(abs);
        result[rel] = {
          sha256: sha256(fs.readFileSync(abs)),
          exec: (st.mode & 0o111) !== 0,
        };
      }
    }
  }
  walk(rootDir, "");
  return result;
}

function createFixtureRepo({ version = "0.3.0", initGit = true } = {}) {
  const root = makeTempDir("sync-skill-repo-");
  const skillDir = path.join(root, "skills", "web-coding");

  writeFile(
    path.join(skillDir, "SKILL.md"),
    [
      "---",
      "name: web-coding",
      'description: "Fixture skill for sync-skill unit tests."',
      "license: MIT",
      "metadata:",
      '  web-coding-core: "1"',
      `  web-coding-version: "${version}"`,
      "---",
      "",
      "# Fixture Skill",
      "",
    ].join("\n"),
  );

  writeFile(
    path.join(skillDir, "references", "reviewer.md"),
    [
      "<!-- Leading comment stripped in Claude adapter -->",
      "",
      "You are the reviewer for a website project.",
      "",
      "## Rules",
      "Never edit files.",
      "",
    ].join("\n"),
  );

  writeFile(
    path.join(skillDir, "references", "nested", "guide.md"),
    "# Guide\nInitial guide body.\n",
  );

  writeFile(
    path.join(skillDir, "scripts", "tool.mjs"),
    "#!/usr/bin/env node\nconsole.log('ok');\n",
    0o755,
  );

  let commitSha = "unknown";
  if (initGit) {
    execFileSync("git", ["init", "-q", "."], { cwd: root });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: root });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: root });
    execFileSync("git", ["add", "-A"], { cwd: root });
    execFileSync("git", ["commit", "-q", "-m", "fixture"], { cwd: root });
    commitSha = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: root,
      encoding: "utf8",
    }).trim();
  }

  return { root, skillDir, commitSha };
}

function runCli(args, { cwd = REPO_ROOT } = {}) {
  return spawnSync(process.execPath, [CLI_PATH, ...args], {
    cwd,
    encoding: "utf8",
  });
}

describe("sync-skill.mjs CLI", () => {
  describe("sync --adapters", () => {
    it("mirrors canonical files, preserves executable bits, updates changed files, deletes stale files/dirs, and generates exact reviewer.md", () => {
      const { root, skillDir } = createFixtureRepo();

      // Initial sync
      const r1 = runCli(["sync", "--adapters", "--repo-root", root, "--json"]);
      assert.equal(r1.status, 0, r1.stderr);
      const j1 = JSON.parse(r1.stdout);
      assert.equal(j1.ok, true);
      assert.equal(j1.adapters.added.length, 4);
      assert.equal(j1.adapters.reviewerAction, "added");

      const adapterSkillDir = path.join(root, "plugins", "web-coding", "skills", "web-coding");
      const adapterReviewerPath = path.join(root, "plugins", "web-coding", "agents", "reviewer.md");
      const copiedExec = path.join(adapterSkillDir, "scripts", "tool.mjs");
      assert.notEqual(fs.statSync(copiedExec).mode & 0o111, 0, "executable bit should be preserved");

      const reviewerContent = fs.readFileSync(adapterReviewerPath, "utf8");
      assert.ok(reviewerContent.startsWith("---\nname: reviewer\n"), "starts with Claude frontmatter");
      assert.ok(reviewerContent.includes("tools: Read, Grep, Glob\n---\n\nYou are the reviewer"));
      assert.ok(!reviewerContent.includes("Leading comment stripped"));

      // Plant stale file in nested stale dir & mutate canonical file
      const staleDir = path.join(adapterSkillDir, "stale-dir", "deep");
      writeFile(path.join(staleDir, "old.md"), "stale");
      writeFile(path.join(skillDir, "references", "nested", "guide.md"), "# Guide\nUpdated!\n");

      const r2 = runCli(["sync", "--adapters", "--repo-root", root, "--json"]);
      assert.equal(r2.status, 0, r2.stderr);
      const j2 = JSON.parse(r2.stdout);
      assert.deepEqual(j2.adapters.updated, ["references/nested/guide.md"]);
      assert.deepEqual(j2.adapters.deleted, ["stale-dir/deep/old.md"]);
      assert.equal(j2.adapters.reviewerAction, "unchanged");
      assert.equal(fs.existsSync(path.join(adapterSkillDir, "stale-dir")), false, "empty stale dirs pruned");

      // Check --adapters is clean
      const chk = runCli(["check", "--adapters", "--repo-root", root]);
      assert.equal(chk.status, 0, chk.stdout + chk.stderr);
    });

    it("generates byte-for-byte identical plugins/web-coding/agents/reviewer.md in the live repository", () => {
      const chk = runCli(["check", "--adapters", "--json"]);
      assert.equal(chk.status, 0, chk.stdout + chk.stderr);
      const parsed = JSON.parse(chk.stdout);
      assert.equal(parsed.clean, true);
      assert.equal(parsed.adapters.reviewerInSync, true);
      assert.equal(parsed.adapters.reviewerStatus, "ok");
    });
  });

  describe("sync --target & .skill-manifest.json", () => {
    it("bootstraps target, writes deterministic sorted .skill-manifest.json, and sets executable bits", () => {
      const { root, commitSha } = createFixtureRepo({ version: "0.4.1" });
      const projectDir = makeTempDir("sync-skill-project-");

      const res = runCli(["sync", "--target", projectDir, "--repo-root", root, "--json"]);
      assert.equal(res.status, 0, res.stderr);
      const out = JSON.parse(res.stdout);
      assert.equal(out.ok, true);
      assert.equal(out.target.manifestWritten, true);

      const targetSkillDir = path.join(projectDir, ".agents", "skills", "web-coding");
      const manifestPath = path.join(targetSkillDir, ".skill-manifest.json");
      assert.equal(fs.existsSync(manifestPath), true);

      const manifestRaw = fs.readFileSync(manifestPath, "utf8");
      assert.ok(manifestRaw.endsWith("\n"));
      const manifest = JSON.parse(manifestRaw);
      assert.equal(manifest.schemaVersion, 1);
      assert.equal(manifest.skillVersion, "0.4.1");
      assert.equal(manifest.sourceCommit, commitSha);
      assert.ok(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(manifest.syncedAt));

      const keys = Object.keys(manifest.files);
      assert.deepEqual(keys, [
        "SKILL.md",
        "references/nested/guide.md",
        "references/reviewer.md",
        "scripts/tool.mjs",
      ]);
      assert.equal(keys.includes(".skill-manifest.json"), false);
      assert.equal(
        manifest.files["SKILL.md"],
        sha256(fs.readFileSync(path.join(targetSkillDir, "SKILL.md"))),
      );

      // Executable bit preserved
      const targetTool = path.join(targetSkillDir, "scripts", "tool.mjs");
      assert.notEqual(fs.statSync(targetTool).mode & 0o111, 0);
    });
  });

  describe("--dry-run", () => {
    it("performs zero writes/deletions for --adapters, --target, and --all", () => {
      const { root } = createFixtureRepo({ version: "0.5.0" });
      const siteDir = path.join(root, "sites", "demo");
      writeFile(path.join(siteDir, ".agents", "skills", "web-coding", "stale.md"), "old");
      writeFile(
        path.join(siteDir, ".web-coding", "state.md"),
        '---\nweb-coding-state: "1"\nplugin-version: "0.2.0"\n---\n# State\n',
      );
      const externalProject = makeTempDir("sync-skill-dryrun-");

      const beforeRepo = snapshotTree(root);
      const beforeExternal = snapshotTree(externalProject);

      const rAdapters = runCli(["sync", "--adapters", "--dry-run", "--repo-root", root, "--json"]);
      assert.equal(rAdapters.status, 0, rAdapters.stderr);
      assert.equal(JSON.parse(rAdapters.stdout).dryRun, true);

      const rTarget = runCli([
        "sync",
        "--target",
        externalProject,
        "--dry-run",
        "--repo-root",
        root,
        "--json",
      ]);
      assert.equal(rTarget.status, 0, rTarget.stderr);
      assert.equal(JSON.parse(rTarget.stdout).target.manifestWritten, false);

      const rAll = runCli(["sync", "--all", "--dry-run", "--repo-root", root, "--json"]);
      assert.equal(rAll.status, 0, rAll.stderr);
      const jAll = JSON.parse(rAll.stdout);
      assert.equal(jAll.dryRun, true);
      assert.equal(jAll.targets[0].stateMd.needsUpdate, true);
      assert.equal(jAll.targets[0].stateMd.updated, false);

      assert.deepEqual(snapshotTree(root), beforeRepo, "repo tree must be untouched after --dry-run");
      assert.deepEqual(
        snapshotTree(externalProject),
        beforeExternal,
        "external project must be untouched after --dry-run",
      );
    });
  });

  describe("local modification protection & --force", () => {
    it("refuses sync on locally modified, added, or deleted files (and in --dry-run), then succeeds with --force", () => {
      const { root } = createFixtureRepo();
      const projectDir = makeTempDir("sync-skill-localmod-");
      const targetSkillDir = path.join(projectDir, ".agents", "skills", "web-coding");

      assert.equal(runCli(["sync", "--target", projectDir, "--repo-root", root]).status, 0);

      // 1) Locally modified file
      writeFile(path.join(targetSkillDir, "SKILL.md"), "local edit\n");
      const snapModified = snapshotTree(projectDir);
      const rMod = runCli(["sync", "--target", projectDir, "--repo-root", root, "--json"]);
      assert.equal(rMod.status, 1);
      const jMod = JSON.parse(rMod.stdout);
      assert.equal(jMod.ok, false);
      assert.equal(jMod.target.blocked, true);
      assert.deepEqual(jMod.target.localModified, ["SKILL.md"]);
      assert.deepEqual(snapshotTree(projectDir), snapModified, "working tree unchanged on refusal");

      // Dry-run also blocks on local modifications
      const rModDry = runCli(["sync", "--target", projectDir, "--dry-run", "--repo-root", root]);
      assert.equal(rModDry.status, 1);
      assert.deepEqual(snapshotTree(projectDir), snapModified);

      // 2) Locally added file + locally deleted file
      writeFile(path.join(targetSkillDir, "extra-dir", "custom.md"), "custom note\n");
      fs.unlinkSync(path.join(targetSkillDir, "references", "nested", "guide.md"));
      const snapAllLocal = snapshotTree(projectDir);

      const rMulti = runCli(["sync", "--target", projectDir, "--repo-root", root, "--json"]);
      assert.equal(rMulti.status, 1);
      const jMulti = JSON.parse(rMulti.stdout);
      assert.deepEqual(jMulti.target.localModified, ["SKILL.md"]);
      assert.deepEqual(jMulti.target.localAdded, ["extra-dir/custom.md"]);
      assert.deepEqual(jMulti.target.localDeleted, ["references/nested/guide.md"]);
      assert.deepEqual(snapshotTree(projectDir), snapAllLocal);

      // 3) --force succeeds, restores modified/deleted, removes stale local file & empty dir
      const rForce = runCli(["sync", "--target", projectDir, "--force", "--repo-root", root, "--json"]);
      assert.equal(rForce.status, 0, rForce.stderr);
      const jForce = JSON.parse(rForce.stdout);
      assert.equal(jForce.ok, true);
      assert.equal(fs.existsSync(path.join(targetSkillDir, "extra-dir")), false);
      assert.equal(fs.existsSync(path.join(targetSkillDir, "references", "nested", "guide.md")), true);

      // Status is now completely clean
      assert.equal(runCli(["status", "--target", projectDir, "--repo-root", root]).status, 0);
    });

    it("refuses malformed .skill-manifest.json unless --force is supplied", () => {
      const { root } = createFixtureRepo();
      const projectDir = makeTempDir("sync-skill-badmanifest-");
      const targetSkillDir = path.join(projectDir, ".agents", "skills", "web-coding");

      assert.equal(runCli(["sync", "--target", projectDir, "--repo-root", root]).status, 0);
      writeFile(path.join(targetSkillDir, ".skill-manifest.json"), "{not-valid-json");

      const rRefuse = runCli(["sync", "--target", projectDir, "--repo-root", root]);
      assert.equal(rRefuse.status, 1);

      const rForce = runCli(["sync", "--target", projectDir, "--force", "--repo-root", root]);
      assert.equal(rForce.status, 0, rForce.stderr);
      assert.equal(runCli(["status", "--target", projectDir, "--repo-root", root]).status, 0);
    });
  });

  describe("state.md plugin-version sync", () => {
    it("updates plugin-version when different (preserving quote style), leaves untouched when equal, and skips when absent", () => {
      const { root } = createFixtureRepo({ version: "0.4.0" });

      // Double-quoted older version -> updated
      const pDouble = makeTempDir("sync-state-double-");
      const stateDouble = path.join(pDouble, ".web-coding", "state.md");
      writeFile(
        stateDouble,
        '---\nweb-coding-state: "1"\nplugin-version: "0.2.0"\nphase: P4\n---\n\n# Body stays intact\n',
      );
      const r1 = runCli(["sync", "--target", pDouble, "--repo-root", root, "--json"]);
      assert.equal(r1.status, 0);
      assert.equal(JSON.parse(r1.stdout).target.stateMd.updated, true);
      assert.equal(
        fs.readFileSync(stateDouble, "utf8"),
        '---\nweb-coding-state: "1"\nplugin-version: "0.4.0"\nphase: P4\n---\n\n# Body stays intact\n',
      );

      // Single-quoted older version -> preserves single quotes
      const pSingle = makeTempDir("sync-state-single-");
      const stateSingle = path.join(pSingle, ".web-coding", "state.md");
      writeFile(stateSingle, "---\nplugin-version: '0.1.0'\n---\nbody\n");
      assert.equal(runCli(["sync", "--target", pSingle, "--repo-root", root]).status, 0);
      assert.equal(fs.readFileSync(stateSingle, "utf8"), "---\nplugin-version: '0.4.0'\n---\nbody\n");

      // Already matching version -> file completely untouched (identical mtime & bytes)
      const pSame = makeTempDir("sync-state-same-");
      const stateSame = path.join(pSame, ".web-coding", "state.md");
      const originalText = '---\nplugin-version: "0.4.0"\nphase: P4\n---\nExact bytes.\n';
      writeFile(stateSame, originalText);
      const past = new Date("2025-01-01T00:00:00Z");
      fs.utimesSync(stateSame, past, past);
      const mtimeBefore = fs.statSync(stateSame).mtimeMs;

      const rSame = runCli(["sync", "--target", pSame, "--repo-root", root, "--json"]);
      assert.equal(rSame.status, 0);
      const jSame = JSON.parse(rSame.stdout);
      assert.equal(jSame.target.stateMd.needsUpdate, false);
      assert.equal(jSame.target.stateMd.updated, false);
      assert.equal(fs.statSync(stateSame).mtimeMs, mtimeBefore, "state.md must not be rewritten when version matches");
      assert.equal(fs.readFileSync(stateSame, "utf8"), originalText);

      // No state.md -> graceful
      const pNone = makeTempDir("sync-state-none-");
      const rNone = runCli(["sync", "--target", pNone, "--repo-root", root, "--json"]);
      assert.equal(rNone.status, 0);
      assert.equal(JSON.parse(rNone.stdout).target.stateMd.present, false);
    });
  });

  describe("sync --all", () => {
    it("syncs adapters + sites/*/ with .agents/skills/web-coding/, skips sites/*/ without it, and blocks cleanly on local edits", () => {
      const { root } = createFixtureRepo();
      const siteA = path.join(root, "sites", "alpha");
      const siteB = path.join(root, "sites", "beta-no-skill");
      const siteC = path.join(root, "sites", "gamma");

      fs.mkdirSync(path.join(siteA, ".agents", "skills", "web-coding"), { recursive: true });
      writeFile(path.join(siteB, "README.md"), "no skill copy here\n");
      fs.mkdirSync(path.join(siteC, ".agents", "skills", "web-coding"), { recursive: true });

      const r1 = runCli(["sync", "--all", "--repo-root", root, "--json"]);
      assert.equal(r1.status, 0, r1.stderr);
      const j1 = JSON.parse(r1.stdout);
      assert.equal(j1.ok, true);
      assert.equal(j1.targets.length, 2);
      assert.deepEqual(
        j1.targets.map((t) => path.basename(t.projectDir)),
        ["alpha", "gamma"],
      );
      assert.equal(fs.existsSync(path.join(siteB, ".agents")), false, "site without skill dir must be skipped");

      // Local edit in gamma blocks sync --all without mutating adapters
      writeFile(path.join(siteC, ".agents", "skills", "web-coding", "SKILL.md"), "local change\n");
      writeFile(path.join(root, "skills", "web-coding", "references", "nested", "guide.md"), "upstream change\n");
      const adapterGuideBefore = fs.readFileSync(
        path.join(root, "plugins", "web-coding", "skills", "web-coding", "references", "nested", "guide.md"),
        "utf8",
      );

      const rBlocked = runCli(["sync", "--all", "--repo-root", root, "--json"]);
      assert.equal(rBlocked.status, 1);
      assert.equal(JSON.parse(rBlocked.stdout).ok, false);
      assert.equal(
        fs.readFileSync(
          path.join(root, "plugins", "web-coding", "skills", "web-coding", "references", "nested", "guide.md"),
          "utf8",
        ),
        adapterGuideBefore,
        "adapters should not be mutated when sync --all is blocked",
      );

      // Force resolves all
      assert.equal(runCli(["sync", "--all", "--force", "--repo-root", root]).status, 0);
      assert.equal(runCli(["check", "--all", "--repo-root", root]).status, 0);
    });
  });

  describe("check subcommand", () => {
    it("detects content drift, missing file, extra stale file, reviewer drift, ignores .skill-manifest.json, and emits valid JSON", () => {
      const { root } = createFixtureRepo();
      const siteDir = path.join(root, "sites", "demo");
      fs.mkdirSync(path.join(siteDir, ".agents", "skills", "web-coding"), { recursive: true });

      assert.equal(runCli(["sync", "--all", "--repo-root", root]).status, 0);

      // Clean (--all, --adapters, --target) even though .skill-manifest.json exists in target
      assert.equal(
        fs.existsSync(path.join(siteDir, ".agents", "skills", "web-coding", ".skill-manifest.json")),
        true,
      );
      const rClean = runCli(["check", "--all", "--repo-root", root, "--json"]);
      assert.equal(rClean.status, 0, rClean.stderr);
      assert.equal(JSON.parse(rClean.stdout).clean, true);
      assert.equal(runCli(["check", "--target", siteDir, "--repo-root", root]).status, 0);

      // Drift in target: modified, missing, extra
      const targetSkillDir = path.join(siteDir, ".agents", "skills", "web-coding");
      writeFile(path.join(targetSkillDir, "SKILL.md"), "drifted\n");
      fs.unlinkSync(path.join(targetSkillDir, "references", "nested", "guide.md"));
      writeFile(path.join(targetSkillDir, "stray.md"), "extra\n");

      const rTargetDrift = runCli(["check", "--target", siteDir, "--repo-root", root, "--json"]);
      assert.equal(rTargetDrift.status, 1);
      const jTargetDrift = JSON.parse(rTargetDrift.stdout);
      assert.equal(jTargetDrift.clean, false);
      assert.deepEqual(jTargetDrift.target.modified, ["SKILL.md"]);
      assert.deepEqual(jTargetDrift.target.missing, ["references/nested/guide.md"]);
      assert.deepEqual(jTargetDrift.target.extra, ["stray.md"]);

      // Reviewer drift in adapters
      writeFile(path.join(root, "plugins", "web-coding", "agents", "reviewer.md"), "tampered\n");
      const rRevDrift = runCli(["check", "--adapters", "--repo-root", root, "--json"]);
      assert.equal(rRevDrift.status, 1);
      const jRevDrift = JSON.parse(rRevDrift.stdout);
      assert.equal(jRevDrift.clean, false);
      assert.equal(jRevDrift.adapters.reviewerInSync, false);
      assert.equal(jRevDrift.adapters.reviewerStatus, "modified");
    });
  });

  describe("status --target subcommand", () => {
    it("reports clean, local edits/additions/deletions, upstream drift, missing manifest, and missing target accurately", () => {
      const { root, skillDir } = createFixtureRepo({ version: "0.3.0" });
      const projectDir = makeTempDir("sync-skill-status-");
      const targetSkillDir = path.join(projectDir, ".agents", "skills", "web-coding");
      writeFile(path.join(projectDir, ".web-coding", "state.md"), '---\nplugin-version: "0.3.0"\n---\n');

      // Missing target -> exit 1
      const rMissingTarget = runCli(["status", "--target", projectDir, "--repo-root", root, "--json"]);
      assert.equal(rMissingTarget.status, 1);
      assert.equal(JSON.parse(rMissingTarget.stdout).targetExists, false);

      // Sync -> clean exit 0
      assert.equal(runCli(["sync", "--target", projectDir, "--repo-root", root]).status, 0);
      const rClean = runCli(["status", "--target", projectDir, "--repo-root", root, "--json"]);
      assert.equal(rClean.status, 0, rClean.stderr);
      const jClean = JSON.parse(rClean.stdout);
      assert.equal(jClean.clean, true);
      assert.equal(jClean.manifestPresent, true);
      assert.equal(jClean.localClean, true);
      assert.equal(jClean.upstreamClean, true);
      assert.equal(jClean.canonicalVersion, "0.3.0");
      assert.equal(jClean.manifestVersion, "0.3.0");
      assert.equal(jClean.stateVersion, "0.3.0");

      // Local edit -> exit 1, upstream remains clean
      writeFile(path.join(targetSkillDir, "SKILL.md"), "local tweak\n");
      const rLocMod = runCli(["status", "--target", projectDir, "--repo-root", root, "--json"]);
      assert.equal(rLocMod.status, 1);
      const jLocMod = JSON.parse(rLocMod.stdout);
      assert.equal(jLocMod.localClean, false);
      assert.deepEqual(jLocMod.localModified, ["SKILL.md"]);
      assert.equal(jLocMod.upstreamClean, true);
      assert.deepEqual(jLocMod.upstreamModified, []);
      assert.deepEqual(jLocMod.upstreamAdded, []);
      assert.deepEqual(jLocMod.upstreamDeleted, []);

      // Restore & test local extra file -> upstream remains clean
      assert.equal(runCli(["sync", "--target", projectDir, "--force", "--repo-root", root]).status, 0);
      writeFile(path.join(targetSkillDir, "local-note.md"), "note\n");
      const rLocAdd = runCli(["status", "--target", projectDir, "--repo-root", root, "--json"]);
      assert.equal(rLocAdd.status, 1);
      const jLocAdd = JSON.parse(rLocAdd.stdout);
      assert.equal(jLocAdd.localClean, false);
      assert.deepEqual(jLocAdd.localAdded, ["local-note.md"]);
      assert.equal(jLocAdd.upstreamClean, true);
      assert.deepEqual(jLocAdd.upstreamDeleted, []);

      // Restore & test local deleted file -> upstream remains clean
      assert.equal(runCli(["sync", "--target", projectDir, "--force", "--repo-root", root]).status, 0);
      fs.unlinkSync(path.join(targetSkillDir, "references", "nested", "guide.md"));
      const rLocDel = runCli(["status", "--target", projectDir, "--repo-root", root, "--json"]);
      assert.equal(rLocDel.status, 1);
      const jLocDel = JSON.parse(rLocDel.stdout);
      assert.equal(jLocDel.localClean, false);
      assert.deepEqual(jLocDel.localDeleted, ["references/nested/guide.md"]);
      assert.equal(jLocDel.upstreamClean, true);
      assert.deepEqual(jLocDel.upstreamAdded, []);

      // Restore & test upstream drift (canonical adds, modifies, and removes files)
      assert.equal(runCli(["sync", "--target", projectDir, "--force", "--repo-root", root]).status, 0);
      writeFile(path.join(skillDir, "references", "nested", "guide.md"), "upstream edited\n");
      writeFile(path.join(skillDir, "references", "new-doc.md"), "new upstream doc\n");
      fs.unlinkSync(path.join(skillDir, "scripts", "tool.mjs"));

      const rUp = runCli(["status", "--target", projectDir, "--repo-root", root, "--json"]);
      assert.equal(rUp.status, 1);
      const jUp = JSON.parse(rUp.stdout);
      assert.equal(jUp.localClean, true);
      assert.equal(jUp.upstreamClean, false);
      assert.deepEqual(jUp.upstreamModified, ["references/nested/guide.md"]);
      assert.deepEqual(jUp.upstreamAdded, ["references/new-doc.md"]);
      assert.deepEqual(jUp.upstreamDeleted, ["scripts/tool.mjs"]);

      // Missing manifest -> exit 1
      assert.equal(runCli(["sync", "--target", projectDir, "--repo-root", root]).status, 0);
      fs.unlinkSync(path.join(targetSkillDir, ".skill-manifest.json"));
      const rNoMan = runCli(["status", "--target", projectDir, "--repo-root", root, "--json"]);
      assert.equal(rNoMan.status, 1);
      const jNoMan = JSON.parse(rNoMan.stdout);
      assert.equal(jNoMan.manifestPresent, false);
      assert.equal(jNoMan.clean, false);
    });

    it("separates local edits from upstream drift with zero cross-contamination", () => {
      const { root, skillDir } = createFixtureRepo({ version: "0.3.0" });
      const projectDir = makeTempDir("sync-skill-status-both-");
      const targetSkillDir = path.join(projectDir, ".agents", "skills", "web-coding");

      assert.equal(runCli(["sync", "--target", projectDir, "--repo-root", root]).status, 0);

      // Local-only modify + add + delete (canonical untouched)
      writeFile(path.join(targetSkillDir, "SKILL.md"), "local only edit\n");
      writeFile(path.join(targetSkillDir, "local-added.md"), "local file\n");
      fs.unlinkSync(path.join(targetSkillDir, "references", "nested", "guide.md"));

      const rLocalOnly = runCli(["status", "--target", projectDir, "--repo-root", root, "--json"]);
      assert.equal(rLocalOnly.status, 1);
      const jLocalOnly = JSON.parse(rLocalOnly.stdout);
      assert.equal(jLocalOnly.clean, false);
      assert.equal(jLocalOnly.localClean, false);
      assert.deepEqual(jLocalOnly.localModified, ["SKILL.md"]);
      assert.deepEqual(jLocalOnly.localAdded, ["local-added.md"]);
      assert.deepEqual(jLocalOnly.localDeleted, ["references/nested/guide.md"]);
      assert.equal(jLocalOnly.upstreamClean, true);
      assert.deepEqual(jLocalOnly.upstreamModified, []);
      assert.deepEqual(jLocalOnly.upstreamAdded, []);
      assert.deepEqual(jLocalOnly.upstreamDeleted, []);

      // Restore clean baseline, then apply BOTH local edits AND upstream changes simultaneously
      assert.equal(runCli(["sync", "--target", projectDir, "--force", "--repo-root", root]).status, 0);

      // Upstream changes: modify guide.md, add new-upstream.md, delete tool.mjs
      writeFile(path.join(skillDir, "references", "nested", "guide.md"), "upstream v2\n");
      writeFile(path.join(skillDir, "references", "new-upstream.md"), "new upstream\n");
      fs.unlinkSync(path.join(skillDir, "scripts", "tool.mjs"));

      // Local changes: modify SKILL.md, add local-only.md
      writeFile(path.join(targetSkillDir, "SKILL.md"), "local tweak simultaneous\n");
      writeFile(path.join(targetSkillDir, "local-only.md"), "local only\n");

      const rBoth = runCli(["status", "--target", projectDir, "--repo-root", root, "--json"]);
      assert.equal(rBoth.status, 1);
      const jBoth = JSON.parse(rBoth.stdout);
      assert.equal(jBoth.clean, false);
      assert.equal(jBoth.localClean, false);
      assert.deepEqual(jBoth.localModified, ["SKILL.md"]);
      assert.deepEqual(jBoth.localAdded, ["local-only.md"]);
      assert.deepEqual(jBoth.localDeleted, []);
      assert.equal(jBoth.upstreamClean, false);
      assert.deepEqual(jBoth.upstreamModified, ["references/nested/guide.md"]);
      assert.deepEqual(jBoth.upstreamAdded, ["references/new-upstream.md"]);
      assert.deepEqual(jBoth.upstreamDeleted, ["scripts/tool.mjs"]);
    });
  });

  describe("file-vs-directory type collisions & special filenames", () => {
    it("recovers cleanly on sync --target --force when a canonical file is replaced by a populated or empty directory", () => {
      const { root, skillDir } = createFixtureRepo();
      const projectDir = makeTempDir("sync-skill-collision-dir-");
      const targetSkillDir = path.join(projectDir, ".agents", "skills", "web-coding");
      const canonicalSkillMd = fs.readFileSync(path.join(skillDir, "SKILL.md"), "utf8");

      assert.equal(runCli(["sync", "--target", projectDir, "--repo-root", root]).status, 0);

      // Case 1: Canonical file replaced by populated directory
      const targetSkillMd = path.join(targetSkillDir, "SKILL.md");
      fs.unlinkSync(targetSkillMd);
      writeFile(path.join(targetSkillMd, "nested.txt"), "oops\n");

      // Refused without --force
      assert.equal(runCli(["sync", "--target", projectDir, "--repo-root", root]).status, 1);
      assert.equal(fs.lstatSync(targetSkillMd).isDirectory(), true);

      // Recovers cleanly with --force
      const rPop = runCli(["sync", "--target", projectDir, "--force", "--repo-root", root, "--json"]);
      assert.equal(rPop.status, 0, rPop.stdout + rPop.stderr);
      assert.equal(fs.lstatSync(targetSkillMd).isFile(), true);
      assert.equal(fs.readFileSync(targetSkillMd, "utf8"), canonicalSkillMd);

      // Case 2: Canonical file replaced by EMPTY directory
      fs.unlinkSync(targetSkillMd);
      fs.mkdirSync(targetSkillMd);

      // Refused without --force (SKILL.md detected as locally deleted)
      assert.equal(runCli(["sync", "--target", projectDir, "--repo-root", root]).status, 1);
      assert.equal(fs.lstatSync(targetSkillMd).isDirectory(), true);

      // Recovers cleanly with --force
      const rEmpty = runCli(["sync", "--target", projectDir, "--force", "--repo-root", root, "--json"]);
      assert.equal(rEmpty.status, 0, rEmpty.stdout + rEmpty.stderr);
      assert.equal(fs.lstatSync(targetSkillMd).isFile(), true);
      assert.equal(fs.readFileSync(targetSkillMd, "utf8"), canonicalSkillMd);
      assert.equal(runCli(["check", "--target", projectDir, "--repo-root", root]).status, 0);
    });

    it("recovers cleanly on sync --target --force when a canonical directory is replaced by a regular file", () => {
      const { root } = createFixtureRepo();
      const projectDir = makeTempDir("sync-skill-collision-file-");
      const targetSkillDir = path.join(projectDir, ".agents", "skills", "web-coding");

      assert.equal(runCli(["sync", "--target", projectDir, "--repo-root", root]).status, 0);

      // Replace references/ directory with a regular file
      const refsPath = path.join(targetSkillDir, "references");
      fs.rmSync(refsPath, { recursive: true, force: true });
      writeFile(refsPath, "not a directory\n");

      // Refused without --force
      assert.equal(runCli(["sync", "--target", projectDir, "--repo-root", root]).status, 1);
      assert.equal(fs.lstatSync(refsPath).isFile(), true);

      // Recovers cleanly with --force
      const rForce = runCli(["sync", "--target", projectDir, "--force", "--repo-root", root, "--json"]);
      assert.equal(rForce.status, 0, rForce.stdout + rForce.stderr);
      assert.equal(fs.lstatSync(refsPath).isDirectory(), true);
      assert.equal(fs.existsSync(path.join(refsPath, "nested", "guide.md")), true);
      assert.equal(fs.existsSync(path.join(refsPath, "reviewer.md")), true);
      assert.equal(runCli(["check", "--target", projectDir, "--repo-root", root]).status, 0);
    });

    it("unlinks internal symlinks on regular destination files instead of writing through them", () => {
      const { root, skillDir } = createFixtureRepo();
      const projectDir = makeTempDir("sync-skill-internal-symlink-");
      const targetSkillDir = path.join(projectDir, ".agents", "skills", "web-coding");

      assert.equal(runCli(["sync", "--target", projectDir, "--repo-root", root]).status, 0);

      const targetSkillMd = path.join(targetSkillDir, "SKILL.md");
      const targetReviewer = path.join(targetSkillDir, "references", "reviewer.md");
      const canonicalReviewer = fs.readFileSync(path.join(skillDir, "references", "reviewer.md"), "utf8");
      const canonicalSkillMd = fs.readFileSync(path.join(skillDir, "SKILL.md"), "utf8");

      fs.unlinkSync(targetSkillMd);
      fs.symlinkSync(targetReviewer, targetSkillMd);

      const r = runCli(["sync", "--target", projectDir, "--force", "--repo-root", root]);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(fs.lstatSync(targetSkillMd).isSymbolicLink(), false, "symlink replaced by regular file");
      assert.equal(fs.readFileSync(targetSkillMd, "utf8"), canonicalSkillMd);
      assert.equal(
        fs.readFileSync(targetReviewer, "utf8"),
        canonicalReviewer,
        "symlink target file must not be overwritten",
      );
    });

    it("handles legitimate filenames starting with '..' without false path-escape rejection", () => {
      const { root, skillDir } = createFixtureRepo();
      const dotdotFile = path.join(skillDir, "..foo");
      writeFile(dotdotFile, "legit dotdot prefix filename\n");

      const projectDir = makeTempDir("sync-skill-dotdot-");
      const rAdapters = runCli(["sync", "--adapters", "--repo-root", root, "--json"]);
      assert.equal(rAdapters.status, 0, rAdapters.stdout + rAdapters.stderr);

      const rTarget = runCli(["sync", "--target", projectDir, "--repo-root", root, "--json"]);
      assert.equal(rTarget.status, 0, rTarget.stdout + rTarget.stderr);

      const copied = path.join(projectDir, ".agents", "skills", "web-coding", "..foo");
      assert.equal(fs.readFileSync(copied, "utf8"), "legit dotdot prefix filename\n");

      assert.equal(runCli(["check", "--adapters", "--repo-root", root]).status, 0);
      assert.equal(runCli(["check", "--target", projectDir, "--repo-root", root]).status, 0);
      assert.equal(runCli(["status", "--target", projectDir, "--repo-root", root]).status, 0);
    });
  });

  describe("security & CLI usage validation", () => {
    it("refuses symlinks escaping root directory with exit 1", () => {
      const { root, skillDir } = createFixtureRepo();
      const outsideFile = path.join(makeTempDir("sync-skill-outside-"), "secret.txt");
      writeFile(outsideFile, "top-secret\n");
      fs.symlinkSync(outsideFile, path.join(skillDir, "escape.txt"));

      const r = runCli(["sync", "--adapters", "--repo-root", root, "--json"]);
      assert.equal(r.status, 1);
      const j = JSON.parse(r.stdout);
      assert.equal(j.ok, false);
      assert.match(j.error, /escapes root/i);
    });

    it("refuses .skill-manifest.json symlink pointing outside projectDir even with --force and leaves external file untouched", () => {
      const { root } = createFixtureRepo();
      const projectDir = makeTempDir("sync-skill-manifest-sym-");
      const outsideDir = makeTempDir("sync-skill-outside-victim-");
      const victimFile = path.join(outsideDir, "victim.txt");
      writeFile(victimFile, "VICTIM ORIGINAL\n");

      assert.equal(runCli(["sync", "--target", projectDir, "--repo-root", root]).status, 0);

      const manifestPath = path.join(projectDir, ".agents", "skills", "web-coding", ".skill-manifest.json");
      fs.unlinkSync(manifestPath);
      fs.symlinkSync(victimFile, manifestPath);

      const rForce = runCli(["sync", "--target", projectDir, "--force", "--repo-root", root, "--json"]);
      assert.equal(rForce.status, 1);
      const jForce = JSON.parse(rForce.stdout);
      assert.equal(jForce.ok, false);
      assert.match(jForce.error, /symlink/i);
      assert.equal(fs.readFileSync(victimFile, "utf8"), "VICTIM ORIGINAL\n", "external victim untouched");

      // Also refuse broken symlink pointing to nonexistent external file (prevent dangling-symlink creation)
      const ghostFile = path.join(outsideDir, "ghost.json");
      fs.unlinkSync(manifestPath);
      fs.symlinkSync(ghostFile, manifestPath);
      const rBroken = runCli(["sync", "--target", projectDir, "--force", "--repo-root", root]);
      assert.equal(rBroken.status, 1);
      assert.equal(fs.existsSync(ghostFile), false, "dangling symlink must not create external file");
    });

    it("refuses ancestor .agents/skills symlink pointing outside projectDir and leaves external dir untouched", () => {
      const { root } = createFixtureRepo();
      const projectDir = makeTempDir("sync-skill-ancestor-sym-");
      const outsideDir = makeTempDir("sync-skill-outside-dir-");

      fs.mkdirSync(path.join(projectDir, ".agents"), { recursive: true });
      fs.symlinkSync(outsideDir, path.join(projectDir, ".agents", "skills"));

      const rSync = runCli(["sync", "--target", projectDir, "--repo-root", root, "--json"]);
      assert.equal(rSync.status, 1);
      assert.match(JSON.parse(rSync.stdout).error, /symlink/i);
      assert.deepEqual(fs.readdirSync(outsideDir), [], "external dir must remain untouched");

      const rForce = runCli(["sync", "--target", projectDir, "--force", "--repo-root", root]);
      assert.equal(rForce.status, 1);
      assert.deepEqual(fs.readdirSync(outsideDir), []);

      const rDry = runCli(["sync", "--target", projectDir, "--dry-run", "--repo-root", root]);
      assert.equal(rDry.status, 1);
      assert.equal(runCli(["check", "--target", projectDir, "--repo-root", root]).status, 1);
      assert.equal(runCli(["status", "--target", projectDir, "--repo-root", root]).status, 1);
    });

    it("refuses .web-coding/state.md symlink pointing outside projectDir and leaves external file untouched", () => {
      const { root } = createFixtureRepo({ version: "0.4.0" });
      const projectDir = makeTempDir("sync-skill-state-sym-");
      const outsideDir = makeTempDir("sync-skill-outside-state-");
      const outsideState = path.join(outsideDir, "state.md");
      const originalOutside = '---\nplugin-version: "0.2.0"\n---\nOutside state\n';
      writeFile(outsideState, originalOutside);

      fs.mkdirSync(path.join(projectDir, ".web-coding"), { recursive: true });
      fs.symlinkSync(outsideState, path.join(projectDir, ".web-coding", "state.md"));

      const rSync = runCli(["sync", "--target", projectDir, "--repo-root", root, "--json"]);
      assert.equal(rSync.status, 1);
      assert.match(JSON.parse(rSync.stdout).error, /symlink/i);
      assert.equal(fs.readFileSync(outsideState, "utf8"), originalOutside, "external state.md untouched");

      const rForce = runCli(["sync", "--target", projectDir, "--force", "--repo-root", root]);
      assert.equal(rForce.status, 1);
      assert.equal(fs.readFileSync(outsideState, "utf8"), originalOutside);

      const rStatus = runCli(["status", "--target", projectDir, "--repo-root", root]);
      assert.equal(rStatus.status, 1);
    });

    it("refuses plugins/web-coding/agents/reviewer.md symlink pointing outside repoRoot on sync --adapters", () => {
      const { root } = createFixtureRepo();
      const outsideDir = makeTempDir("sync-skill-outside-reviewer-");
      const victimFile = path.join(outsideDir, "victim-reviewer.md");
      writeFile(victimFile, "OUTSIDE REVIEWER ORIGINAL\n");

      const agentsDir = path.join(root, "plugins", "web-coding", "agents");
      fs.mkdirSync(agentsDir, { recursive: true });
      fs.symlinkSync(victimFile, path.join(agentsDir, "reviewer.md"));

      const rSync = runCli(["sync", "--adapters", "--repo-root", root, "--json"]);
      assert.equal(rSync.status, 1);
      assert.match(JSON.parse(rSync.stdout).error, /symlink/i);
      assert.equal(
        fs.readFileSync(victimFile, "utf8"),
        "OUTSIDE REVIEWER ORIGINAL\n",
        "external file untouched",
      );

      const rCheck = runCli(["check", "--adapters", "--repo-root", root]);
      assert.equal(rCheck.status, 1);
    });

    it("refuses internal directory symlink aliasing in both sort orders and nested dirs on target and adapters without deleting aliased files", () => {
      const cases = [
        {
          name: "references -> z_alias (symlink sorts before target)",
          setup: (skillRoot) => {
            const targetDir = path.join(skillRoot, "z_alias");
            fs.renameSync(path.join(skillRoot, "references"), targetDir);
            fs.symlinkSync("z_alias", path.join(skillRoot, "references"));
            return {
              preservedFile: path.join(targetDir, "reviewer.md"),
              preservedNested: path.join(targetDir, "nested", "guide.md"),
            };
          },
        },
        {
          name: "references -> a_alias (symlink sorts after target)",
          setup: (skillRoot) => {
            const targetDir = path.join(skillRoot, "a_alias");
            fs.renameSync(path.join(skillRoot, "references"), targetDir);
            fs.symlinkSync("a_alias", path.join(skillRoot, "references"));
            return {
              preservedFile: path.join(targetDir, "reviewer.md"),
              preservedNested: path.join(targetDir, "nested", "guide.md"),
            };
          },
        },
        {
          name: "references/nested -> z_nested (nested sibling alias)",
          setup: (skillRoot) => {
            const targetDir = path.join(skillRoot, "references", "z_nested");
            fs.renameSync(path.join(skillRoot, "references", "nested"), targetDir);
            fs.symlinkSync("z_nested", path.join(skillRoot, "references", "nested"));
            return {
              preservedFile: path.join(skillRoot, "references", "reviewer.md"),
              preservedNested: path.join(targetDir, "guide.md"),
            };
          },
        },
      ];

      for (const tc of cases) {
        // 1) Target copy (sync --target --force)
        {
          const { root, skillDir } = createFixtureRepo();
          const projectDir = makeTempDir("sync-skill-dir-alias-target-");
          const targetSkillDir = path.join(projectDir, ".agents", "skills", "web-coding");
          const expectedReviewer = fs.readFileSync(path.join(skillDir, "references", "reviewer.md"), "utf8");
          const expectedGuide = fs.readFileSync(path.join(skillDir, "references", "nested", "guide.md"), "utf8");

          assert.equal(runCli(["sync", "--target", projectDir, "--repo-root", root]).status, 0);
          const { preservedFile, preservedNested } = tc.setup(targetSkillDir);

          const rSync = runCli(["sync", "--target", projectDir, "--force", "--repo-root", root, "--json"]);
          assert.equal(rSync.status, 1, `target sync must fail for ${tc.name}`);
          const jSync = JSON.parse(rSync.stdout);
          assert.equal(jSync.ok, false);
          assert.match(jSync.error, /alias|cycle/i, `error should explain alias/cycle for ${tc.name}`);
          assert.equal(
            fs.readFileSync(preservedFile, "utf8"),
            expectedReviewer,
            `aliased file must not be deleted for ${tc.name}`,
          );
          assert.equal(
            fs.readFileSync(preservedNested, "utf8"),
            expectedGuide,
            `aliased nested file must not be deleted for ${tc.name}`,
          );
          assert.equal(runCli(["check", "--target", projectDir, "--repo-root", root]).status, 1);
          assert.equal(runCli(["status", "--target", projectDir, "--repo-root", root]).status, 1);
        }

        // 2) Adapter copy (sync --adapters)
        {
          const { root, skillDir } = createFixtureRepo();
          const adapterSkillDir = path.join(root, "plugins", "web-coding", "skills", "web-coding");
          const expectedReviewer = fs.readFileSync(path.join(skillDir, "references", "reviewer.md"), "utf8");
          const expectedGuide = fs.readFileSync(path.join(skillDir, "references", "nested", "guide.md"), "utf8");

          assert.equal(runCli(["sync", "--adapters", "--repo-root", root]).status, 0);
          const { preservedFile, preservedNested } = tc.setup(adapterSkillDir);

          const rSync = runCli(["sync", "--adapters", "--repo-root", root, "--json"]);
          assert.equal(rSync.status, 1, `adapters sync must fail for ${tc.name}`);
          const jSync = JSON.parse(rSync.stdout);
          assert.equal(jSync.ok, false);
          assert.match(jSync.error, /alias|cycle/i, `error should explain alias/cycle for ${tc.name}`);
          assert.equal(
            fs.readFileSync(preservedFile, "utf8"),
            expectedReviewer,
            `adapter aliased file must not be deleted for ${tc.name}`,
          );
          assert.equal(
            fs.readFileSync(preservedNested, "utf8"),
            expectedGuide,
            `adapter aliased nested file must not be deleted for ${tc.name}`,
          );
          assert.equal(runCli(["check", "--adapters", "--repo-root", root]).status, 1);
        }
      }
    });

    it("refuses canonical directory symlink aliasing (a_dir -> b_dir) on sync --adapters and sync --target", () => {
      const { root, skillDir } = createFixtureRepo();
      const projectDir = makeTempDir("sync-skill-canon-alias-");

      writeFile(path.join(skillDir, "b_dir", "note.md"), "canonical note\n");
      fs.symlinkSync("b_dir", path.join(skillDir, "a_dir"));

      const rAdapters = runCli(["sync", "--adapters", "--repo-root", root, "--json"]);
      assert.equal(rAdapters.status, 1);
      const jAdapters = JSON.parse(rAdapters.stdout);
      assert.equal(jAdapters.ok, false);
      assert.match(jAdapters.error, /alias|cycle/i);
      assert.equal(
        fs.existsSync(path.join(root, "plugins", "web-coding", "skills", "web-coding")),
        false,
        "adapters must not be created when canonical tree has aliased dir symlink",
      );

      const rTarget = runCli(["sync", "--target", projectDir, "--repo-root", root, "--json"]);
      assert.equal(rTarget.status, 1);
      const jTarget = JSON.parse(rTarget.stdout);
      assert.equal(jTarget.ok, false);
      assert.match(jTarget.error, /alias|cycle/i);
      assert.equal(
        fs.existsSync(path.join(projectDir, ".agents")),
        false,
        "target must not be created when canonical tree has aliased dir symlink",
      );
    });

    it("fails atomically before creating .agents/skills/web-coding/ when .web-coding/state.md is a directory", () => {
      const { root } = createFixtureRepo();
      const projectDir = makeTempDir("sync-skill-state-dir-");
      const stateDirPath = path.join(projectDir, ".web-coding", "state.md");
      fs.mkdirSync(stateDirPath, { recursive: true });

      const rSync = runCli(["sync", "--target", projectDir, "--repo-root", root, "--json"]);
      assert.equal(rSync.status, 1);
      const jSync = JSON.parse(rSync.stdout);
      assert.equal(jSync.ok, false);
      assert.match(jSync.error, /Expected regular file/i);
      assert.equal(
        fs.existsSync(path.join(projectDir, ".agents")),
        false,
        ".agents/skills/web-coding/ must not be created when state.md is a directory",
      );

      const rForce = runCli(["sync", "--target", projectDir, "--force", "--repo-root", root, "--json"]);
      assert.equal(rForce.status, 1);
      assert.equal(fs.existsSync(path.join(projectDir, ".agents")), false);

      // Also verify sync --all fails atomically before creating adapters when a site has directory state.md
      const badSite = path.join(root, "sites", "bad-state");
      fs.mkdirSync(path.join(badSite, ".agents", "skills", "web-coding"), { recursive: true });
      fs.mkdirSync(path.join(badSite, ".web-coding", "state.md"), { recursive: true });

      const rAll = runCli(["sync", "--all", "--force", "--repo-root", root, "--json"]);
      assert.equal(rAll.status, 1);
      assert.match(JSON.parse(rAll.stdout).error, /Expected regular file/i);
      assert.equal(
        fs.existsSync(path.join(root, "plugins", "web-coding")),
        false,
        "adapters must not be created when a site precheck fails on directory state.md",
      );
    });

    it("materializes unchanged files through symlinked parent dir (e.g., references -> .skill-manifest.json dir) on sync --target --force", () => {
      const { root, skillDir } = createFixtureRepo();
      const projectDir = makeTempDir("sync-skill-step4-defense-");
      const targetSkillDir = path.join(projectDir, ".agents", "skills", "web-coding");
      const expectedReviewer = fs.readFileSync(path.join(skillDir, "references", "reviewer.md"), "utf8");
      const expectedGuide = fs.readFileSync(path.join(skillDir, "references", "nested", "guide.md"), "utf8");

      assert.equal(runCli(["sync", "--target", projectDir, "--repo-root", root]).status, 0);

      // Replace .skill-manifest.json with the references/ directory and symlink references -> .skill-manifest.json
      const manifestPath = path.join(targetSkillDir, ".skill-manifest.json");
      const refsPath = path.join(targetSkillDir, "references");
      fs.unlinkSync(manifestPath);
      fs.renameSync(refsPath, manifestPath);
      fs.symlinkSync(".skill-manifest.json", refsPath);

      // Refused without --force (invalid manifest directory)
      assert.equal(runCli(["sync", "--target", projectDir, "--repo-root", root]).status, 1);

      // With --force, Step 4 materializes references/ as a real dir and replaces .skill-manifest.json with a real file
      const rForce = runCli(["sync", "--target", projectDir, "--force", "--repo-root", root, "--json"]);
      assert.equal(rForce.status, 0, rForce.stdout + rForce.stderr);
      assert.equal(fs.lstatSync(refsPath).isSymbolicLink(), false, "references must be materialized as real dir");
      assert.equal(fs.lstatSync(refsPath).isDirectory(), true);
      assert.equal(fs.lstatSync(manifestPath).isFile(), true);
      assert.equal(fs.readFileSync(path.join(refsPath, "reviewer.md"), "utf8"), expectedReviewer);
      assert.equal(fs.readFileSync(path.join(refsPath, "nested", "guide.md"), "utf8"), expectedGuide);
      assert.equal(runCli(["check", "--target", projectDir, "--repo-root", root]).status, 0);
      assert.equal(runCli(["status", "--target", projectDir, "--repo-root", root]).status, 0);
    });

    it("rejects empty and whitespace-only separate/inline CLI values with exit 2 and zero CWD side effects", () => {
      const { root } = createFixtureRepo();
      const scratchCwd = makeTempDir("sync-skill-empty-cwd-");

      const emptyArgInvocations = [
        ["sync", "--target", "", "--repo-root", root],
        ["sync", "--target", "   ", "--repo-root", root],
        ["sync", "--target=", "--repo-root", root],
        ["sync", "--target=   ", "--repo-root", root],
        ["check", "--all", "--repo-root", ""],
        ["check", "--all", "--repo-root", "   "],
        ["check", "--all", "--repo-root="],
        ["status", "--target", "", "--repo-root", root],
      ];

      for (const argv of emptyArgInvocations) {
        const res = runCli(argv, { cwd: scratchCwd });
        assert.equal(
          res.status,
          2,
          `expected exit 2 for [${argv.map((a) => JSON.stringify(a)).join(" ")}], got ${res.status} (stderr: ${res.stderr})`,
        );
      }

      assert.deepEqual(
        fs.readdirSync(scratchCwd),
        [],
        "empty CLI argument must never create files in process.cwd()",
      );
    });

    it("prints help with exit 0 and rejects invalid CLI invocations with exit 2", () => {
      assert.equal(runCli(["--help"]).status, 0);
      assert.equal(runCli(["-h"]).status, 0);

      const badInvocations = [
        [],
        ["unknown-cmd"],
        ["sync"],
        ["sync", "--unknown"],
        ["sync", "--target"],
        ["sync", "--adapters", "--all"],
        ["sync", "--adapters", "--target", "/tmp/x"],
        ["sync", "--all", "--repo-root"],
        ["check"],
        ["check", "--all", "--force"],
        ["check", "--all", "--dry-run"],
        ["check", "--adapters", "--target", "/tmp/x"],
        ["status"],
        ["status", "--all"],
        ["status", "--adapters"],
        ["status", "--target"],
        ["status", "--target", "/tmp/x", "--force"],
        ["status", "--target", "/tmp/x", "--dry-run"],
      ];

      for (const argv of badInvocations) {
        const res = runCli(argv);
        assert.equal(
          res.status,
          2,
          `expected exit 2 for [${argv.join(" ")}], got ${res.status} (stderr: ${res.stderr})`,
        );
      }
    });
  });
});
