#!/usr/bin/env node
// wc-check.mjs: machine checks for a web-coding project, by plain file scanning.
// Node >= 20, standard library only, non-interactive. In a project it runs from the skill copy:
//   node .agents/skills/web-coding/scripts/wc-check.mjs
// Pitfall entries reference these checks as "grep: <id>".

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const SELF = fileURLToPath(import.meta.url);

const HELP = `Usage: node .agents/skills/web-coding/scripts/wc-check.mjs [options]

Runs the web-coding project checks from the project root, prints one line per check and
the findings, and exits 1 if any check fails.

Options:
  --list                 Print the check IDs and descriptions, then exit.
  --json                 Print one JSON object instead of text (with --list: the list as JSON).
  --only <ids>           Run only these checks (comma-separated IDs).
  --skip <ids>           Do not run these checks (comma-separated IDs).
  --root <dir>           Project root. Default: the current directory.
  --workflows-dir <dir>  Explicit workflow directory (overrides .github/workflows discovery).
  --help, -h             Show this help.

Files scanned:
  In a git repository: tracked files plus untracked files that are not ignored
  (git ls-files --cached --others --exclude-standard), that is, what "git add -A" would
  commit. Outside git: every file under the root.
  Always excluded: .agents (the skill copy), node_modules, .next, .git, .vercel, .turbo,
  out, dist, build, coverage, playwright-report, test-results, and this script itself. The bundle-secrets check reads
  the build output (.next/static, out) on purpose.
  Workflows: uses --workflows-dir if given, else <root>/.github/workflows/, else walks up
  to the git top-level (or nearest parent .git boundary outside git) to find a parent
  .github/workflows/ directory for monorepo subdirectory sites.

Exceptions:
  A finding on a line is waived by a comment on the same line or the line before:
    // wc-check-ignore <id>: <reason>        (or # in .env.example, YAML and shell files)
  The reason is required. A public-secret-names waiver on a .env.example line covers
  that variable name everywhere. Waivers are reviewed like code.

Exit status: 0 all checks passed or skipped, 1 a check failed, 2 bad usage.`;

const EXCLUDED_DIRS = new Set([
  ".agents", "node_modules", ".next", ".git", ".vercel", ".turbo", "out", "dist", "build", "coverage",
  "playwright-report", "test-results",
]);
const CODE_EXT = /\.(?:[cm]?[jt]sx?)$/;
const LOCKFILES = new Set(["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lockb", "npm-shrinkwrap.json"]);
const MAX_SCAN_BYTES = 2 * 1024 * 1024;

// Key-shaped strings. Boundary-anchored; the sk- pattern also needs mixed case and a digit,
// so CSS class names such as "sk-loading-spinner-…" do not match. Google "AIza" keys are left
// out on purpose: browser keys for maps and Firebase are public by design.
const SECRET_PATTERNS = [
  { name: "private key block", re: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/g },
  {
    name: "sk- API key",
    re: /(?<![A-Za-z0-9_-])sk-[A-Za-z0-9_-]{32,}/g,
    keep: (m) => /[0-9]/.test(m) && /[A-Z]/.test(m) && /[a-z]/.test(m.slice(3)),
  },
  { name: "live payment key", re: /(?<![A-Za-z0-9])(?:sk|rk)_live_[A-Za-z0-9]{20,}/g },
  { name: "Supabase secret key", re: /(?<![A-Za-z0-9])sb_secret_[A-Za-z0-9_-]{20,}/g },
  { name: "GitHub token", re: /(?<![A-Za-z0-9])(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})/g },
  { name: "AWS access key ID", re: /(?<![A-Z0-9])AKIA[0-9A-Z]{16}(?![0-9A-Z])/g },
  { name: "Slack token", re: /(?<![A-Za-z0-9])xox[baprs]-[A-Za-z0-9-]{20,}/g },
  {
    name: "service-role JWT",
    re: /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}/g,
    keep: (m) => {
      try {
        const payload = JSON.parse(Buffer.from(m.split(".")[1], "base64url").toString("utf8"));
        return payload && payload.role === "service_role";
      } catch {
        return false;
      }
    },
  },
];

// ---------------------------------------------------------------- context ----

function git(root, args) {
  return execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 });
}

function isExcluded(rel) {
  return rel.split("/").some((seg) => EXCLUDED_DIRS.has(seg));
}

function walk(root) {
  const out = [];
  const stack = [""];
  while (stack.length) {
    const dir = stack.pop();
    let ents;
    try {
      ents = fs.readdirSync(path.join(root, dir), { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of ents) {
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (!EXCLUDED_DIRS.has(e.name)) stack.push(rel);
      } else if (e.isFile()) out.push(rel);
    }
  }
  return out.sort();
}

function walkDir(root, dir) {
  // Every file under root/dir, without exclusions (used for build output).
  const out = [];
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    let ents;
    try {
      ents = fs.readdirSync(path.join(root, d), { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of ents) {
      const rel = `${d}/${e.name}`;
      if (e.isDirectory()) stack.push(rel);
      else if (e.isFile()) out.push(rel);
    }
  }
  return out.sort();
}

function toDisplayRel(root, absFile) {
  const rel = path.relative(root, absFile);
  return rel.split(path.sep).join("/");
}

function listWorkflowFilesInDir(dir) {
  let ents;
  try {
    ents = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const e of ents) {
    if (!/\.ya?ml$/.test(e.name)) continue;
    const full = path.join(dir, e.name);
    try {
      if (fs.statSync(full).isFile()) out.push(full);
    } catch {
      // skip unreadable entries
    }
  }
  return out.sort();
}

function makeContext(root, { workflowsDir = null } = {}) {
  const resolvedRoot = path.resolve(root);
  const realRoot = (() => {
    try {
      return fs.realpathSync(resolvedRoot);
    } catch {
      return resolvedRoot;
    }
  })();

  let isGit = false;
  let gitTop = null;
  let tracked = new Set();
  let files;
  try {
    // Inside any git work tree (also a subdirectory such as sites/<name>/): git ls-files
    // run from the project root lists that subtree with paths relative to it.
    const top = git(resolvedRoot, ["rev-parse", "--show-toplevel"]).trim();
    if (top.length > 0) {
      isGit = true;
      try {
        gitTop = fs.realpathSync(top);
      } catch {
        gitTop = path.resolve(top);
      }
    }
  } catch {
    isGit = false;
    gitTop = null;
  }
  if (isGit) {
    const list = (args) => git(resolvedRoot, ["ls-files", "-z", ...args]).split("\0").filter(Boolean);
    tracked = new Set(list(["--cached"]));
    const others = list(["--others", "--exclude-standard"]);
    files = [...new Set([...tracked, ...others])]
      .filter((f) => !isExcluded(f))
      .filter((f) => {
        try {
          return fs.statSync(path.resolve(realRoot, f)).isFile();
        } catch {
          return false;
        }
      })
      .sort();
  } else {
    files = walk(resolvedRoot);
  }
  const selfReal = (() => {
    try {
      return fs.realpathSync(SELF);
    } catch {
      return SELF;
    }
  })();
  files = files.filter((f) => {
    try {
      return fs.realpathSync(path.resolve(realRoot, f)) !== selfReal;
    } catch {
      return true;
    }
  });

  const cache = new Map();
  const read = (rel) => {
    if (cache.has(rel)) return cache.get(rel);
    let text = null;
    try {
      const abs = path.resolve(realRoot, rel);
      const st = fs.statSync(abs);
      if (st.size <= MAX_SCAN_BYTES) {
        const buf = fs.readFileSync(abs);
        if (!buf.subarray(0, 8192).includes(0)) text = buf.toString("utf8");
      }
    } catch {
      text = null;
    }
    cache.set(rel, text);
    return text;
  };
  const exists = (rel) => fs.existsSync(path.resolve(realRoot, rel));
  let pkg = null;
  if (exists("package.json")) {
    try {
      pkg = JSON.parse(read("package.json") ?? "");
    } catch {
      pkg = { __invalid: true };
    }
  }

  // Workflow discovery:
  // 1. Explicit workflowsDir (strict; no parent fallback)
  // 2. Local <root>/.github/workflows/
  // 3. Automatic parent discovery up to gitTop (or nearest .git / home boundary outside git)
  let workflows = [];
  let workflowsDirRel = null;
  if (workflowsDir !== null && workflowsDir !== undefined) {
    const absWfDir = path.resolve(resolvedRoot, workflowsDir);
    if (!fs.existsSync(absWfDir) || !fs.statSync(absWfDir).isDirectory()) {
      throw new Error(`workflows-dir is not a directory: ${absWfDir}`);
    }
    const realWfDir = (() => {
      try {
        return fs.realpathSync(absWfDir);
      } catch {
        return absWfDir;
      }
    })();
    workflows = listWorkflowFilesInDir(realWfDir).map((f) => toDisplayRel(realRoot, f));
    workflowsDirRel = toDisplayRel(realRoot, realWfDir) || ".";
  } else {
    const localWf = files.filter((f) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(f));
    if (localWf.length > 0) {
      workflows = localWf;
      workflowsDirRel = ".github/workflows";
    } else if (isGit && gitTop) {
      let cur = path.dirname(realRoot);
      while (cur === gitTop || cur.startsWith(gitTop + path.sep)) {
        const cand = path.join(cur, ".github", "workflows");
        const found = listWorkflowFilesInDir(cand);
        if (found.length > 0) {
          workflows = found.map((f) => toDisplayRel(realRoot, f));
          workflowsDirRel = toDisplayRel(realRoot, cand);
          break;
        }
        if (cur === gitTop) break;
        const parent = path.dirname(cur);
        if (parent === cur) break;
        cur = parent;
      }
    } else {
      const home = (() => {
        try {
          return fs.realpathSync(os.homedir());
        } catch {
          return path.resolve(os.homedir());
        }
      })();
      const startedInsideHome = realRoot.startsWith(home + path.sep);
      let cur = path.dirname(realRoot);
      while (true) {
        if (startedInsideHome && cur === home) break;
        const cand = path.join(cur, ".github", "workflows");
        const found = listWorkflowFilesInDir(cand);
        if (found.length > 0) {
          workflows = found.map((f) => toDisplayRel(realRoot, f));
          workflowsDirRel = toDisplayRel(realRoot, cand);
          break;
        }
        if (fs.existsSync(path.join(cur, ".git"))) break;
        const parent = path.dirname(cur);
        if (parent === cur) break;
        cur = parent;
      }
    }
  }

  const codeFiles = files.filter((f) => CODE_EXT.test(f) && !f.endsWith(".d.ts"));
  return { root: resolvedRoot, realRoot, isGit, gitTop, tracked, files, read, exists, pkg, workflows, workflowsDirRel, codeFiles };
}

// ---------------------------------------------------------------- helpers ----

const IGNORE_RE = /wc-check-ignore\s+([a-z0-9-]+)\s*:\s*\S/g;

function waivedIds(line) {
  const ids = new Set();
  if (!line) return ids;
  for (const m of line.matchAll(IGNORE_RE)) ids.add(m[1]);
  return ids;
}

function isWaived(lines, idx, id) {
  return waivedIds(lines[idx]).has(id) || (idx > 0 && waivedIds(lines[idx - 1]).has(id));
}

// Scan files line by line. fn(line, idx, lines) returns a message, a list of messages, or
// nothing. Waived lines are dropped.
function scanLines(ctx, id, files, fn) {
  const findings = [];
  for (const file of files) {
    const text = ctx.read(file);
    if (text === null) continue;
    const lines = text.split(/\r?\n/);
    lines.forEach((line, idx) => {
      let msgs = fn(line, idx, lines, file);
      if (!msgs) return;
      if (!Array.isArray(msgs)) msgs = [msgs];
      if (!msgs.length || isWaived(lines, idx, id)) return;
      for (const message of msgs) findings.push({ file, line: idx + 1, message });
    });
  }
  return findings;
}

function isCommentLine(line) {
  const t = line.trim();
  return t.startsWith("//") || t.startsWith("*") || t.startsWith("/*");
}

function yamlCode(line) {
  // Drops full-line comments and trailing unquoted whitespace + "#..." comments.
  if (/^\s*#/.test(line)) return "";
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (quote === '"' && ch === "\\") {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "#" && i > 0 && /\s/.test(line[i - 1])) {
      return line.slice(0, i).trimEnd();
    }
  }
  return line;
}

function unwrapYamlScalar(s) {
  const t = s.trim();
  if (t.length >= 2 && t[0] === '"' && t[t.length - 1] === '"') {
    let escaped = false;
    for (let i = 1; i < t.length - 1; i++) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (t[i] === "\\") {
        escaped = true;
        continue;
      }
      if (t[i] === '"') return t;
    }
    if (!escaped) return t.slice(1, -1).replace(/\\(["\\])/g, "$1");
  }
  if (t.length >= 2 && t[0] === "'" && t[t.length - 1] === "'") {
    let i = 1;
    let out = "";
    while (i < t.length - 1) {
      if (t[i] === "'") {
        if (t[i + 1] === "'") {
          out += "'";
          i += 2;
          continue;
        }
        return t;
      }
      out += t[i++];
    }
    return out;
  }
  return t;
}

function stripShellQuotes(line) {
  let out = "";
  let i = 0;
  while (i < line.length) {
    const ch = line[i];
    if (ch === "'") {
      i++;
      while (i < line.length && line[i] !== "'") i++;
      if (i < line.length) i++;
      out += '""';
    } else if (ch === '"') {
      i++;
      while (i < line.length) {
        if (line[i] === "\\") {
          i += 2;
          continue;
        }
        if (line[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      out += '""';
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

function iterWorkflowRunLines(lines, { keys = ["run"] } = {}) {
  const out = [];
  const keyRe = new RegExp(`^(\\s*)(-\\s+)?(${keys.join("|")}):\\s*(.*)$`);
  let blockIndent = -1;
  lines.forEach((raw, idx) => {
    const line = yamlCode(raw);
    const indent = raw.length - raw.trimStart().length;
    if (blockIndent >= 0) {
      if (raw.trim() === "") return;
      if (indent > blockIndent) {
        out.push({ idx, code: yamlCode(raw), raw, inBlock: true });
        return;
      }
      blockIndent = -1;
    }
    const m = keyRe.exec(line);
    if (m) {
      const keyIndent = m[1].length + (m[2] ? m[2].length : 0);
      if (/^[|>][-+0-9]*\s*$/.test(m[4])) {
        blockIndent = keyIndent;
      } else if (m[4].trim()) {
        out.push({ idx, code: unwrapYamlScalar(m[4]), raw: m[4], inBlock: false });
      }
    }
  });
  return out;
}

function stripJsLineComment(line) {
  let out = "";
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      out += ch;
      if (ch === "\\" && i + 1 < line.length) {
        out += line[++i];
        continue;
      }
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      out += ch;
    } else if (ch === "/" && line[i + 1] === "/") {
      break;
    } else if (ch === "/" && line[i + 1] === "*") {
      const end = line.indexOf("*/", i + 2);
      if (end < 0) break;
      out += " ";
      i = end + 1;
    } else {
      out += ch;
    }
  }
  return out;
}

function findPackageScriptLine(ctx, scriptName) {
  const text = ctx.read("package.json");
  if (!text) return 0;
  const lines = text.split(/\r?\n/);
  const escaped = scriptName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const keyRe = new RegExp(`^\\s*"${escaped}"\\s*:`);
  let inScripts = false;
  let depth = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!inScripts) {
      if (/^\s*"scripts"\s*:\s*\{/.test(l)) {
        inScripts = true;
        depth = 1;
      }
      continue;
    }
    if (depth === 1 && keyRe.test(l)) return i + 1;
    for (const ch of l) {
      if (ch === "{") depth++;
      else if (ch === "}") depth--;
    }
    if (depth <= 0) inScripts = false;
  }
  return 0;
}

function noWorkflowsSkip(ctx) {
  return skip(ctx.workflowsDirRel ? `no workflows in ${ctx.workflowsDirRel}` : "no workflows in .github/workflows");
}

function secretMatches(text) {
  const hits = [];
  for (const p of SECRET_PATTERNS) {
    p.re.lastIndex = 0;
    for (const m of text.matchAll(p.re)) {
      if (!p.keep || p.keep(m[0])) hits.push(p.name);
    }
  }
  return hits;
}

function stackHasVercel(ctx) {
  if (ctx.exists("vercel.json")) return true;
  const state = ctx.read(".web-coding/state.md") ?? "";
  const m = /^stack:\s*["']?([^"'\n]*)/m.exec(state);
  return !!m && m[1].split(",").map((s) => s.trim()).includes("vercel");
}

function directive(text) {
  // First statement of a module: "use client" / "use server", after comments and blank lines.
  const stripped = text.replace(/^(?:\s+|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*/, "");
  const m = /^["'](use client|use server)["']/.exec(stripped);
  return m ? m[1] : null;
}

function readJson(ctx, rel) {
  if (!ctx.exists(rel)) return null;
  try {
    return JSON.parse(fs.readFileSync(path.resolve(ctx.realRoot, rel), "utf8"));
  } catch {
    return { __invalid: true };
  }
}

const SECRET_WORDS = new Set(["SECRET", "SECRETS", "PASSWORD", "PASSWD", "PRIVATE", "CREDENTIAL", "CREDENTIALS"]);
const MAYBE_SECRET = new Set(["KEY", "KEYS", "APIKEY", "TOKEN", "TOKENS"]);
const PUBLIC_MARKERS = new Set(["ANON", "PUBLISHABLE", "PUBLIC", "SITE"]);

function secretLookingPublicName(name) {
  const segs = name.replace(/^NEXT_PUBLIC_/, "").split("_").filter(Boolean);
  if (segs.some((s) => SECRET_WORDS.has(s))) return true;
  if (segs.includes("SERVICE") && segs.includes("ROLE")) return true;
  if (segs.some((s) => MAYBE_SECRET.has(s)) && !segs.some((s) => PUBLIC_MARKERS.has(s))) return true;
  return false;
}

const ENV_SECRET_SEGS = new Set([
  "SECRET", "SECRETS", "PASSWORD", "PASSWD", "PASS", "PWD", "PRIVATE", "CREDENTIAL", "CREDENTIALS",
  "KEY", "KEYS", "APIKEY", "TOKEN", "TOKENS", "SIGNING", "HMAC", "JWT", "BEARER", "PAT", "DSN",
  "PASSPHRASE", "SALT", "PEPPER", "CERT", "CERTIFICATE",
]);
const ENV_NON_SECRET_SUFFIXES = new Set([
  "PATH", "FILE", "DIR", "HEADER", "NAME", "ID", "LENGTH", "TTL", "EXPIRY", "TIMEOUT", "ENABLED",
]);
const LOCAL_DB_HOSTS = new Set(["localhost", "127.0.0.1", "db", "postgres", "redis", "mysql", "mariadb", "mongo"]);
const LOCAL_DEV_PASSWORDS = /^(?:postgres|password|pass|root|admin|secret|dev|local|test|user|mysql|redis|mongo|changeme|example|dummy)$/i;

function isSecretEnvKey(key) {
  const upper = key.toUpperCase();
  if (/^(?:DATABASE|DB|POSTGRES|MYSQL|MONGO|MONGODB|REDIS|AMQP)_U(?:RL|RI)$/.test(upper)) return true;
  if (/CONNECTION_STRING$/.test(upper)) return true;
  const segs = upper.split("_").filter(Boolean);
  if (!segs.length) return false;
  const last = segs[segs.length - 1];
  if (segs.includes("SERVICE") && segs.includes("ROLE")) return true;
  if (upper.endsWith("ACCESS_KEY_ID")) return true;
  if (ENV_NON_SECRET_SUFFIXES.has(last)) return false;
  return segs.some((s) => ENV_SECRET_SEGS.has(s));
}

function isPlaceholderOrSafeValue(val) {
  if (/^<[^<>]+>$/.test(val)) return true;
  if (/^\[[^[\]]+\]$/.test(val)) return true;
  if (/^\{\{[^}]+\}\}$/.test(val)) return true;
  if (/^\$\{[^}]+\}$/.test(val)) return true;
  if (/^__[A-Z0-9_-]+__$/i.test(val)) return true;
  if (/(?:<[^>]+>|\[[^\]]+\]|your[-_]|replace[-_]?me|change[-_]?me|placeholder)/i.test(val)) return true;
  if (/^(?:your|my[-_]|replace[-_]?me|change[-_]?me|todo|tbd|placeholder|example|sample|dummy|fake|mock|test|demo|dev|local|none|null|unset|empty|redacted|paste[-_]?here|insert[-_]?here|put[-_]?your|fill[-_]?in|generate[-_]?me|secret[-_]?here)(?:[-_ .:/]|$)/i.test(val)) return true;
  if (/^(?:x+|0+|\*+|\.+|-+|_+)$/i.test(val)) return true;
  if (/^(?:sk|pk|rk|whsec|ghp|sb|re|npm|pypi)[-_](?:(?:test|live|secret)[-_])?(?:x+|\*+|your[-_].*|placeholder|example|dummy|changeme|0+)$/i.test(val)) return true;
  if (/^(?:true|false|yes|no|on|off|0|1|\d{1,6})$/i.test(val)) return true;
  if (/^(?:https?:\/\/)?(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?(?:\/[^\s]*)?$/i.test(val)) return true;
  if (/^https?:\/\/(?:[a-z0-9-]+\.)*example\.(?:com|org|net)(?::\d+)?(?:\/[^\s]*)?$/i.test(val)) return true;
  if (/^\.?\/[\w./-]+$/.test(val)) return true;
  if (/^(?:development|production|test|preview|staging|local|info|debug|warn|error|silent|utc)$/i.test(val)) return true;
  return false;
}

function parseEnvExampleValue(rest) {
  const t = rest.trim();
  if (!t) return "";
  if (t[0] === '"') {
    let out = "";
    for (let i = 1; i < t.length; i++) {
      if (t[i] === "\\" && i + 1 < t.length) {
        out += t[++i];
        continue;
      }
      if (t[i] === '"') return out;
      out += t[i];
    }
    return out;
  }
  if (t[0] === "'") {
    const end = t.indexOf("'", 1);
    return end >= 0 ? t.slice(1, end) : t.slice(1);
  }
  return t.replace(/\s+#.*$/, "").trim();
}

// ---------------------------------------------------------------- checks ----

const skip = (reason) => ({ skip: reason });

const CHECKS = [
  {
    id: "env-files",
    description: "No .env files in the repository other than .env.example",
    run(ctx) {
      const bad = ctx.files.filter((f) => {
        const b = path.posix.basename(f);
        return (b === ".env" || b.startsWith(".env.")) && b !== ".env.example";
      });
      return bad.map((file) => ({
        file,
        line: 0,
        message: ctx.isGit && !ctx.tracked.has(file)
          ? "untracked and not ignored: add it to .gitignore"
          : "committed: remove it (git rm --cached), rotate every value it held, keep names in .env.example",
      }));
    },
  },
  {
    id: "committed-secrets",
    description: "No key-shaped strings (private keys, sk-, live payment, GitHub, AWS, Slack, service-role JWT) in repository files",
    run(ctx) {
      const files = ctx.files.filter((f) => !LOCKFILES.has(path.posix.basename(f)));
      return scanLines(ctx, "committed-secrets", files, (line) => {
        const hits = secretMatches(line);
        return hits.length ? `looks like a ${[...new Set(hits)].join(", ")}; move it to the platform's secret store and rotate it (test fixtures: build fake keys at runtime)` : null;
      });
    },
  },
  {
    id: "public-secret-names",
    description: "No NEXT_PUBLIC_ variable whose name looks secret (SECRET, PASSWORD, PRIVATE, SERVICE_ROLE; KEY or TOKEN unless ANON, PUBLISHABLE, PUBLIC or SITE)",
    run(ctx) {
      const allowed = new Set();
      const envExample = ctx.files.filter((f) => path.posix.basename(f) === ".env.example");
      for (const f of envExample) {
        const lines = (ctx.read(f) ?? "").split(/\r?\n/);
        lines.forEach((line, idx) => {
          const m = /^\s*(?:export\s+)?(NEXT_PUBLIC_[A-Z0-9_]+)\s*=/.exec(line);
          if (m && isWaived(lines, idx, "public-secret-names")) allowed.add(m[1]);
        });
      }
      return scanLines(ctx, "public-secret-names", [...envExample, ...ctx.codeFiles], (line) => {
        const names = [...line.matchAll(/\bNEXT_PUBLIC_[A-Z0-9_]+/g)].map((m) => m[0]);
        const bad = [...new Set(names)].filter((n) => !allowed.has(n) && secretLookingPublicName(n));
        return bad.map((n) => `${n} is sent to the browser but its name looks secret; keep secrets server-side. If the value is public by design, waive it on its .env.example line with a reason`);
      });
    },
  },
  {
    id: "nvmrc",
    description: ".nvmrc exists and names a Node version",
    run(ctx) {
      if (!ctx.pkg) return skip("no package.json");
      if (!ctx.exists(".nvmrc")) return [{ file: ".nvmrc", line: 0, message: "missing: pin the Node major version (check current Node release lines)" }];
      const v = (ctx.read(".nvmrc") ?? "").trim();
      return v ? [] : [{ file: ".nvmrc", line: 1, message: "empty" }];
    },
  },
  {
    id: "lockfile",
    description: "package-lock.json is committed",
    run(ctx) {
      if (!ctx.pkg) return skip("no package.json");
      if (!ctx.exists("package-lock.json")) return [{ file: "package-lock.json", line: 0, message: "missing: run npm install once locally and commit the lockfile (the supported stack uses npm)" }];
      if (ctx.isGit && !ctx.tracked.has("package-lock.json")) return [{ file: "package-lock.json", line: 0, message: "not committed (check .gitignore)" }];
      return [];
    },
  },
  {
    id: "ci-npm-ci",
    description: "Workflows install with npm ci and never run npm install",
    run(ctx) {
      if (!ctx.workflows.length) return noWorkflowsSkip(ctx);
      let hasCi = false;
      const findings = [];
      for (const file of ctx.workflows) {
        const text = ctx.read(file);
        if (text === null) continue;
        const lines = text.split(/\r?\n/);
        for (const { idx, code } of iterWorkflowRunLines(lines)) {
          const clean = stripShellQuotes(code);
          const parts = clean.split(/\s*(?:&&|\|\||;)\s*/);
          let flagged = false;
          for (const part of parts) {
            if (/\bnpm\s+ci\b/.test(part)) hasCi = true;
            const m = /\bnpm\s+(install|i|add|update|up)\b(.*)$/.exec(part);
            if (!flagged && m && !/(?:^|\s)(?:-g|--global)\b/.test(m[2]) && !isWaived(lines, idx, "ci-npm-ci")) {
              findings.push({ file, line: idx + 1, message: `"npm ${m[1]}" can rewrite the lockfile; use npm ci` });
              flagged = true;
            }
          }
        }
      }
      if (ctx.pkg && !hasCi) {
        findings.push({ file: ctx.workflowsDirRel ?? ".github/workflows", line: 0, message: "no workflow runs npm ci" });
      }
      return findings;
    },
  },
  {
    id: "no-pull-request-target",
    description: "No workflow is triggered by pull_request_target",
    run(ctx) {
      if (!ctx.workflows.length) return noWorkflowsSkip(ctx);
      return scanLines(ctx, "no-pull-request-target", ctx.workflows, (raw) =>
        /\bpull_request_target\b/.test(yamlCode(raw)) ? "pull_request_target runs with secrets on untrusted PR code; use pull_request" : null);
    },
  },
  {
    id: "workflow-run-injection",
    description: "No ${{ github.event.* }} or github.head_ref expressions inside run: or script: blocks",
    run(ctx) {
      if (!ctx.workflows.length) return noWorkflowsSkip(ctx);
      const findings = [];
      for (const file of ctx.workflows) {
        const text = ctx.read(file);
        if (text === null) continue;
        const lines = text.split(/\r?\n/);
        for (const { idx, raw } of iterWorkflowRunLines(lines, { keys: ["run", "script"] })) {
          if (/\$\{\{[^}]*\b(?:github\.event\.|github\.head_ref)/.test(raw) && !isWaived(lines, idx, "workflow-run-injection")) {
            findings.push({ file, line: idx + 1, message: "event data interpolated into a script; pass it through env: and use the variable" });
          }
        }
      }
      return findings;
    },
  },
  {
    id: "workflow-permissions",
    description: "Every workflow declares top-level permissions",
    run(ctx) {
      if (!ctx.workflows.length) return noWorkflowsSkip(ctx);
      return ctx.workflows
        .filter((f) => !/^permissions:/m.test(ctx.read(f) ?? ""))
        .map((file) => ({ file, line: 0, message: "no top-level permissions: (use permissions: {} and grant per job)" }));
    },
  },
  {
    id: "workflow-timeouts",
    description: "Every workflow job sets timeout-minutes",
    run(ctx) {
      if (!ctx.workflows.length) return noWorkflowsSkip(ctx);
      const findings = [];
      for (const file of ctx.workflows) {
        const lines = (ctx.read(file) ?? "").split(/\r?\n/);
        const start = lines.findIndex((l) => /^jobs:\s*$/.test(l));
        if (start < 0) continue;
        let jobIndent = -1;
        let job = null;
        const finish = () => {
          if (!job) return;
          if (!job.timeout && !job.reusable && !isWaived(lines, job.line, "workflow-timeouts"))
            findings.push({ file, line: job.line + 1, message: `job "${job.name}" has no timeout-minutes` });
        };
        for (let i = start + 1; i < lines.length; i++) {
          const raw = lines[i];
          if (raw.trim() === "" || /^\s*#/.test(raw)) continue;
          const indent = raw.length - raw.trimStart().length;
          if (indent === 0) break;
          if (jobIndent < 0) jobIndent = indent;
          if (indent === jobIndent) {
            finish();
            const m = /^\s*([A-Za-z0-9_-]+):/.exec(raw);
            job = m ? { name: m[1], line: i, keyIndent: -1, timeout: false, reusable: false } : null;
            continue;
          }
          if (!job) continue;
          if (job.keyIndent < 0) job.keyIndent = indent;
          if (indent === job.keyIndent) {
            if (/^\s*timeout-minutes:/.test(raw)) job.timeout = true;
            if (/^\s*uses:/.test(raw)) job.reusable = true;
          }
        }
        finish();
      }
      return findings;
    },
  },
  {
    id: "eslint-disable-reason",
    description: "Every eslint-disable comment gives a reason after \"--\"",
    run(ctx) {
      return scanLines(ctx, "eslint-disable-reason", ctx.codeFiles, (line) => {
        const m = /(?:\/\/|\/\*)\s*eslint-disable(?:-next-line|-line)?\b(.*)$/.exec(line);
        if (!m) return null;
        const rest = m[1].split("*/")[0];
        return /\s--\s*\S/.test(rest) ? null : 'eslint-disable without a reason: add "-- <why>"';
      });
    },
  },
  {
    id: "no-static-export-on-vercel",
    description: "No output: 'export' in next.config when the project deploys to Vercel",
    run(ctx) {
      const configs = ctx.files.filter((f) => /^next\.config\.[cm]?[jt]s$/.test(f));
      if (!configs.length) return skip("no next.config file");
      if (!stackHasVercel(ctx)) return skip("not on Vercel (no vercel.json, no vercel in state.md stack)");
      return scanLines(ctx, "no-static-export-on-vercel", configs, (line) =>
        !isCommentLine(line) && /\boutput\s*:\s*["'`]export["'`]/.test(line)
          ? "static export disables headers(), redirects() and image optimisation on Vercel; remove it" : null);
    },
  },
  {
    id: "no-focused-tests",
    description: "No focused tests (test.only, it.only, describe.only, test.describe.only)",
    run(ctx) {
      return scanLines(ctx, "no-focused-tests", ctx.codeFiles, (line) =>
        !isCommentLine(line) && /\b(?:describe|it|test|context|suite)(?:\.[A-Za-z]+)*\.only\s*[(.]/.test(line)
          ? "focused test: the rest of the suite does not run" : null);
    },
  },
  {
    id: "server-only-import",
    description: "Modules under server/ (or src/server/) start with import \"server-only\"",
    run(ctx) {
      const files = ctx.codeFiles.filter((f) =>
        /^(?:src\/)?server\//.test(f) && !/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(f) && !f.split("/").includes("__tests__"));
      if (!files.length) return skip("no files under server/ or src/server/");
      return files
        .filter((f) => {
          const text = ctx.read(f) ?? "";
          return !/^\s*import\s+["']server-only["']\s*;?\s*$/m.test(text) && !waivedIds(text).has("server-only-import");
        })
        .map((file) => ({ file, line: 1, message: 'missing import "server-only" (keeps the module out of client bundles)' }));
    },
  },
  {
    id: "build-validates-first",
    description: "When a validate script exists, the build runs it first (build = npm run validate && ...)",
    run(ctx) {
      if (!ctx.pkg || ctx.pkg.__invalid) return skip(ctx.pkg ? "package.json does not parse" : "no package.json");
      const scripts = ctx.pkg.scripts || {};
      if (!scripts.validate) return skip("no validate script");
      const findings = [];
      const startsWithValidate = (s) => /^\s*npm run validate\s*&&/.test(s || "");
      if (!startsWithValidate(scripts.build))
        findings.push({ file: "package.json", line: 0, message: `scripts.build must start with "npm run validate &&" (now: ${JSON.stringify(scripts.build ?? null)})` });
      const vercel = readJson(ctx, "vercel.json");
      const bc = vercel && vercel.buildCommand;
      if (bc && !/^\s*npm run build\s*$/.test(bc) && !startsWithValidate(bc))
        findings.push({ file: "vercel.json", line: 0, message: `buildCommand skips validation (${JSON.stringify(bc)}); use "npm run build"` });
      return findings;
    },
  },
  {
    id: "migrations-not-in-build",
    description: "No database migration or push in build, install or hosting build commands",
    run(ctx) {
      const MIGRATE = /\b(?:db\s+push|supabase\s+(?:db|migration)\b|migrate\s+(?:deploy|up|reset)|prisma\s+migrate|drizzle-kit\s+(?:push|migrate)|knex\s+migrate|npm\s+run\s+[\w:-]*migrat)/;
      const findings = [];
      const scripts = (ctx.pkg && !ctx.pkg.__invalid && ctx.pkg.scripts) || {};
      for (const name of ["build", "prebuild", "postbuild", "vercel-build", "install", "preinstall", "postinstall", "prepare"]) {
        if (scripts[name] && MIGRATE.test(scripts[name]))
          findings.push({ file: "package.json", line: 0, message: `scripts.${name} runs a migration; run migrations from a separate CI job after merge` });
      }
      const vercel = readJson(ctx, "vercel.json");
      for (const key of ["buildCommand", "installCommand"]) {
        if (vercel && typeof vercel[key] === "string" && MIGRATE.test(vercel[key]))
          findings.push({ file: "vercel.json", line: 0, message: `${key} runs a migration; run migrations from a separate CI job after merge` });
      }
      if (!ctx.pkg && !vercel) return skip("no package.json or vercel.json");
      return findings;
    },
  },
  {
    id: "supabase-user-metadata",
    description: "No user_metadata in Supabase migrations (policies must not trust user-editable claims)",
    run(ctx) {
      const files = ctx.files.filter((f) => /^supabase\/migrations\/.+\.sql$/.test(f));
      if (!files.length) return skip("no supabase/migrations/*.sql");
      return scanLines(ctx, "supabase-user-metadata", files, (line) =>
        /\buser_metadata\b/.test(line.replace(/--.*$/, "")) ? "user_metadata is editable by the user; base policies on auth.uid() and server-controlled tables" : null);
    },
  },
  {
    id: "supabase-getsession-server",
    description: "No auth.getSession() in server code (server/, route handlers, middleware or proxy, server components, \"use server\" files)",
    run(ctx) {
      const files = ctx.codeFiles.filter((f) => {
        if (/^(?:src\/)?server\//.test(f)) return true;
        if (/^(?:src\/)?(?:middleware|proxy)\.[cm]?[jt]s$/.test(f)) return true;
        const text = ctx.read(f) ?? "";
        const d = directive(text);
        if (d === "use server") return true;
        if (/^(?:src\/)?app\//.test(f) && d !== "use client") return true;
        return false;
      });
      return scanLines(ctx, "supabase-getsession-server", files, (line) =>
        !isCommentLine(line) && /\.auth\.getSession\s*\(/.test(line)
          ? "getSession() is not verified on the server; verify the user (check current Supabase docs for the method)" : null);
    },
  },
  {
    id: "sql-interpolation",
    description: "No SQL built from template literals with ${} (prepare, query, execute, raw, $queryRawUnsafe)",
    run(ctx) {
      return scanLines(ctx, "sql-interpolation", ctx.codeFiles, (line) =>
        !isCommentLine(line) && /(?:\b(?:prepare|query|execute|raw)|\$(?:query|execute)RawUnsafe)\s*\(\s*`[^`]*\$\{/.test(line)
          ? "value interpolated into SQL; use placeholders and bind parameters" : null);
    },
  },
  {
    id: "playwright-extra-headers",
    description: "No extraHTTPHeaders in Playwright config or e2e files (it sends headers to every origin)",
    run(ctx) {
      const files = ctx.codeFiles.filter((f) => /^playwright\.config\.[cm]?[jt]s$/.test(f) || f.split("/").includes("e2e"));
      if (!files.length) return skip("no Playwright config or e2e/ files");
      return scanLines(ctx, "playwright-extra-headers", files, (line) =>
        !isCommentLine(line) && /\bextraHTTPHeaders\b/.test(line)
          ? "extraHTTPHeaders goes to third-party hosts too; add the bypass header in a route handler for the app's origin only" : null);
    },
  },
  {
    id: "guard-hook",
    description: "Push guard configured via .githooks/pre-push, executable .git/hooks/pre-push, or .claude/settings.json + .claude/hooks/guard-push.sh",
    run(ctx) {
      const hookRoots = [ctx.realRoot];
      if (ctx.gitTop && ctx.gitTop !== ctx.realRoot) hookRoots.push(ctx.gitTop);

      let hasValid = false;
      const findings = [];

      // 1. .githooks/pre-push (root or gitTop)
      for (const r of hookRoots) {
        const p = path.join(r, ".githooks", "pre-push");
        const rel = toDisplayRel(ctx.realRoot, p);
        try {
          const st = fs.statSync(p);
          if (st.isFile()) {
            const content = fs.readFileSync(p, "utf8");
            if (content.trim().length > 0) hasValid = true;
            else findings.push({ file: rel, line: 0, message: "empty pre-push hook" });
          }
        } catch {
          if (r === ctx.realRoot) {
            try {
              if (fs.statSync(path.join(r, ".githooks")).isDirectory()) {
                findings.push({ file: ".githooks/pre-push", line: 0, message: ".githooks/ exists without pre-push hook" });
              }
            } catch {
              // no .githooks dir
            }
          }
        }
      }

      // 2. Executable .git/hooks/pre-push (root or gitTop; ignores pre-push.sample)
      for (const r of hookRoots) {
        const p = path.join(r, ".git", "hooks", "pre-push");
        const rel = toDisplayRel(ctx.realRoot, p);
        try {
          const st = fs.statSync(p);
          if (st.isFile()) {
            const content = fs.readFileSync(p, "utf8");
            if (content.trim().length === 0) {
              findings.push({ file: rel, line: 0, message: "empty pre-push hook" });
            } else if (process.platform !== "win32" && (st.mode & 0o111) === 0) {
              findings.push({ file: rel, line: 0, message: "not executable (run chmod +x .git/hooks/pre-push)" });
            } else {
              hasValid = true;
            }
          }
        } catch {
          // no .git/hooks/pre-push
        }
      }

      // 3. .claude/settings.json + .claude/hooks/guard-push.sh (at root)
      const hasSettings = ctx.exists(".claude/settings.json");
      const hasClaudeHook = ctx.exists(".claude/hooks/guard-push.sh");
      if (hasSettings) {
        const s = readJson(ctx, ".claude/settings.json");
        if (s.__invalid) {
          findings.push({ file: ".claude/settings.json", line: 0, message: "does not parse as JSON" });
        } else {
          const entries = (s.hooks && Array.isArray(s.hooks.PreToolUse) && s.hooks.PreToolUse) || [];
          const wired = entries.some((e) =>
            e && (e.matcher === undefined || e.matcher === "" || e.matcher === "*" || /(^|\|)Bash(\||$)/.test(String(e.matcher))) &&
            Array.isArray(e.hooks) && e.hooks.some((h) => h && h.type === "command" && /guard-push\.sh/.test(String(h.command ?? ""))));
          let hookOk = false;
          if (!hasClaudeHook) {
            findings.push({ file: ".claude/hooks/guard-push.sh", line: 0, message: "missing (copy assets/templates/guard-push.sh.tmpl)" });
          } else {
            try {
              const p = path.resolve(ctx.realRoot, ".claude/hooks/guard-push.sh");
              const st = fs.statSync(p);
              if (st.isFile() && fs.readFileSync(p, "utf8").trim().length > 0) hookOk = true;
              else findings.push({ file: ".claude/hooks/guard-push.sh", line: 0, message: "empty guard-push.sh hook" });
            } catch {
              findings.push({ file: ".claude/hooks/guard-push.sh", line: 0, message: "unreadable guard-push.sh hook" });
            }
          }
          if (!wired) {
            findings.push({ file: ".claude/settings.json", line: 0, message: 'no hooks.PreToolUse entry with matcher "Bash" running .claude/hooks/guard-push.sh' });
          }
          if (wired && hookOk) hasValid = true;
        }
      } else if (hasClaudeHook) {
        findings.push({ file: ".claude/settings.json", line: 0, message: ".claude/hooks/guard-push.sh exists but .claude/settings.json is missing" });
      }

      if (hasValid) return [];
      if (findings.length) return findings;
      return skip("no push guard configured (.githooks/pre-push, executable .git/hooks/pre-push, or .claude/settings.json)");
    },
  },
  {
    id: "env-example-ignored",
    description: ".env.example is not ignored by .gitignore (scaffolds often ignore .env*)",
    run(ctx) {
      if (!ctx.exists(".env.example")) return skip("no .env.example");
      if (!ctx.isGit) return skip("not a git repository");
      if (ctx.tracked.has(".env.example")) return [];
      try {
        git(ctx.root, ["check-ignore", "-q", ".env.example"]);
        return [{ file: ".gitignore", line: 0, message: ".env.example is ignored; add a line !.env.example after the .env* pattern" }];
      } catch {
        return [];
      }
    },
  },
  {
    id: "template-placeholders",
    description: "No unfilled {{…}} template placeholders in docs, config and state files",
    run(ctx) {
      const files = ctx.files.filter((f) => /\.(md|ya?ml|json|sh|toml|example)$/.test(f) || f === ".nvmrc");
      return scanLines(ctx, "template-placeholders", files, (line) =>
        /(?<!\$)\{\{\s*[a-z][a-z0-9 _-]*(?:[,:][^}]*)?\}\}/i.test(line) ? "unfilled template placeholder; replace it with the project's value" : null);
    },
  },
  {
    id: "bundle-secrets",
    description: "No key-shaped strings in client build output (.next/static, out); runs after the build",
    run(ctx) {
      const dirs = [".next/static", "out"].filter((d) => fs.existsSync(path.resolve(ctx.realRoot, d)));
      if (!dirs.length) return skip("no build output (.next/static or out); run after npm run build");
      const files = dirs.flatMap((d) => walkDir(ctx.realRoot, d));
      const findings = [];
      for (const file of files) {
        const text = ctx.read(file);
        if (text === null) continue;
        const hits = secretMatches(text);
        if (hits.length) findings.push({ file, line: 0, message: `client output contains a ${[...new Set(hits)].join(", ")}; find the import or NEXT_PUBLIC_ variable that put it there and rotate the key` });
      }
      return findings;
    },
  },
  {
    id: "env-example-values",
    description: "No real-looking or non-placeholder secret values in .env.example",
    run(ctx) {
      const files = ctx.files.filter((f) => {
        const b = path.posix.basename(f);
        return b === ".env.example" || b.endsWith(".env.example");
      });
      if (!files.length) return skip("no .env.example");
      return scanLines(ctx, "env-example-values", files, (raw) => {
        if (/^\s*(?:#|$)/.test(raw)) return null;
        const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(raw);
        if (!m) return null;
        const key = m[1];
        const val = parseEnvExampleValue(m[2]);
        if (!val) return null;

        // 1. Always flag real secret/token signatures on any key.
        const hits = secretMatches(val);
        if (hits.length) {
          return `${key} contains a real-looking ${[...new Set(hits)].join(", ")} in .env.example; keep variable names empty or use an obvious placeholder (e.g. <your-key>)`;
        }
        if (/^eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}$/.test(val)) {
          return `${key} contains a JWT in .env.example; keep variable names empty or use an obvious placeholder (e.g. <your-token>)`;
        }
        if (
          !isPlaceholderOrSafeValue(val) &&
          /^(?:(?:sk|rk)_test_[A-Za-z0-9]{16,}|whsec_[A-Za-z0-9_-]{16,}|re_[A-Za-z0-9_]{20,}|SG\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|sq0[a-z]{3}-[A-Za-z0-9_-]{16,}|npm_[A-Za-z0-9]{20,}|pypi-[A-Za-z0-9_-]{20,})$/.test(val)
        ) {
          return `${key} contains a provider secret token in .env.example; keep variable names empty or use an obvious placeholder (e.g. <your-key>)`;
        }

        // 2. Connection strings with embedded passwords.
        const conn = /^(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqp|amqps):\/\/[^:/\s@]+:([^@/\s]+)@([^/\s:?#]+)/i.exec(val);
        if (conn) {
          const pass = conn[1];
          const host = conn[2].split(":")[0].toLowerCase();
          if (isPlaceholderOrSafeValue(pass)) return null;
          if (LOCAL_DB_HOSTS.has(host) && LOCAL_DEV_PASSWORDS.test(pass)) return null;
          return `${key} has a connection string with a non-placeholder password in .env.example; use a placeholder (e.g. <password>) or local dev credentials`;
        }

        // 3. Secret-looking keys must be empty or obvious placeholders.
        if (isSecretEnvKey(key) && !isPlaceholderOrSafeValue(val)) {
          return `${key} has a non-placeholder value in .env.example; keep variable names empty or use an obvious placeholder (e.g. <your-key>)`;
        }
        return null;
      });
    },
  },
  {
    id: "no-audit-ignore",
    description: "No npm audit failure suppression (|| true, continue-on-error, --audit-level=none) or audit fix --force in workflows or package.json",
    run(ctx) {
      const hasPkg = Boolean(ctx.pkg && !ctx.pkg.__invalid);
      if (!ctx.workflows.length && !hasPkg) return skip("no workflows or package.json");
      const findings = [];
      const AUDIT_CMD = /\b(?:npm|pnpm|yarn)\s+audit\b/;
      const AUDIT_SUPPRESS = /(?:\|\|\s*(?:true|:|echo\b|exit\s+0\b)|;\s*true\b|--audit-level(?:=|\s+)none\b)/;
      const AUDIT_FORCE = /\b(?:npm|pnpm|yarn)\s+audit\s+fix\b[^\n]*--force\b/;

      for (const file of ctx.workflows) {
        const text = ctx.read(file);
        if (text === null) continue;
        const lines = text.split(/\r?\n/);

        // 1. Command-line suppression or audit fix --force in run: lines.
        const auditRunLines = new Set();
        for (const { idx, code } of iterWorkflowRunLines(lines)) {
          const cmd = stripShellQuotes(code);
          if (!AUDIT_CMD.test(cmd)) continue;
          auditRunLines.add(idx);
          if (AUDIT_SUPPRESS.test(cmd) && !isWaived(lines, idx, "no-audit-ignore")) {
            findings.push({
              file,
              line: idx + 1,
              message: "audit failure is suppressed; remove || true / --audit-level=none and gate on --omit=dev --audit-level=high",
            });
          }
          if (AUDIT_FORCE.test(cmd) && !isWaived(lines, idx, "no-audit-ignore")) {
            findings.push({
              file,
              line: idx + 1,
              message: "audit fix --force can apply breaking major upgrades silently; review upgrades or use overrides",
            });
          }
        }

        // 2. continue-on-error: true on a step or job running audit.
        const jobsStart = lines.findIndex((l) => /^jobs:\s*$/.test(yamlCode(l)));
        if (jobsStart >= 0) {
          let jobIndent = -1;
          let job = null;
          let step = null;
          const finishStep = () => {
            if (!step) return;
            if (step.hasAuditRun && step.continueLine >= 0 && !isWaived(lines, step.continueLine, "no-audit-ignore")) {
              findings.push({
                file,
                line: step.continueLine + 1,
                message: "continue-on-error: true suppresses audit failures; remove it so high/critical runtime advisories block CI",
              });
            }
            step = null;
          };
          const finishJob = () => {
            finishStep();
            if (!job) return;
            if (job.hasAuditRun && job.continueLine >= 0 && !isWaived(lines, job.continueLine, "no-audit-ignore")) {
              findings.push({
                file,
                line: job.continueLine + 1,
                message: "continue-on-error: true on a job running audit suppresses failures; remove it so high/critical runtime advisories block CI",
              });
            }
            job = null;
          };

          for (let i = jobsStart + 1; i < lines.length; i++) {
            const raw = lines[i];
            const clean = yamlCode(raw);
            if (clean.trim() === "") continue;
            const indent = raw.length - raw.trimStart().length;
            if (indent === 0) break;
            if (jobIndent < 0) jobIndent = indent;
            if (indent === jobIndent) {
              finishJob();
              const m = /^\s*([A-Za-z0-9_-]+):/.exec(clean);
              job = m ? { keyIndent: -1, stepsIndent: -1, continueLine: -1, hasAuditRun: false } : null;
              continue;
            }
            if (!job) continue;
            if (job.keyIndent < 0) job.keyIndent = indent;
            if (indent === job.keyIndent) {
              finishStep();
              job.stepsIndent = -1;
              if (/^\s*continue-on-error\s*:\s*true\b/.test(clean)) job.continueLine = i;
              else if (/^\s*steps\s*:\s*$/.test(clean)) job.stepsIndent = indent;
              continue;
            }
            if (job.stepsIndent >= 0 && indent > job.stepsIndent) {
              const dashMatch = /^(\s*)-\s+(.*)$/.exec(clean);
              if (dashMatch && (!step || indent <= step.dashIndent)) {
                finishStep();
                step = { dashIndent: indent, continueLine: -1, hasAuditRun: false };
                if (/^continue-on-error\s*:\s*true\b/.test(dashMatch[2])) step.continueLine = i;
              } else if (step && /^\s*continue-on-error\s*:\s*true\b/.test(clean)) {
                step.continueLine = i;
              }
              if (step && auditRunLines.has(i)) {
                step.hasAuditRun = true;
                job.hasAuditRun = true;
              }
            }
          }
          finishJob();
        }
      }

      if (hasPkg && ctx.pkg.scripts && typeof ctx.pkg.scripts === "object") {
        for (const [name, cmd] of Object.entries(ctx.pkg.scripts)) {
          if (typeof cmd !== "string") continue;
          const clean = stripShellQuotes(cmd);
          if (!AUDIT_CMD.test(clean)) continue;
          if (AUDIT_SUPPRESS.test(clean)) {
            findings.push({
              file: "package.json",
              line: findPackageScriptLine(ctx, name),
              message: `scripts.${name} suppresses audit failures; remove || true / --audit-level=none`,
            });
          }
          if (AUDIT_FORCE.test(clean)) {
            findings.push({
              file: "package.json",
              line: findPackageScriptLine(ctx, name),
              message: `scripts.${name} runs audit fix --force; review upgrades or use overrides`,
            });
          }
        }
      }
      return findings;
    },
  },
  {
    id: "no-legacy-peer-deps",
    description: "No --legacy-peer-deps or legacy-peer-deps=true in .npmrc, package.json scripts, or CI workflows",
    run(ctx) {
      const npmrcFiles = ctx.files.filter((f) => path.posix.basename(f) === ".npmrc");
      const hasPkg = Boolean(ctx.pkg && !ctx.pkg.__invalid);
      if (!npmrcFiles.length && !hasPkg && !ctx.workflows.length) {
        return skip("no .npmrc, package.json, or workflows");
      }
      const findings = [];

      // 1. .npmrc files
      findings.push(
        ...scanLines(ctx, "no-legacy-peer-deps", npmrcFiles, (raw) => {
          if (/^\s*[#;]/.test(raw)) return null;
          const clean = raw.replace(/\s+#.*$/, "");
          return /^\s*legacy-peer-deps\s*=\s*true\b/i.test(clean)
            ? "legacy-peer-deps=true hides peer dependency conflicts; resolve companion package versions instead"
            : null;
        }),
      );

      // 2. package.json scripts
      const SCRIPT_LEGACY = /(?:--legacy-peer-deps\b|\bnpm_config_legacy_peer_deps\s*=\s*["']?(?:true|1)["']?\b)/i;
      if (hasPkg && ctx.pkg.scripts && typeof ctx.pkg.scripts === "object") {
        for (const [name, cmd] of Object.entries(ctx.pkg.scripts)) {
          if (typeof cmd !== "string") continue;
          if (SCRIPT_LEGACY.test(stripShellQuotes(cmd))) {
            findings.push({
              file: "package.json",
              line: findPackageScriptLine(ctx, name),
              message: `scripts.${name} uses legacy-peer-deps; resolve peer dependency conflicts instead`,
            });
          }
        }
      }

      // 3. CI workflows (run: lines and env: lines)
      const RUN_LEGACY = /(?:--legacy-peer-deps\b|\blegacy-peer-deps\s*=\s*true\b|\bnpm_config_legacy_peer_deps\s*=\s*["']?(?:true|1)["']?\b)/i;
      const ENV_LEGACY = /^\s*NPM_CONFIG_LEGACY_PEER_DEPS\s*:\s*["']?(?:true|1)["']?\s*$/i;
      for (const file of ctx.workflows) {
        const text = ctx.read(file);
        if (text === null) continue;
        const lines = text.split(/\r?\n/);
        const flaggedLines = new Set();
        for (const { idx, code } of iterWorkflowRunLines(lines)) {
          if (RUN_LEGACY.test(stripShellQuotes(code)) && !isWaived(lines, idx, "no-legacy-peer-deps")) {
            flaggedLines.add(idx);
            findings.push({
              file,
              line: idx + 1,
              message: "legacy-peer-deps hides peer dependency conflicts; resolve companion package versions instead",
            });
          }
        }
        lines.forEach((raw, idx) => {
          if (flaggedLines.has(idx)) return;
          if (ENV_LEGACY.test(yamlCode(raw)) && !isWaived(lines, idx, "no-legacy-peer-deps")) {
            findings.push({
              file,
              line: idx + 1,
              message: "NPM_CONFIG_LEGACY_PEER_DEPS hides peer dependency conflicts; resolve companion package versions instead",
            });
          }
        });
      }
      return findings;
    },
  },
  {
    id: "no-playwright-networkidle",
    description: "No networkidle waits (waitForLoadState('networkidle'), waitUntil: 'networkidle') in Playwright e2e tests",
    run(ctx) {
      const HAS_PW_IMPORT = /^\s*(?:import\b[^\n]*from\s+["']@playwright\/test["']|(?:const|let|var)\b[^\n]*require\s*\(\s*["']@playwright\/test["']\s*\))/m;
      const HAS_NODE_TEST_IMPORT = /^\s*import\b[^\n]*from\s+["']node:test["']/m;
      const files = ctx.codeFiles.filter((f) => {
        if (/^playwright\.config\.[cm]?[jt]s$/.test(f)) return true;
        const text = ctx.read(f) ?? "";
        const hasPw = HAS_PW_IMPORT.test(text);
        if (HAS_NODE_TEST_IMPORT.test(text) && !hasPw) return false;
        if (f.split("/").includes("e2e")) return true;
        if (/\.(?:spec|e2e)\.[cm]?[jt]sx?$/.test(f)) return true;
        if (f.split("/").includes("tests")) return hasPw;
        return false;
      });
      if (!files.length) return skip("no Playwright config or e2e/spec files");
      return scanLines(ctx, "no-playwright-networkidle", files, (raw, idx, lines) => {
        if (isCommentLine(raw)) return null;
        const code = stripJsLineComment(raw);
        const hit =
          /\bwaitForLoadState\s*\(\s*["'`]networkidle["'`]/.test(code) ||
          /\bwaitUntil\s*:\s*["'`]networkidle["'`]/.test(code) ||
          (idx > 0 &&
            !isCommentLine(lines[idx - 1]) &&
            /\bwaitForLoadState\s*\(\s*$/.test(stripJsLineComment(lines[idx - 1])) &&
            /^\s*["'`]networkidle["'`]/.test(code));
        return hit
          ? 'avoid "networkidle" in Playwright tests (flaky with streaming, polling, or analytics); wait for a visible landmark or web-first assertion instead'
          : null;
      });
    },
  },
];

// ---------------------------------------------------------------- CLI ----

function parseArgs(argv) {
  const opts = {};
  const valueFlags = new Map([
    ["--only", "only"],
    ["--skip", "skip"],
    ["--root", "root"],
    ["--workflows-dir", "workflowsDir"],
  ]);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") opts.help = true;
    else if (a === "--list") opts.list = true;
    else if (a === "--json") opts.json = true;
    else if (valueFlags.has(a)) {
      const v = argv[++i];
      if (v === undefined || v === "" || v.startsWith("--")) throw new Error(`${a} needs a value`);
      opts[valueFlags.get(a)] = v;
    } else if (a.startsWith("--") && a.includes("=")) {
      const eq = a.indexOf("=");
      const flag = a.slice(0, eq);
      const val = a.slice(eq + 1);
      if (!valueFlags.has(flag)) throw new Error(`unknown argument ${a}`);
      if (!val) throw new Error(`${flag} needs a value`);
      opts[valueFlags.get(flag)] = val;
    } else {
      throw new Error(`unknown argument ${a}`);
    }
  }
  return opts;
}

function idList(v) {
  if (!v) return null;
  const ids = v.split(",").map((s) => s.trim()).filter(Boolean);
  for (const id of ids) if (!CHECKS.some((c) => c.id === id)) throw new Error(`unknown check id "${id}" (see --list)`);
  return ids;
}

export const CHECK_IDS = CHECKS.map((c) => c.id);
export function listChecks() {
  return CHECKS.map(({ id, description }) => ({ id, description }));
}

export function runChecks(root, { only = null, skipIds = null, workflowsDir = null } = {}) {
  const ctx = makeContext(root, { workflowsDir });
  const results = [];
  for (const c of CHECKS) {
    if (only && !only.includes(c.id)) continue;
    if (skipIds && skipIds.includes(c.id)) continue;
    let r;
    try {
      r = c.run(ctx);
    } catch (e) {
      r = [{ file: null, line: 0, message: `check crashed: ${e.message}` }];
    }
    if (r && r.skip) results.push({ id: c.id, description: c.description, status: "skip", reason: r.skip, findings: [] });
    else results.push({ id: c.id, description: c.description, status: r.length ? "fail" : "pass", findings: r });
  }
  return {
    ok: results.every((r) => r.status !== "fail"),
    root: ctx.root,
    git: ctx.isGit,
    workflowsDir: ctx.workflowsDirRel,
    checks: results,
  };
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
      process.stdout.write(`${HELP}\n`);
      return 0;
    }
    if (opts.list) {
      if (opts.json) process.stdout.write(`${JSON.stringify(listChecks(), null, 2)}\n`);
      else for (const c of CHECKS) console.log(`${c.id.padEnd(28)} ${c.description}`);
      return 0;
    }
    const root = path.resolve(opts.root ?? ".");
    if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error(`root is not a directory: ${root}`);
    let workflowsDir = null;
    if (opts.workflowsDir !== undefined) {
      workflowsDir = path.resolve(opts.workflowsDir);
      if (!fs.existsSync(workflowsDir) || !fs.statSync(workflowsDir).isDirectory()) {
        throw new Error(`workflows-dir is not a directory: ${workflowsDir}`);
      }
    }
    const report = runChecks(root, { only: idList(opts.only), skipIds: idList(opts.skip), workflowsDir });
    if (opts.json) {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    } else {
      for (const r of report.checks) {
        const tag = r.status.toUpperCase().padEnd(4);
        console.log(`${tag} ${r.id}${r.status === "skip" ? ` (${r.reason})` : ""}`);
        for (const f of r.findings) console.log(`     ${f.file ?? ""}${f.line ? `:${f.line}` : ""}: ${f.message}`);
      }
      const n = (s) => report.checks.filter((r) => r.status === s).length;
      console.log(`wc-check: ${n("pass")} passed, ${n("fail")} failed, ${n("skip")} skipped${report.git ? "" : " (not a git repository: scanned every file)"}`);
      if (!report.ok) console.log("Fix the findings, or waive a line with a reasoned wc-check-ignore comment (see --help).");
    }
    return report.ok ? 0 : 1;
  } catch (e) {
    console.error(`wc-check: ${e.message}\nRun with --help for usage.`);
    return 2;
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = main();
}
