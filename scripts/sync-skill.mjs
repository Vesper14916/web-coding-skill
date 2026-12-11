#!/usr/bin/env node
/**
 * sync-skill.mjs — Zero-dependency deterministic sync/check/status CLI
 * for the canonical `skills/web-coding/` Agent Skill.
 *
 * Node >= 20 ESM built-ins only.
 *
 * Usage:
 *   node scripts/sync-skill.mjs sync --adapters [--dry-run] [--json] [--repo-root <dir>]
 *   node scripts/sync-skill.mjs sync --target <project-dir> [--dry-run] [--force] [--json] [--repo-root <dir>]
 *   node scripts/sync-skill.mjs sync --all [--dry-run] [--force] [--json] [--repo-root <dir>]
 *   node scripts/sync-skill.mjs check [--adapters | --target <project-dir> | --all] [--json] [--repo-root <dir>]
 *   node scripts/sync-skill.mjs status --target <project-dir> [--json] [--repo-root <dir>]
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_REPO_ROOT = path.resolve(__dirname, "..");

const MANIFEST_FILENAME = ".skill-manifest.json";
const MANIFEST_SCHEMA_VERSION = 1;
const SKILL_REL_CANONICAL = path.join("skills", "web-coding");
const ADAPTER_SKILL_REL = path.join("plugins", "web-coding", "skills", "web-coding");
const ADAPTER_REVIEWER_REL = path.join("plugins", "web-coding", "agents", "reviewer.md");
const TARGET_SKILL_SUBPATH = path.join(".agents", "skills", "web-coding");
const STATE_MD_SUBPATH = path.join(".web-coding", "state.md");
const SHA256_HEX_RE = /^[0-9a-f]{64}$/;

const CLAUDE_REVIEWER_FRONTMATTER = [
  "---",
  "name: reviewer",
  "description: Read-only gate reviewer for web-coding projects. Use at every gate sign-off, and on any PR that touches the strict zone (auth, proxy.ts or middleware.ts, database migrations, the data contract, .github/workflows/). Give it a checklist and the path of a diff file; it returns pass, fail or cannot tell for each item with file:line evidence. It never edits code.",
  "tools: Read, Grep, Glob",
  "---",
].join("\n");

const USAGE_TEXT = `Usage:
  node scripts/sync-skill.mjs sync --adapters [--dry-run] [--json] [--repo-root <dir>]
  node scripts/sync-skill.mjs sync --target <project-dir> [--dry-run] [--force] [--json] [--repo-root <dir>]
  node scripts/sync-skill.mjs sync --all [--dry-run] [--force] [--json] [--repo-root <dir>]
  node scripts/sync-skill.mjs check [--adapters | --target <project-dir> | --all] [--json] [--repo-root <dir>]
  node scripts/sync-skill.mjs status --target <project-dir> [--json] [--repo-root <dir>]

Options:
  --adapters          Target the Claude Code plugin adapter (plugins/web-coding/)
  --target <dir>      Target a project directory (<dir>/.agents/skills/web-coding/)
  --all               Target adapters plus all in-repo sites/*/.agents/skills/web-coding/
  --dry-run           Preview planned changes without writing or deleting files (sync only)
  --force             Overwrite local modifications in target copy (sync only)
  --json              Emit machine-readable JSON output
  --repo-root <dir>   Override canonical repository root directory
  -h, --help          Show this help message

Exit codes:
  0  Clean / sync succeeded
  1  Drift detected, local modifications blocked, or runtime error
  2  CLI usage error
`;

class UsageError extends Error {
  constructor(message) {
    super(message);
    this.name = "UsageError";
  }
}

function toPosix(relPath) {
  return relPath.split(path.sep).join("/");
}

function isPathInside(parentReal, childReal) {
  const rel = path.relative(parentReal, childReal);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

function lstatSafe(filePath) {
  try {
    return fs.lstatSync(filePath);
  } catch (err) {
    if (err && (err.code === "ENOENT" || err.code === "ENOTDIR")) {
      return null;
    }
    throw err;
  }
}

/**
 * Verify that `targetPath` is syntactically and physically contained within `baseDir`,
 * walking every existing path segment from `baseDir` down to `targetPath`.
 * Refuses escaping or broken symlinks, any symlink on an ancestor directory,
 * and (unless `allowFinalSymlink` is true) any symlink on the final component.
 */
function assertContainedPath(baseDir, targetPath, { allowFinalSymlink = false } = {}) {
  const baseAbs = path.resolve(baseDir);
  const targetAbs = path.resolve(targetPath);

  if (!isPathInside(baseAbs, targetAbs)) {
    throw new Error(`Path escapes base directory (${baseAbs}): ${targetAbs}`);
  }

  const baseStat = lstatSafe(baseAbs);
  if (!baseStat) {
    // Base directory does not exist yet; no child segments can exist on disk.
    return { exists: false };
  }

  let baseReal;
  try {
    baseReal = fs.realpathSync(baseAbs);
  } catch {
    throw new Error(`Broken symlink encountered at base directory: ${baseAbs}`);
  }
  const baseTargetStat = fs.statSync(baseReal);
  if (!baseTargetStat.isDirectory()) {
    throw new Error(`Expected directory at ${baseAbs}`);
  }

  const rel = path.relative(baseAbs, targetAbs);
  if (rel === "") {
    return { exists: true, realPath: baseReal };
  }

  const parts = rel.split(path.sep);
  let cur = baseAbs;
  for (let i = 0; i < parts.length; i += 1) {
    cur = path.join(cur, parts[i]);
    const isFinal = i === parts.length - 1;
    const st = lstatSafe(cur);
    if (!st) {
      return { exists: false };
    }
    if (st.isSymbolicLink()) {
      let resolved;
      try {
        resolved = fs.realpathSync(cur);
      } catch {
        throw new Error(`Broken symlink encountered at ${cur} (within ${baseAbs})`);
      }
      if (!isPathInside(baseReal, resolved)) {
        throw new Error(`Symlink escapes base directory (${baseReal}): ${cur} -> ${resolved}`);
      }
      if (!isFinal) {
        throw new Error(`Refusing symlink at ancestor path: ${cur}`);
      }
      if (!allowFinalSymlink) {
        throw new Error(`Refusing symlink at managed path: ${cur}`);
      }
      return { exists: true, realPath: resolved };
    }
    if (!isFinal && !st.isDirectory()) {
      // Intermediate segment is not a directory or symlink; no child can exist beneath it.
      return { exists: false };
    }
  }

  const finalReal = fs.realpathSync(targetAbs);
  if (!isPathInside(baseReal, finalReal)) {
    throw new Error(`Path escapes base directory (${baseReal}): ${targetAbs} -> ${finalReal}`);
  }
  return { exists: true, realPath: finalReal };
}

function isSafeRelPosixPath(relPosix) {
  if (typeof relPosix !== "string" || relPosix.length === 0) return false;
  if (relPosix.includes("\\") || relPosix.includes("\0")) return false;
  if (relPosix.startsWith("/") || relPosix.endsWith("/")) return false;
  const parts = relPosix.split("/");
  for (const part of parts) {
    if (part === "" || part === "." || part === "..") return false;
  }
  return true;
}

function sha256Buffer(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function sha256File(absPath) {
  return sha256Buffer(fs.readFileSync(absPath));
}

/**
 * Recursively walk a skill directory, returning deterministic sorted entries.
 * Excludes root `.skill-manifest.json`. Refuses symlinks escaping rootDir.
 */
export function walkSkillDir(rootDir) {
  const result = new Map();
  if (!fs.existsSync(rootDir)) {
    return result;
  }
  const rootStat = fs.lstatSync(rootDir);
  if (!rootStat.isDirectory()) {
    throw new Error(`Expected directory at ${rootDir}`);
  }
  const rootReal = fs.realpathSync(rootDir);
  const visitedDirs = new Set([rootReal]);

  function visit(currentAbs, relPrefix) {
    const entries = fs.readdirSync(currentAbs, { withFileTypes: true });
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

    for (const entry of entries) {
      const entryAbs = path.join(currentAbs, entry.name);
      const relPosix = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;

      if (relPosix === MANIFEST_FILENAME) {
        continue;
      }

      const lst = fs.lstatSync(entryAbs);
      if (lst.isSymbolicLink()) {
        let targetReal;
        try {
          targetReal = fs.realpathSync(entryAbs);
        } catch {
          throw new Error(`Broken symlink encountered at ${relPosix} (${entryAbs})`);
        }
        if (!isPathInside(rootReal, targetReal)) {
          throw new Error(`Symlink escapes root directory: ${relPosix} -> ${targetReal}`);
        }
        const targetStat = fs.statSync(targetReal);
        if (targetStat.isDirectory()) {
          if (visitedDirs.has(targetReal)) {
            throw new Error(`Symlink directory alias/cycle detected at ${relPosix}`);
          }
          visitedDirs.add(targetReal);
          visit(entryAbs, relPosix);
        } else if (targetStat.isFile()) {
          result.set(relPosix, {
            absPath: entryAbs,
            sha256: sha256File(entryAbs),
            mode: targetStat.mode & 0o777,
          });
        }
        continue;
      }

      if (lst.isDirectory()) {
        const dirReal = fs.realpathSync(entryAbs);
        if (!isPathInside(rootReal, dirReal)) {
          throw new Error(`Directory escapes root: ${relPosix}`);
        }
        if (visitedDirs.has(dirReal)) {
          throw new Error(`Symlink directory alias/cycle detected at ${relPosix}`);
        }
        visitedDirs.add(dirReal);
        visit(entryAbs, relPosix);
      } else if (lst.isFile()) {
        result.set(relPosix, {
          absPath: entryAbs,
          sha256: sha256File(entryAbs),
          mode: lst.mode & 0o777,
        });
      }
    }
  }

  visit(rootDir, "");

  // Return a Map whose insertion order is strictly lexicographically sorted.
  const sorted = new Map();
  const keys = [...result.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const k of keys) {
    sorted.set(k, result.get(k));
  }
  return sorted;
}

/**
 * Extract `web-coding-version` from canonical SKILL.md YAML frontmatter.
 */
export function extractSkillVersion(canonicalDir) {
  const skillMdPath = path.join(canonicalDir, "SKILL.md");
  if (!fs.existsSync(skillMdPath)) {
    throw new Error(`Canonical SKILL.md not found at ${skillMdPath}`);
  }
  const content = fs.readFileSync(skillMdPath, "utf8");
  const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!fmMatch) {
    throw new Error(`Invalid or missing YAML frontmatter in ${skillMdPath}`);
  }
  const verMatch = fmMatch[1].match(/^\s*web-coding-version:\s*(["']?)([^"'\r\n#]+?)\1\s*(?:#.*)?$/m);
  if (!verMatch || !verMatch[2].trim()) {
    throw new Error(`Missing metadata.web-coding-version in ${skillMdPath}`);
  }
  return verMatch[2].trim();
}

/**
 * Resolve current git HEAD commit SHA for repoRoot (fallback "unknown").
 */
export function getSourceCommit(repoRoot) {
  try {
    const out = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return out || "unknown";
  } catch {
    return "unknown";
  }
}

/**
 * Generate the exact Claude Code reviewer agent file content from
 * canonical `skills/web-coding/references/reviewer.md`.
 */
export function buildReviewerAdapterContent(canonicalReviewerRaw) {
  const withoutLeadingComment = canonicalReviewerRaw.replace(/^\s*<!--[\s\S]*?-->\r?\n*/, "");
  const body = withoutLeadingComment.replace(/^(?:\r?\n)+/, "");
  return `${CLAUDE_REVIEWER_FRONTMATTER}\n\n${body}`;
}

/**
 * Compare two walked file maps (sourceMap vs targetMap).
 * Returns { missing, modified, extra, unchangedCount }.
 * - missing: in sourceMap, absent from targetMap
 * - modified: in both, SHA-256 differs
 * - extra: in targetMap, absent from sourceMap
 */
export function diffFileMaps(sourceMap, targetMap) {
  const missing = [];
  const modified = [];
  const extra = [];
  let unchangedCount = 0;

  for (const [rel, srcInfo] of sourceMap.entries()) {
    const dstInfo = targetMap.get(rel);
    if (!dstInfo) {
      missing.push(rel);
    } else if (dstInfo.sha256 !== srcInfo.sha256) {
      modified.push(rel);
    } else {
      unchangedCount += 1;
    }
  }

  for (const rel of targetMap.keys()) {
    if (!sourceMap.has(rel)) {
      extra.push(rel);
    }
  }

  missing.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  modified.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  extra.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  return { missing, modified, extra, unchangedCount };
}

/**
 * Prune empty subdirectories under rootDir bottom-up (never removes rootDir itself).
 */
function pruneEmptyDirs(rootDir) {
  if (!fs.existsSync(rootDir)) return;
  function prune(dirAbs, isRoot) {
    const entries = fs.readdirSync(dirAbs, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        prune(path.join(dirAbs, entry.name), false);
      }
    }
    if (!isRoot) {
      const remaining = fs.readdirSync(dirAbs);
      if (remaining.length === 0) {
        fs.rmdirSync(dirAbs);
      }
    }
  }
  prune(rootDir, true);
}

function hasSymlinkParent(destReal, rel) {
  const parts = rel.split("/");
  parts.pop(); // remove filename
  let cur = destReal;
  for (const part of parts) {
    cur = path.join(cur, part);
    if (!isPathInside(destReal, cur)) {
      throw new Error(`Destination parent escapes target directory: ${rel}`);
    }
    const st = lstatSafe(cur);
    if (st && st.isSymbolicLink()) {
      return true;
    }
  }
  return false;
}

function ensureParentDirsSafe(destReal, rel) {
  const parts = rel.split("/");
  parts.pop(); // remove filename
  let cur = destReal;
  for (const part of parts) {
    cur = path.join(cur, part);
    if (!isPathInside(destReal, cur)) {
      throw new Error(`Destination parent escapes target directory: ${rel}`);
    }
    const st = lstatSafe(cur);
    if (st && (st.isSymbolicLink() || !st.isDirectory())) {
      fs.unlinkSync(cur);
    }
  }
  if (parts.length > 0) {
    fs.mkdirSync(cur, { recursive: true });
  }
}

/**
 * Mirror canonicalMap -> destDir (adds, updates, deletes stale files + empty dirs).
 * Preserves executable permission bits (`0o111` mask).
 * Handles file-vs-directory type collisions cleanly and never writes through symlinks.
 * When dryRun === true, performs ZERO filesystem mutations.
 */
function mirrorDirectory(canonicalMap, destDir, dryRun) {
  const destExists = fs.existsSync(destDir);
  const destMap = destExists ? walkSkillDir(destDir) : new Map();
  const { missing: added, modified: updated, extra: deleted, unchangedCount } = diffFileMaps(
    canonicalMap,
    destMap,
  );

  if (!dryRun) {
    fs.mkdirSync(destDir, { recursive: true });
    const destReal = fs.realpathSync(destDir);

    // 1. Delete stale files first so file-vs-directory collisions clear before writes.
    for (const rel of deleted) {
      if (!isSafeRelPosixPath(rel)) {
        throw new Error(`Unsafe relative path for deletion: ${rel}`);
      }
      const dstAbs = path.resolve(destReal, ...rel.split("/"));
      if (!isPathInside(destReal, dstAbs)) {
        throw new Error(`Deletion path escapes target directory: ${rel}`);
      }
      const parts = rel.split("/");
      let ancestorRemoved = false;
      let cur = destReal;
      for (let i = 0; i < parts.length - 1; i += 1) {
        cur = path.join(cur, parts[i]);
        const ancStat = lstatSafe(cur);
        if (!ancStat) {
          ancestorRemoved = true;
          break;
        }
        if (ancStat.isSymbolicLink()) {
          fs.unlinkSync(cur);
          ancestorRemoved = true;
          break;
        }
      }
      if (ancestorRemoved) continue;
      const dstStat = lstatSafe(dstAbs);
      if (dstStat && !dstStat.isDirectory()) {
        fs.unlinkSync(dstAbs);
      }
    }

    // 2. Prune empty directories so directories occupying canonical file paths are removed.
    pruneEmptyDirs(destReal);

    // 3. Copy added and updated files, clearing any remaining directory/symlink collisions.
    for (const rel of [...added, ...updated]) {
      if (!isSafeRelPosixPath(rel)) {
        throw new Error(`Unsafe relative path: ${rel}`);
      }
      const srcInfo = canonicalMap.get(rel);
      const dstAbs = path.resolve(destReal, ...rel.split("/"));
      if (!isPathInside(destReal, dstAbs)) {
        throw new Error(`Destination path escapes target directory: ${rel}`);
      }
      ensureParentDirsSafe(destReal, rel);
      const dstStat = lstatSafe(dstAbs);
      if (dstStat) {
        if (dstStat.isDirectory()) {
          fs.rmSync(dstAbs, { recursive: true, force: true });
        } else if (dstStat.isSymbolicLink()) {
          fs.unlinkSync(dstAbs);
        }
      }
      fs.copyFileSync(srcInfo.absPath, dstAbs);
      fs.chmodSync(dstAbs, srcInfo.mode & 0o777);
    }

    // 4. Preserve executable bit parity (and materialize internal symlinks) on unchanged files.
    for (const [rel, srcInfo] of canonicalMap.entries()) {
      const dstInfo = destMap.get(rel);
      if (dstInfo && dstInfo.sha256 === srcInfo.sha256) {
        const dstAbs = path.resolve(destReal, ...rel.split("/"));
        if (!isPathInside(destReal, dstAbs)) continue;
        const ancestorIsSymlink = hasSymlinkParent(destReal, rel);
        const dstStat = lstatSafe(dstAbs);
        if (ancestorIsSymlink || !dstStat || dstStat.isSymbolicLink() || !dstStat.isFile()) {
          ensureParentDirsSafe(destReal, rel);
          const refreshedStat = lstatSafe(dstAbs);
          if (refreshedStat) {
            if (refreshedStat.isDirectory()) {
              fs.rmSync(dstAbs, { recursive: true, force: true });
            } else if (refreshedStat.isSymbolicLink()) {
              fs.unlinkSync(dstAbs);
            }
          }
          fs.copyFileSync(srcInfo.absPath, dstAbs);
          fs.chmodSync(dstAbs, srcInfo.mode & 0o777);
        } else if ((dstInfo.mode & 0o111) !== (srcInfo.mode & 0o111)) {
          fs.chmodSync(dstAbs, srcInfo.mode & 0o777);
        }
      }
    }

    // 5. Final prune of any remaining empty directories.
    pruneEmptyDirs(destReal);
  }

  return {
    added,
    updated,
    deleted,
    unchangedCount,
  };
}

/**
 * Parse and validate `.skill-manifest.json`.
 */
export function readManifest(targetSkillDir) {
  const manifestPath = path.join(targetSkillDir, MANIFEST_FILENAME);
  assertContainedPath(targetSkillDir, manifestPath);
  const st = lstatSafe(manifestPath);
  if (!st) {
    return { present: false, valid: false, error: null, data: null, path: manifestPath };
  }
  if (!st.isFile()) {
    return {
      present: true,
      valid: false,
      error: `Expected regular file at ${manifestPath}`,
      data: null,
      path: manifestPath,
    };
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch (err) {
    return {
      present: true,
      valid: false,
      error: `Malformed JSON in ${manifestPath}: ${err.message}`,
      data: null,
      path: manifestPath,
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      present: true,
      valid: false,
      error: `Invalid manifest object in ${manifestPath}`,
      data: null,
      path: manifestPath,
    };
  }
  if (parsed.schemaVersion !== MANIFEST_SCHEMA_VERSION) {
    return {
      present: true,
      valid: false,
      error: `Unsupported manifest schemaVersion (${parsed.schemaVersion}) in ${manifestPath}`,
      data: null,
      path: manifestPath,
    };
  }
  if (typeof parsed.skillVersion !== "string" || !parsed.skillVersion.trim()) {
    return {
      present: true,
      valid: false,
      error: `Missing or invalid skillVersion in ${manifestPath}`,
      data: null,
      path: manifestPath,
    };
  }
  if (!parsed.files || typeof parsed.files !== "object" || Array.isArray(parsed.files)) {
    return {
      present: true,
      valid: false,
      error: `Missing or invalid files map in ${manifestPath}`,
      data: null,
      path: manifestPath,
    };
  }

  const fileMap = new Map();
  const keys = Object.keys(parsed.files).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const rel of keys) {
    if (!isSafeRelPosixPath(rel) || rel === MANIFEST_FILENAME) {
      return {
        present: true,
        valid: false,
        error: `Unsafe file key in manifest: ${rel}`,
        data: null,
        path: manifestPath,
      };
    }
    const digest = parsed.files[rel];
    if (typeof digest !== "string" || !SHA256_HEX_RE.test(digest)) {
      return {
        present: true,
        valid: false,
        error: `Invalid SHA-256 digest for ${rel} in ${manifestPath}`,
        data: null,
        path: manifestPath,
      };
    }
    fileMap.set(rel, { sha256: digest });
  }

  return {
    present: true,
    valid: true,
    error: null,
    data: parsed,
    fileMap,
    path: manifestPath,
  };
}

/**
 * Build deterministic manifest object from canonicalMap.
 */
function buildManifestObject(canonicalMap, skillVersion, sourceCommit, syncedAt) {
  const files = {};
  const keys = [...canonicalMap.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const rel of keys) {
    files[rel] = canonicalMap.get(rel).sha256;
  }
  return {
    schemaVersion: MANIFEST_SCHEMA_VERSION,
    skillVersion,
    sourceCommit,
    syncedAt,
    files,
  };
}

/**
 * Inspect local modifications comparing working files in targetSkillDir against manifest.
 */
function inspectLocalChanges(targetSkillDir, manifestResult) {
  const targetExists = fs.existsSync(targetSkillDir);
  if (!targetExists || !manifestResult.present || !manifestResult.valid) {
    return {
      localModified: [],
      localAdded: [],
      localDeleted: [],
      localClean: false,
    };
  }
  const workingMap = walkSkillDir(targetSkillDir);
  const { missing: localDeleted, modified: localModified, extra: localAdded } = diffFileMaps(
    manifestResult.fileMap,
    workingMap,
  );
  const localClean =
    localModified.length === 0 && localAdded.length === 0 && localDeleted.length === 0;
  return { localModified, localAdded, localDeleted, localClean };
}

/**
 * Inspect or update `plugin-version` in `<projectDir>/.web-coding/state.md`.
 * Leaves file completely untouched if already equal or absent or dryRun.
 */
function syncStateMdVersion(projectDir, skillVersion, dryRun) {
  const statePath = path.join(projectDir, STATE_MD_SUBPATH);
  assertContainedPath(projectDir, statePath);
  const st = lstatSafe(statePath);
  if (!st) {
    return {
      present: false,
      previousVersion: null,
      newVersion: skillVersion,
      needsUpdate: false,
      updated: false,
    };
  }
  if (!st.isFile()) {
    throw new Error(`Expected regular file at ${statePath}`);
  }
  const content = fs.readFileSync(statePath, "utf8");
  const fmMatch = content.match(/^(---\r?\n)([\s\S]*?)(\r?\n---(?:\r?\n|$))/);
  if (!fmMatch) {
    return {
      present: true,
      previousVersion: null,
      newVersion: skillVersion,
      needsUpdate: false,
      updated: false,
    };
  }
  const fmBody = fmMatch[2];
  const lineRe = /^(plugin-version:\s*)(["']?)([^"'\r\n#]*?)\2(\s*(?:#.*)?)$/m;
  const verMatch = fmBody.match(lineRe);
  if (!verMatch) {
    return {
      present: true,
      previousVersion: null,
      newVersion: skillVersion,
      needsUpdate: false,
      updated: false,
    };
  }

  const previousVersion = verMatch[3].trim();
  if (previousVersion === skillVersion) {
    return {
      present: true,
      previousVersion,
      newVersion: skillVersion,
      needsUpdate: false,
      updated: false,
    };
  }

  const quote = verMatch[2];
  const newFmBody = fmBody.replace(lineRe, `$1${quote}${skillVersion}${quote}$4`);
  const newContent = `${fmMatch[1]}${newFmBody}${fmMatch[3]}${content.slice(fmMatch[0].length)}`;

  if (!dryRun) {
    assertContainedPath(projectDir, statePath);
    fs.writeFileSync(statePath, newContent, "utf8");
  }

  return {
    present: true,
    previousVersion,
    newVersion: skillVersion,
    needsUpdate: true,
    updated: !dryRun,
  };
}

function readStateVersion(projectDir) {
  const statePath = path.join(projectDir, STATE_MD_SUBPATH);
  assertContainedPath(projectDir, statePath);
  const st = lstatSafe(statePath);
  if (!st || !st.isFile()) return null;
  const content = fs.readFileSync(statePath, "utf8");
  const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!fmMatch) return null;
  const verMatch = fmMatch[1].match(/^plugin-version:\s*(["']?)([^"'\r\n#]*?)\1\s*(?:#.*)?$/m);
  return verMatch ? verMatch[2].trim() : null;
}

/**
 * Discover all in-repo site directories under `<repoRoot>/sites/<site>/`
 * that contain `.agents/skills/web-coding/`.
 */
export function discoverSiteTargets(repoRoot) {
  const sitesDir = path.join(repoRoot, "sites");
  if (!fs.existsSync(sitesDir) || !fs.lstatSync(sitesDir).isDirectory()) {
    return [];
  }
  const entries = fs.readdirSync(sitesDir, { withFileTypes: true });
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  const targets = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const siteDir = path.join(sitesDir, entry.name);
    const skillCopyDir = path.join(siteDir, TARGET_SKILL_SUBPATH);
    if (fs.existsSync(skillCopyDir) && fs.lstatSync(skillCopyDir).isDirectory()) {
      targets.push(siteDir);
    }
  }
  return targets;
}

function loadCanonicalContext(repoRoot) {
  const canonicalDir = path.join(repoRoot, SKILL_REL_CANONICAL);
  assertContainedPath(repoRoot, canonicalDir);
  if (!fs.existsSync(canonicalDir) || !fs.lstatSync(canonicalDir).isDirectory()) {
    throw new Error(`Canonical skill directory not found at ${canonicalDir}`);
  }
  const skillVersion = extractSkillVersion(canonicalDir);
  const canonicalMap = walkSkillDir(canonicalDir);
  const reviewerRefPath = path.join(canonicalDir, "references", "reviewer.md");
  const expectedReviewer = fs.existsSync(reviewerRefPath)
    ? buildReviewerAdapterContent(fs.readFileSync(reviewerRefPath, "utf8"))
    : null;
  const sourceCommit = getSourceCommit(repoRoot);
  return {
    repoRoot,
    canonicalDir,
    skillVersion,
    canonicalMap,
    reviewerRefPath,
    expectedReviewer,
    sourceCommit,
  };
}

function checkAdapters(ctx) {
  const adapterSkillDir = path.join(ctx.repoRoot, ADAPTER_SKILL_REL);
  const reviewerPath = path.join(ctx.repoRoot, ADAPTER_REVIEWER_REL);
  assertContainedPath(ctx.repoRoot, adapterSkillDir);
  assertContainedPath(ctx.repoRoot, reviewerPath);

  const adapterSkillExists = fs.existsSync(adapterSkillDir);
  const adapterSkillMap = adapterSkillExists ? walkSkillDir(adapterSkillDir) : new Map();
  const skillDiff = diffFileMaps(ctx.canonicalMap, adapterSkillMap);

  let reviewerStatus = "ok";
  const reviewerStat = lstatSafe(reviewerPath);
  if (ctx.expectedReviewer === null) {
    reviewerStatus = "canonical-missing";
  } else if (!reviewerStat) {
    reviewerStatus = "missing";
  } else if (!reviewerStat.isFile()) {
    throw new Error(`Expected regular file at ${reviewerPath}`);
  } else {
    const actualReviewer = fs.readFileSync(reviewerPath, "utf8");
    if (actualReviewer !== ctx.expectedReviewer) {
      reviewerStatus = "modified";
    }
  }

  const reviewerInSync = reviewerStatus === "ok";
  const clean =
    adapterSkillExists &&
    skillDiff.missing.length === 0 &&
    skillDiff.modified.length === 0 &&
    skillDiff.extra.length === 0 &&
    reviewerInSync;

  return {
    scope: "adapters",
    adapterSkillDir: toPosix(path.relative(ctx.repoRoot, adapterSkillDir)),
    reviewerPath: toPosix(path.relative(ctx.repoRoot, reviewerPath)),
    adapterSkillExists,
    missing: skillDiff.missing,
    modified: skillDiff.modified,
    extra: skillDiff.extra,
    unchangedCount: skillDiff.unchangedCount,
    reviewerInSync,
    reviewerStatus,
    clean,
  };
}

function syncAdapters(ctx, dryRun) {
  const adapterSkillDir = path.join(ctx.repoRoot, ADAPTER_SKILL_REL);
  const reviewerPath = path.join(ctx.repoRoot, ADAPTER_REVIEWER_REL);
  assertContainedPath(ctx.repoRoot, adapterSkillDir);
  assertContainedPath(ctx.repoRoot, reviewerPath);

  if (ctx.expectedReviewer === null) {
    throw new Error(`Canonical reviewer reference missing at ${ctx.reviewerRefPath}`);
  }
  const reviewerStat = lstatSafe(reviewerPath);
  if (reviewerStat && !reviewerStat.isFile()) {
    throw new Error(`Expected regular file at ${reviewerPath}`);
  }

  const mirrorResult = mirrorDirectory(ctx.canonicalMap, adapterSkillDir, dryRun);

  const reviewerExisted = Boolean(reviewerStat);
  const reviewerChanged =
    !reviewerExisted || fs.readFileSync(reviewerPath, "utf8") !== ctx.expectedReviewer;

  if (reviewerChanged && !dryRun) {
    fs.mkdirSync(path.dirname(reviewerPath), { recursive: true });
    assertContainedPath(ctx.repoRoot, reviewerPath);
    fs.writeFileSync(reviewerPath, ctx.expectedReviewer, "utf8");
  }

  return {
    scope: "adapters",
    dryRun,
    adapterSkillDir: toPosix(path.relative(ctx.repoRoot, adapterSkillDir)),
    reviewerPath: toPosix(path.relative(ctx.repoRoot, reviewerPath)),
    ...mirrorResult,
    reviewerAction: reviewerChanged ? (reviewerExisted ? "updated" : "added") : "unchanged",
  };
}

function precheckTargetForSync(projectDir, force) {
  const resolvedProject = path.resolve(projectDir);
  const targetSkillDir = path.join(resolvedProject, TARGET_SKILL_SUBPATH);
  const statePath = path.join(resolvedProject, STATE_MD_SUBPATH);
  assertContainedPath(resolvedProject, targetSkillDir);
  assertContainedPath(resolvedProject, statePath);
  const stateStat = lstatSafe(statePath);
  if (stateStat && !stateStat.isFile()) {
    throw new Error(`Expected regular file at ${statePath}`);
  }
  const manifest = readManifest(targetSkillDir);

  if (manifest.present && !manifest.valid && !force) {
    return {
      ok: false,
      reason: "invalid-manifest",
      error: manifest.error,
      projectDir: resolvedProject,
      targetSkillDir,
      localModified: [],
      localAdded: [],
      localDeleted: [],
    };
  }

  if (manifest.present && manifest.valid && !force) {
    const local = inspectLocalChanges(targetSkillDir, manifest);
    if (!local.localClean) {
      return {
        ok: false,
        reason: "local-modifications",
        error: `Refusing to overwrite local modifications in ${targetSkillDir}. Re-run with --force to overwrite.`,
        projectDir: resolvedProject,
        targetSkillDir,
        localModified: local.localModified,
        localAdded: local.localAdded,
        localDeleted: local.localDeleted,
      };
    }
  }

  return {
    ok: true,
    projectDir: resolvedProject,
    targetSkillDir,
    manifest,
  };
}

function syncTarget(ctx, projectDir, { dryRun, force }) {
  const guard = precheckTargetForSync(projectDir, force);
  if (!guard.ok) {
    return {
      ok: false,
      blocked: true,
      reason: guard.reason,
      error: guard.error,
      projectDir: guard.projectDir,
      targetSkillDir: guard.targetSkillDir,
      localModified: guard.localModified,
      localAdded: guard.localAdded,
      localDeleted: guard.localDeleted,
      dryRun,
    };
  }

  const targetSkillDir = guard.targetSkillDir;
  const mirrorResult = mirrorDirectory(ctx.canonicalMap, targetSkillDir, dryRun);
  const syncedAt = new Date().toISOString();
  const manifestObj = buildManifestObject(
    ctx.canonicalMap,
    ctx.skillVersion,
    ctx.sourceCommit,
    syncedAt,
  );
  const manifestPath = path.join(targetSkillDir, MANIFEST_FILENAME);
  assertContainedPath(targetSkillDir, manifestPath);
  if (!dryRun) {
    fs.mkdirSync(targetSkillDir, { recursive: true });
    assertContainedPath(targetSkillDir, manifestPath);
    const manStat = lstatSafe(manifestPath);
    if (manStat && manStat.isDirectory()) {
      fs.rmSync(manifestPath, { recursive: true, force: true });
    }
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifestObj, null, 2)}\n`, "utf8");
  }

  const stateResult = syncStateMdVersion(guard.projectDir, ctx.skillVersion, dryRun);

  return {
    ok: true,
    blocked: false,
    dryRun,
    projectDir: guard.projectDir,
    targetSkillDir,
    skillVersion: ctx.skillVersion,
    sourceCommit: ctx.sourceCommit,
    manifestPath,
    manifestWritten: !dryRun,
    ...mirrorResult,
    stateMd: stateResult,
  };
}

function checkTarget(ctx, projectDir) {
  const resolvedProject = path.resolve(projectDir);
  const targetSkillDir = path.join(resolvedProject, TARGET_SKILL_SUBPATH);
  assertContainedPath(resolvedProject, targetSkillDir);
  const targetExists = fs.existsSync(targetSkillDir);
  if (targetExists) {
    assertContainedPath(targetSkillDir, path.join(targetSkillDir, MANIFEST_FILENAME));
  }
  const targetMap = targetExists ? walkSkillDir(targetSkillDir) : new Map();
  const diff = diffFileMaps(ctx.canonicalMap, targetMap);
  const clean =
    targetExists &&
    diff.missing.length === 0 &&
    diff.modified.length === 0 &&
    diff.extra.length === 0;

  return {
    scope: "target",
    projectDir: resolvedProject,
    targetSkillDir,
    targetExists,
    missing: diff.missing,
    modified: diff.modified,
    extra: diff.extra,
    unchangedCount: diff.unchangedCount,
    clean,
  };
}

function statusTarget(ctx, projectDir) {
  const resolvedProject = path.resolve(projectDir);
  const targetSkillDir = path.join(resolvedProject, TARGET_SKILL_SUBPATH);
  assertContainedPath(resolvedProject, targetSkillDir);
  const targetExists = fs.existsSync(targetSkillDir);
  const manifest = readManifest(targetSkillDir);
  const stateVersion = readStateVersion(resolvedProject);

  let localModified = [];
  let localAdded = [];
  let localDeleted = [];
  let localClean = false;

  const workingMap = targetExists ? walkSkillDir(targetSkillDir) : new Map();

  if (targetExists && manifest.present && manifest.valid) {
    const localDiff = diffFileMaps(manifest.fileMap, workingMap);
    localDeleted = localDiff.missing;
    localModified = localDiff.modified;
    localAdded = localDiff.extra;
    localClean =
      localModified.length === 0 && localAdded.length === 0 && localDeleted.length === 0;
  }

  const upstreamBaseline =
    targetExists && manifest.present && manifest.valid ? manifest.fileMap : workingMap;
  const upstreamDiff = diffFileMaps(ctx.canonicalMap, upstreamBaseline);
  // Upstream perspective (canonical vs. recorded sync baseline, or working copy if manifest missing/invalid):
  // - upstreamAdded: in canonical, not in baseline
  // - upstreamModified: in both, SHA-256 differs
  // - upstreamDeleted: in baseline, not in canonical
  const upstreamAdded = upstreamDiff.missing;
  const upstreamModified = upstreamDiff.modified;
  const upstreamDeleted = upstreamDiff.extra;
  const upstreamClean =
    targetExists &&
    upstreamAdded.length === 0 &&
    upstreamModified.length === 0 &&
    upstreamDeleted.length === 0;

  const clean =
    targetExists && manifest.present && manifest.valid && localClean && upstreamClean;

  return {
    projectDir: resolvedProject,
    targetSkillDir,
    targetExists,
    canonicalVersion: ctx.skillVersion,
    manifestPresent: manifest.present,
    manifestValid: manifest.valid,
    manifestError: manifest.error,
    manifestVersion: manifest.valid ? manifest.data.skillVersion : null,
    manifestSourceCommit: manifest.valid ? manifest.data.sourceCommit ?? null : null,
    manifestSyncedAt: manifest.valid ? manifest.data.syncedAt ?? null : null,
    stateVersion,
    localModified,
    localAdded,
    localDeleted,
    localClean,
    upstreamModified,
    upstreamAdded,
    upstreamDeleted,
    upstreamClean,
    clean,
  };
}

/**
 * Parse CLI arguments strictly; throw UsageError (exit 2) on invalid invocations.
 */
export function parseArgs(argv) {
  const args = [...argv];
  if (args.length === 0) {
    throw new UsageError("Missing subcommand (expected: sync, check, or status).");
  }
  if (args.includes("-h") || args.includes("--help")) {
    return { help: true };
  }

  const command = args.shift();
  if (command !== "sync" && command !== "check" && command !== "status") {
    throw new UsageError(`Unknown subcommand: ${command}`);
  }

  const opts = {
    help: false,
    command,
    adapters: false,
    all: false,
    target: null,
    dryRun: false,
    force: false,
    json: false,
    repoRoot: DEFAULT_REPO_ROOT,
  };

  function requireValue(flag, inlineVal) {
    if (inlineVal !== undefined) {
      if (!inlineVal.trim()) throw new UsageError(`Missing value for ${flag}`);
      return inlineVal;
    }
    if (args.length === 0 || !args[0].trim() || args[0].startsWith("-")) {
      throw new UsageError(`Missing value for ${flag}`);
    }
    return args.shift();
  }

  while (args.length > 0) {
    const token = args.shift();
    let flag = token;
    let inlineVal;
    const eqIdx = token.indexOf("=");
    if (token.startsWith("--") && eqIdx !== -1) {
      flag = token.slice(0, eqIdx);
      inlineVal = token.slice(eqIdx + 1);
    }

    switch (flag) {
      case "--adapters":
        if (inlineVal !== undefined) throw new UsageError(`Unexpected value for ${flag}`);
        opts.adapters = true;
        break;
      case "--all":
        if (inlineVal !== undefined) throw new UsageError(`Unexpected value for ${flag}`);
        opts.all = true;
        break;
      case "--target":
        if (opts.target !== null) throw new UsageError("Duplicate --target flag");
        opts.target = requireValue("--target", inlineVal);
        break;
      case "--dry-run":
        if (inlineVal !== undefined) throw new UsageError(`Unexpected value for ${flag}`);
        opts.dryRun = true;
        break;
      case "--force":
        if (inlineVal !== undefined) throw new UsageError(`Unexpected value for ${flag}`);
        opts.force = true;
        break;
      case "--json":
        if (inlineVal !== undefined) throw new UsageError(`Unexpected value for ${flag}`);
        opts.json = true;
        break;
      case "--repo-root":
        opts.repoRoot = path.resolve(requireValue("--repo-root", inlineVal));
        break;
      default:
        throw new UsageError(`Unknown argument: ${token}`);
    }
  }

  const scopeCount = Number(opts.adapters) + Number(opts.all) + Number(opts.target !== null);

  if (command === "sync") {
    if (scopeCount !== 1) {
      throw new UsageError(
        "sync requires exactly one scope flag: --adapters, --target <dir>, or --all.",
      );
    }
  } else if (command === "check") {
    if (scopeCount !== 1) {
      throw new UsageError(
        "check requires exactly one scope flag: --adapters, --target <dir>, or --all.",
      );
    }
    if (opts.dryRun) throw new UsageError("--dry-run is only valid with sync.");
    if (opts.force) throw new UsageError("--force is only valid with sync.");
  } else if (command === "status") {
    if (opts.target === null || opts.adapters || opts.all) {
      throw new UsageError("status requires --target <project-dir> (and no --adapters/--all).");
    }
    if (opts.dryRun) throw new UsageError("--dry-run is only valid with sync.");
    if (opts.force) throw new UsageError("--force is only valid with sync.");
  }

  return opts;
}

function formatSyncAdapterText(res) {
  const prefix = res.dryRun ? "[dry-run] " : "";
  const lines = [
    `${prefix}Adapters (${res.adapterSkillDir}): +${res.added.length} ~${res.updated.length} -${res.deleted.length} (${res.unchangedCount} unchanged)`,
    `${prefix}Reviewer (${res.reviewerPath}): ${res.reviewerAction}`,
  ];
  for (const f of res.added) lines.push(`  + ${f}`);
  for (const f of res.updated) lines.push(`  ~ ${f}`);
  for (const f of res.deleted) lines.push(`  - ${f}`);
  return lines.join("\n");
}

function formatSyncTargetText(res) {
  const prefix = res.dryRun ? "[dry-run] " : "";
  if (res.blocked) {
    const lines = [`BLOCKED (${res.targetSkillDir}): ${res.error}`];
    for (const f of res.localModified) lines.push(`  local modified: ${f}`);
    for (const f of res.localAdded) lines.push(`  local added:    ${f}`);
    for (const f of res.localDeleted) lines.push(`  local deleted:  ${f}`);
    return lines.join("\n");
  }
  const lines = [
    `${prefix}Target (${res.targetSkillDir}): +${res.added.length} ~${res.updated.length} -${res.deleted.length} (${res.unchangedCount} unchanged)`,
  ];
  for (const f of res.added) lines.push(`  + ${f}`);
  for (const f of res.updated) lines.push(`  ~ ${f}`);
  for (const f of res.deleted) lines.push(`  - ${f}`);
  if (res.stateMd.present && res.stateMd.needsUpdate) {
    lines.push(
      `  ${prefix}state.md plugin-version: ${res.stateMd.previousVersion} -> ${res.stateMd.newVersion}`,
    );
  }
  return lines.join("\n");
}

function formatCheckAdapterText(res) {
  if (res.clean) {
    return `OK adapters (${res.adapterSkillDir} + ${res.reviewerPath}): ${res.unchangedCount} files in sync`;
  }
  const lines = [`DRIFT adapters (${res.adapterSkillDir}):`];
  if (!res.adapterSkillExists) lines.push("  adapter directory missing");
  for (const f of res.missing) lines.push(`  missing:  ${f}`);
  for (const f of res.modified) lines.push(`  modified: ${f}`);
  for (const f of res.extra) lines.push(`  extra:    ${f}`);
  if (!res.reviewerInSync) {
    lines.push(`  reviewer (${res.reviewerPath}): ${res.reviewerStatus}`);
  }
  return lines.join("\n");
}

function formatCheckTargetText(res) {
  if (res.clean) {
    return `OK target (${res.targetSkillDir}): ${res.unchangedCount} files in sync`;
  }
  const lines = [`DRIFT target (${res.targetSkillDir}):`];
  if (!res.targetExists) lines.push("  target skill directory missing");
  for (const f of res.missing) lines.push(`  missing:  ${f}`);
  for (const f of res.modified) lines.push(`  modified: ${f}`);
  for (const f of res.extra) lines.push(`  extra:    ${f}`);
  return lines.join("\n");
}

function formatStatusText(res) {
  const lines = [
    `Target:            ${res.targetSkillDir}`,
    `Canonical version: ${res.canonicalVersion}`,
    `Manifest version:  ${res.manifestVersion ?? "(missing/invalid)"}`,
    `State version:     ${res.stateVersion ?? "(none)"}`,
    `Local status:      ${
      !res.targetExists
        ? "MISSING TARGET"
        : !res.manifestPresent
          ? "MISSING MANIFEST"
          : !res.manifestValid
            ? `INVALID MANIFEST (${res.manifestError})`
            : res.localClean
              ? "clean"
              : "MODIFIED"
    }`,
    `Upstream status:   ${res.upstreamClean ? "in sync" : "DRIFTED"}`,
  ];
  for (const f of res.localModified) lines.push(`  local modified:    ${f}`);
  for (const f of res.localAdded) lines.push(`  local added:       ${f}`);
  for (const f of res.localDeleted) lines.push(`  local deleted:     ${f}`);
  for (const f of res.upstreamAdded) lines.push(`  upstream added:    ${f}`);
  for (const f of res.upstreamModified) lines.push(`  upstream modified: ${f}`);
  for (const f of res.upstreamDeleted) lines.push(`  upstream deleted:  ${f}`);
  lines.push(`Overall:           ${res.clean ? "CLEAN" : "NEEDS ATTENTION"}`);
  return lines.join("\n");
}

export function runCli(argv) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (err) {
    if (err instanceof UsageError) {
      process.stderr.write(`Error: ${err.message}\n\n${USAGE_TEXT}`);
      return 2;
    }
    throw err;
  }

  if (opts.help) {
    process.stdout.write(USAGE_TEXT);
    return 0;
  }

  let ctx;
  try {
    ctx = loadCanonicalContext(opts.repoRoot);
  } catch (err) {
    if (opts.json) {
      process.stdout.write(`${JSON.stringify({ ok: false, error: err.message }, null, 2)}\n`);
    } else {
      process.stderr.write(`Error: ${err.message}\n`);
    }
    return 1;
  }

  try {
    if (opts.command === "sync") {
      if (opts.adapters) {
        const adapterResult = syncAdapters(ctx, opts.dryRun);
        const payload = {
          command: "sync",
          scope: "adapters",
          ok: true,
          dryRun: opts.dryRun,
          skillVersion: ctx.skillVersion,
          sourceCommit: ctx.sourceCommit,
          adapters: adapterResult,
        };
        if (opts.json) {
          process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
        } else {
          process.stdout.write(`${formatSyncAdapterText(adapterResult)}\n`);
        }
        return 0;
      }

      if (opts.target !== null) {
        const targetResult = syncTarget(ctx, opts.target, {
          dryRun: opts.dryRun,
          force: opts.force,
        });
        const payload = {
          command: "sync",
          scope: "target",
          ok: targetResult.ok,
          dryRun: opts.dryRun,
          skillVersion: ctx.skillVersion,
          sourceCommit: ctx.sourceCommit,
          target: targetResult,
        };
        if (opts.json) {
          process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
        } else {
          const stream = targetResult.ok ? process.stdout : process.stderr;
          stream.write(`${formatSyncTargetText(targetResult)}\n`);
        }
        return targetResult.ok ? 0 : 1;
      }

      // sync --all
      assertContainedPath(ctx.repoRoot, path.join(ctx.repoRoot, ADAPTER_SKILL_REL));
      assertContainedPath(ctx.repoRoot, path.join(ctx.repoRoot, ADAPTER_REVIEWER_REL));
      const siteDirs = discoverSiteTargets(ctx.repoRoot);
      const blockedTargets = [];
      for (const siteDir of siteDirs) {
        const guard = precheckTargetForSync(siteDir, opts.force);
        if (!guard.ok) {
          blockedTargets.push({
            ok: false,
            blocked: true,
            reason: guard.reason,
            error: guard.error,
            projectDir: guard.projectDir,
            targetSkillDir: guard.targetSkillDir,
            localModified: guard.localModified,
            localAdded: guard.localAdded,
            localDeleted: guard.localDeleted,
            dryRun: opts.dryRun,
          });
        }
      }

      if (blockedTargets.length > 0) {
        const payload = {
          command: "sync",
          scope: "all",
          ok: false,
          dryRun: opts.dryRun,
          skillVersion: ctx.skillVersion,
          sourceCommit: ctx.sourceCommit,
          adapters: null,
          targets: blockedTargets,
        };
        if (opts.json) {
          process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
        } else {
          for (const t of blockedTargets) {
            process.stderr.write(`${formatSyncTargetText(t)}\n`);
          }
        }
        return 1;
      }

      const adapterResult = syncAdapters(ctx, opts.dryRun);
      const targetResults = siteDirs.map((siteDir) =>
        syncTarget(ctx, siteDir, { dryRun: opts.dryRun, force: opts.force }),
      );
      const allOk = targetResults.every((r) => r.ok);
      const payload = {
        command: "sync",
        scope: "all",
        ok: allOk,
        dryRun: opts.dryRun,
        skillVersion: ctx.skillVersion,
        sourceCommit: ctx.sourceCommit,
        adapters: adapterResult,
        targets: targetResults,
      };
      if (opts.json) {
        process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
      } else {
        process.stdout.write(`${formatSyncAdapterText(adapterResult)}\n`);
        for (const tr of targetResults) {
          process.stdout.write(`${formatSyncTargetText(tr)}\n`);
        }
      }
      return allOk ? 0 : 1;
    }

    if (opts.command === "check") {
      if (opts.adapters) {
        const adapterCheck = checkAdapters(ctx);
        const payload = {
          command: "check",
          scope: "adapters",
          clean: adapterCheck.clean,
          skillVersion: ctx.skillVersion,
          adapters: adapterCheck,
        };
        if (opts.json) {
          process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
        } else {
          process.stdout.write(`${formatCheckAdapterText(adapterCheck)}\n`);
        }
        return adapterCheck.clean ? 0 : 1;
      }

      if (opts.target !== null) {
        const targetCheck = checkTarget(ctx, opts.target);
        const payload = {
          command: "check",
          scope: "target",
          clean: targetCheck.clean,
          skillVersion: ctx.skillVersion,
          target: targetCheck,
        };
        if (opts.json) {
          process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
        } else {
          process.stdout.write(`${formatCheckTargetText(targetCheck)}\n`);
        }
        return targetCheck.clean ? 0 : 1;
      }

      // check --all
      const adapterCheck = checkAdapters(ctx);
      const siteDirs = discoverSiteTargets(ctx.repoRoot);
      const targetChecks = siteDirs.map((siteDir) => checkTarget(ctx, siteDir));
      const clean = adapterCheck.clean && targetChecks.every((t) => t.clean);
      const payload = {
        command: "check",
        scope: "all",
        clean,
        skillVersion: ctx.skillVersion,
        adapters: adapterCheck,
        targets: targetChecks,
      };
      if (opts.json) {
        process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
      } else {
        process.stdout.write(`${formatCheckAdapterText(adapterCheck)}\n`);
        for (const tc of targetChecks) {
          process.stdout.write(`${formatCheckTargetText(tc)}\n`);
        }
      }
      return clean ? 0 : 1;
    }

    if (opts.command === "status") {
      const res = statusTarget(ctx, opts.target);
      const payload = {
        command: "status",
        ...res,
      };
      if (opts.json) {
        process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
      } else {
        process.stdout.write(`${formatStatusText(res)}\n`);
      }
      return res.clean ? 0 : 1;
    }

    return 2;
  } catch (err) {
    if (opts.json) {
      process.stdout.write(`${JSON.stringify({ ok: false, error: err.message }, null, 2)}\n`);
    } else {
      process.stderr.write(`Error: ${err.message}\n`);
    }
    return 1;
  }
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  try {
    const code = runCli(process.argv.slice(2));
    process.exitCode = code;
  } catch (err) {
    process.stderr.write(`Fatal error: ${err.message}\n`);
    process.exitCode = 1;
  }
}
