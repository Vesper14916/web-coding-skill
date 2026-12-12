import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

export const PINNED_SKILLS_REF_COMMIT = "83021e2be457a9b6679148719c1f6074f0ad975e";
export const PINNED_SKILLS_REF_URL = `git+https://github.com/agentskills/agentskills@${PINNED_SKILLS_REF_COMMIT}#subdirectory=skills-ref`;

export const REALITY_RIFT_BASE_COMMIT = "41ef027";

export const REALITY_RIFT_FROZEN_PATHS = [
  "sites/reality-rift/app",
  "sites/reality-rift/ui",
  "sites/reality-rift/core",
  "sites/reality-rift/server",
  "sites/reality-rift/data",
  "sites/reality-rift/e2e",
  "sites/reality-rift/tests",
  "sites/reality-rift/public",
  "sites/reality-rift/scripts",
  "sites/reality-rift/package.json",
  "sites/reality-rift/next.config.ts",
];

const GIT_ENV_STRIP_KEYS = [
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_INDEX_FILE",
  "GIT_COMMON_DIR",
  "GIT_OBJECT_DIRECTORY",
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_CONFIG_PARAMETERS",
  "GIT_CONFIG_COUNT",
];

/**
 * Create an isolated temporary directory under os.tmpdir() and guarantee
 * recursive cleanup via t.after().
 */
export function makeTempDir(t, prefix = "wcs-e2e-") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  if (t && typeof t.after === "function") {
    t.after(() => {
      fs.rmSync(dir, { recursive: true, force: true });
    });
  }
  return dir;
}

/**
 * Return a sanitized environment object for spawning git in isolated temp repos
 * so git commands can never leak into or read from the live repository.
 */
export function cleanGitEnv(extraEnv = {}) {
  const env = { ...process.env };
  for (const key of GIT_ENV_STRIP_KEYS) {
    delete env[key];
  }
  return {
    ...env,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
    GIT_AUTHOR_NAME: "E2E Test",
    GIT_AUTHOR_EMAIL: "e2e@example.invalid",
    GIT_COMMITTER_NAME: "E2E Test",
    GIT_COMMITTER_EMAIL: "e2e@example.invalid",
    ...extraEnv,
  };
}

/**
 * Run a subprocess synchronously with utf8 encoding and safe timeouts.
 */
export function runCmd(cmd, args = [], opts = {}) {
  const {
    cwd = REPO_ROOT,
    env = process.env,
    input,
    timeout = 30_000,
    maxBuffer = 20 * 1024 * 1024,
  } = opts;

  const res = spawnSync(cmd, args, {
    cwd,
    env,
    input,
    encoding: "utf8",
    timeout,
    maxBuffer,
  });

  return {
    status: res.status,
    stdout: res.stdout ?? "",
    stderr: res.stderr ?? "",
    signal: res.signal ?? null,
    error: res.error ?? null,
    command: `${cmd} ${args.join(" ")}`.trim(),
  };
}

/**
 * Run a Node ESM script via process.execPath.
 */
export function runNode(scriptPath, args = [], opts = {}) {
  const resolved = path.isAbsolute(scriptPath)
    ? scriptPath
    : path.join(REPO_ROOT, scriptPath);
  return runCmd(process.execPath, [resolved, ...args], opts);
}

/**
 * Format rich failure context for assertion messages.
 */
export function formatCmdDiag(res, label = "") {
  const head = label ? `${label}: ` : "";
  const stdoutTrim = (res.stdout || "").trim().slice(0, 800);
  const stderrTrim = (res.stderr || "").trim().slice(0, 800);
  return [
    `${head}cmd="${res.command}" status=${res.status} signal=${res.signal}`,
    res.error ? `error=${res.error.message}` : null,
    stdoutTrim ? `stdout:\n${stdoutTrim}` : "stdout: <empty>",
    stderrTrim ? `stderr:\n${stderrTrim}` : "stderr: <empty>",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Parse JSON strictly from stdout with rich diagnostics on failure.
 */
export function parseJsonStrict(stdout, contextLabel = "JSON output") {
  assert.equal(
    typeof stdout,
    "string",
    `${contextLabel}: expected string stdout, got ${typeof stdout}`,
  );
  const trimmed = stdout.trim();
  assert.ok(trimmed.length > 0, `${contextLabel}: stdout was empty`);
  try {
    return JSON.parse(trimmed);
  } catch (err) {
    assert.fail(
      `${contextLabel}: invalid JSON (${err.message}). Raw output:\n${trimmed.slice(0, 1000)}`,
    );
  }
}

/**
 * Pure-JS YAML frontmatter parser sufficient for inspecting SKILL.md,
 * state.md, and reviewer.md frontmatter keys, quoted/block-scalar strings,
 * and one level of nested maps (such as metadata:).
 */
export function parseFrontmatter(markdownText) {
  const normalized = String(markdownText).replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    return {
      ok: false,
      error: "missing opening --- frontmatter delimiter",
      data: null,
      raw: "",
      body: normalized,
      lineCount: normalized.split("\n").length,
    };
  }

  const lines = normalized.split("\n");
  let endIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") {
      endIdx = i;
      break;
    }
  }
  if (endIdx === -1) {
    return {
      ok: false,
      error: "missing closing --- frontmatter delimiter",
      data: null,
      raw: "",
      body: normalized,
      lineCount: lines.length,
    };
  }

  const fmLines = lines.slice(1, endIdx);
  const raw = fmLines.join("\n");
  const body = lines.slice(endIdx + 1).join("\n");
  const data = {};

  let i = 0;
  while (i < fmLines.length) {
    const line = fmLines[i];
    if (!line.trim() || line.trim().startsWith("#")) {
      i++;
      continue;
    }

    const keyMatch = /^([A-Za-z0-9_.-]+):(?:\s*(.*))?$/.exec(line);
    if (!keyMatch) {
      return {
        ok: false,
        error: `unexpected frontmatter line ${i + 2}: ${line}`,
        data: null,
        raw,
        body,
        lineCount: lines.length,
      };
    }

    const key = keyMatch[1];
    const rest = (keyMatch[2] ?? "").trim();

    if (rest === "" || rest === null) {
      // Nested map
      const nested = {};
      i++;
      while (i < fmLines.length && (/^\s+/.test(fmLines[i]) || fmLines[i].trim() === "")) {
        if (!fmLines[i].trim() || fmLines[i].trim().startsWith("#")) {
          i++;
          continue;
        }
        const subMatch = /^\s+([A-Za-z0-9_.-]+):\s*(.*)$/.exec(fmLines[i]);
        if (!subMatch) {
          return {
            ok: false,
            error: `invalid nested frontmatter line ${i + 2}: ${fmLines[i]}`,
            data: null,
            raw,
            body,
            lineCount: lines.length,
          };
        }
        nested[subMatch[1]] = parseYamlScalar(subMatch[2].trim(), i + 2);
        if (nested[subMatch[1]]?.__yamlError) {
          return {
            ok: false,
            error: nested[subMatch[1]].__yamlError,
            data: null,
            raw,
            body,
            lineCount: lines.length,
          };
        }
        i++;
      }
      data[key] = nested;
      continue;
    }

    if (/^[>|][+-]?$/.test(rest)) {
      const folded = rest.startsWith(">");
      const blockLines = [];
      i++;
      let baseIndent = null;
      while (i < fmLines.length) {
        const bLine = fmLines[i];
        if (bLine.trim() === "") {
          blockLines.push("");
          i++;
          continue;
        }
        const indentMatch = /^(\s+)/.exec(bLine);
        if (!indentMatch) break;
        if (baseIndent === null) baseIndent = indentMatch[1].length;
        if (indentMatch[1].length < baseIndent) break;
        blockLines.push(bLine.slice(baseIndent));
        i++;
      }
      while (blockLines.length > 0 && blockLines[blockLines.length - 1] === "") {
        blockLines.pop();
      }
      data[key] = folded ? blockLines.join(" ").replace(/\s+/g, " ").trim() : blockLines.join("\n");
      continue;
    }

    const parsed = parseYamlScalar(rest, i + 2);
    if (parsed && typeof parsed === "object" && parsed.__yamlError) {
      return {
        ok: false,
        error: parsed.__yamlError,
        data: null,
        raw,
        body,
        lineCount: lines.length,
      };
    }
    data[key] = parsed;
    i++;
  }

  return {
    ok: true,
    error: null,
    data,
    raw,
    body,
    lineCount: lines.length,
  };
}

function parseYamlScalar(rawVal, lineNo) {
  if (rawVal.startsWith('"')) {
    if (!rawVal.endsWith('"') || rawVal.length < 2) {
      return { __yamlError: `unterminated double-quoted string at line ${lineNo}` };
    }
    try {
      return JSON.parse(rawVal);
    } catch (err) {
      return { __yamlError: `invalid double-quoted string at line ${lineNo}: ${err.message}` };
    }
  }
  if (rawVal.startsWith("'")) {
    if (!rawVal.endsWith("'") || rawVal.length < 2) {
      return { __yamlError: `unterminated single-quoted string at line ${lineNo}` };
    }
    return rawVal.slice(1, -1).replace(/''/g, "'");
  }
  // Unquoted scalar: YAML rejects ": " (mapping value indicator) inside plain scalars.
  if (/:(?:\s|$)/.test(rawVal)) {
    return {
      __yamlError: `mapping values are not allowed in unquoted scalar at line ${lineNo}`,
    };
  }
  return rawVal;
}

/**
 * Offline fallback validator used ONLY when caller explicitly passes
 * --skip-skills-ref (WCS_E2E_SKIP_SKILLS_REF=1). Default runs always invoke
 * live uvx skills-ref validate.
 */
function localValidateSkillDir(skillDir) {
  const skillMdPath = path.join(skillDir, "SKILL.md");
  if (!fs.existsSync(skillMdPath)) {
    return {
      status: 1,
      stdout: "",
      stderr: `SKILL.md not found in ${skillDir}`,
      signal: null,
      error: null,
      command: `local-skills-ref-fallback ${skillDir}`,
    };
  }
  const content = fs.readFileSync(skillMdPath, "utf8");
  const fm = parseFrontmatter(content);
  if (!fm.ok) {
    return {
      status: 1,
      stdout: "",
      stderr: `Invalid YAML in frontmatter: ${fm.error}`,
      signal: null,
      error: null,
      command: `local-skills-ref-fallback ${skillDir}`,
    };
  }
  const dirName = path.basename(path.resolve(skillDir));
  const name = fm.data.name;
  const desc = fm.data.description;
  const problems = [];
  if (!name || typeof name !== "string") {
    problems.push("missing required field: name");
  } else {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64) {
      problems.push(`invalid skill name: ${name}`);
    }
    if (name !== dirName) {
      problems.push(`skill name "${name}" does not match directory name "${dirName}"`);
    }
  }
  if (!desc || typeof desc !== "string" || desc.trim().length === 0) {
    problems.push("missing required field: description");
  } else if (desc.length > 1024) {
    problems.push(`description exceeds 1024 characters (${desc.length})`);
  }
  if (problems.length > 0) {
    return {
      status: 1,
      stdout: "",
      stderr: problems.join("\n"),
      signal: null,
      error: null,
      command: `local-skills-ref-fallback ${skillDir}`,
    };
  }
  return {
    status: 0,
    stdout: `Valid skill (offline fallback): ${skillDir}\n`,
    stderr: "",
    signal: null,
    error: null,
    command: `local-skills-ref-fallback ${skillDir}`,
  };
}

/**
 * Run pinned Agent Skills spec validator (`uvx ... skills-ref validate <skillDir>`).
 * Uses 60s timeout by default.
 */
export function runSkillsRefValidate(skillDir, opts = {}) {
  const resolved = path.isAbsolute(skillDir)
    ? skillDir
    : path.join(REPO_ROOT, skillDir);

  if (process.env.WCS_E2E_SKIP_SKILLS_REF === "1" && !opts.forceLive) {
    return localValidateSkillDir(resolved);
  }

  return runCmd(
    "uvx",
    ["--from", PINNED_SKILLS_REF_URL, "skills-ref", "validate", resolved],
    {
      cwd: opts.cwd ?? REPO_ROOT,
      timeout: opts.timeout ?? 60_000,
    },
  );
}

/**
 * Extract relative markdown link targets from markdown text, ignoring fenced
 * code blocks, inline code, external URLs (http/https/mailto), and pure #anchors.
 */
export function extractRelativeMarkdownLinks(markdownText) {
  const text = String(markdownText).replace(/\r\n/g, "\n");
  // Strip fenced code blocks (``` or ~~~)
  const withoutFences = text.replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, "");
  // Strip inline code spans
  const withoutInline = withoutFences.replace(/`[^`\n]+`/g, "");

  const links = [];
  const regex = /(?<!!)\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  let match;
  while ((match = regex.exec(withoutInline)) !== null) {
    let target = match[1].trim();
    if (target.startsWith("<") && target.endsWith(">")) {
      target = target.slice(1, -1).trim();
    }
    if (
      !target ||
      target.startsWith("#") ||
      /^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(target)
    ) {
      continue;
    }
    const cleanPath = target.split("#")[0].split("?")[0];
    if (!cleanPath) continue;
    links.push(cleanPath);
  }
  return links;
}

/**
 * Assert that all relative markdown links in a file resolve to existing files or dirs.
 */
export function assertRelativeLinksExist(markdownFilePath) {
  assert.ok(
    fs.existsSync(markdownFilePath),
    `Expected markdown file to exist: ${markdownFilePath}`,
  );
  const content = fs.readFileSync(markdownFilePath, "utf8");
  const links = extractRelativeMarkdownLinks(content);
  const baseDir = path.dirname(markdownFilePath);
  const broken = [];
  for (const link of links) {
    const resolved = path.resolve(baseDir, link);
    if (!fs.existsSync(resolved)) {
      broken.push(`${link} -> ${resolved}`);
    }
  }
  assert.deepEqual(
    broken,
    [],
    `Broken relative markdown links in ${path.relative(REPO_ROOT, markdownFilePath)}:\n  - ${broken.join("\n  - ")}`,
  );
  return links;
}

/**
 * Compute SHA-256 hex digest of a file.
 */
export function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

/**
 * Recursively collect files matching a predicate under a directory.
 */
export function walkFiles(dirPath, predicate = () => true) {
  const results = [];
  if (!fs.existsSync(dirPath)) return results;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, predicate));
    } else if (entry.isFile() && predicate(full, entry.name)) {
      results.push(full);
    }
  }
  return results.sort();
}

/**
 * Parse all active pitfall entries from markdown files under a pitfalls directory
 * (excluding README.md and subdirectories like archived/ and unsupported/).
 */
export function parsePitfallEntriesInDir(pitfallsDir, { includeSubdirs = false } = {}) {
  const entries = [];
  const files = includeSubdirs
    ? walkFiles(pitfallsDir, (f, name) => name.endsWith(".md") && name !== "README.md")
    : fs
        .readdirSync(pitfallsDir, { withFileTypes: true })
        .filter((e) => e.isFile() && e.name.endsWith(".md") && e.name !== "README.md")
        .map((e) => path.join(pitfallsDir, e.name))
        .sort();

  for (const filePath of files) {
    const content = fs.readFileSync(filePath, "utf8").replace(/\r\n/g, "\n");
    const lines = content.split("\n");
    let current = null;

    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx];
      const heading = /^###\s+((?:WC|WCM|WCL)-[A-Z0-9-]+)\s*(?:·|—|--|-|:)\s*(.*)$/.exec(line);
      if (heading) {
        if (current) entries.push(current);
        current = {
          id: heading[1].trim(),
          title: heading[2].trim(),
          file: path.relative(pitfallsDir, filePath),
          absFile: filePath,
          line: idx + 1,
          fields: {},
        };
        continue;
      }
      if (current) {
        // Combined metadata line: "- applies: ... · phase: ... · stack: ... · severity: ..."
        if (/^-\s+applies:\s*/i.test(line) && line.includes("·")) {
          const segments = line.replace(/^-\s+/, "").split("·");
          for (const seg of segments) {
            const m = /^\s*(applies|phase|stack|severity):\s*(.*)$/i.exec(seg.trim());
            if (m) current.fields[m[1].toLowerCase()] = m[2].trim();
          }
          continue;
        }
        const field = /^-\s+(?:\*\*)?(severity|applies|phase|stack|symptom|cause|rule|check|source)(?:\*\*)?:\s*(.*)$/i.exec(
          line,
        );
        if (field) {
          current.fields[field[1].toLowerCase()] = field[2].trim();
        }
      }
    }
    if (current) entries.push(current);
  }
  return entries;
}
