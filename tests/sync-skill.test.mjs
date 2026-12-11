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

      // Local edit -> exit 1
      writeFile(path.join(targetSkillDir, "SKILL.md"), "local tweak\n");
      const rLocMod = runCli(["status", "--target", projectDir, "--repo-root", root, "--json"]);
      assert.equal(rLocMod.status, 1);
      assert.deepEqual(JSON.parse(rLocMod.stdout).localModified, ["SKILL.md"]);

      // Restore & test local extra file
      assert.equal(runCli(["sync", "--target", projectDir, "--force", "--repo-root", root]).status, 0);
      writeFile(path.join(targetSkillDir, "local-note.md"), "note\n");
      const rLocAdd = runCli(["status", "--target", projectDir, "--repo-root", root, "--json"]);
      assert.equal(rLocAdd.status, 1);
      assert.deepEqual(JSON.parse(rLocAdd.stdout).localAdded, ["local-note.md"]);

      // Restore & test local deleted file
      assert.equal(runCli(["sync", "--target", projectDir, "--force", "--repo-root", root]).status, 0);
      fs.unlinkSync(path.join(targetSkillDir, "references", "nested", "guide.md"));
      const rLocDel = runCli(["status", "--target", projectDir, "--repo-root", root, "--json"]);
      assert.equal(rLocDel.status, 1);
      assert.deepEqual(JSON.parse(rLocDel.stdout).localDeleted, ["references/nested/guide.md"]);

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
