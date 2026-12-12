#!/usr/bin/env node
// guard-push-core.mjs: shared, zero-dependency push guard for web-coding.
// Used by both the Claude Code PreToolUse hook (assets/templates/guard-push.sh.tmpl)
// and the agent-neutral Git pre-push hook (assets/templates/githooks/pre-push.tmpl).
// Node >= 20, standard library only.

import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

export const DEFAULT_PROTECTED_BRANCHES = Object.freeze(["main", "master"]);

const HELP = `Usage: guard-push-core.mjs [mode]

Modes:
  --claude-hook              Read Claude Code PreToolUse JSON on stdin.
                             Exit 2 with reason on stderr if blocked, 0 if allowed.
  --pre-push [remote] [url]  Read Git pre-push ref lines on stdin.
                             Exit 1 with guidance on stderr if blocked, 0 if allowed.
  -h, --help                 Show this help.

Environment:
  WC_GUARD_PROTECTED / WC_PROTECTED_BRANCHES
                             Space-separated protected branch names (default: "main master").`;

export function parseProtectedBranches(raw) {
  if (raw instanceof Set) {
    const items = [...raw].map((s) => String(s).trim()).filter(Boolean);
    return new Set(items.length ? items : DEFAULT_PROTECTED_BRANCHES);
  }
  if (Array.isArray(raw)) {
    const items = raw.map((s) => String(s).trim()).filter(Boolean);
    return new Set(items.length ? items : DEFAULT_PROTECTED_BRANCHES);
  }
  if (typeof raw === "string") {
    const items = raw.split(/\s+/).filter(Boolean);
    return new Set(items.length ? items : DEFAULT_PROTECTED_BRANCHES);
  }
  return new Set(DEFAULT_PROTECTED_BRANCHES);
}

// ---------- shell lexer: words and separators, with nested command strings ----------
// Token: {t:"w", v, dyn, q} word; {t:"sep"}; {t:"("} / {t:")"} subshell; nested strings are
// returned separately and analysed on their own.
export function lexShellCommand(src) {
  const toks = [];
  const nested = [];
  let i = 0;
  let w = null; // {v, dyn, quoted}
  const heredocs = [];
  const push = () => {
    if (w) {
      toks.push({ t: "w", v: w.v, dyn: w.dyn, q: w.quoted });
      w = null;
    }
  };
  const cur = () => w || (w = { v: "", dyn: false, quoted: false });
  const capture = (open, close, from) => {
    // from points after the opening char; returns [inner, indexAfterClose]
    let depth = 1;
    let j = from;
    let q = null;
    while (j < src.length) {
      const c = src[j];
      if (q) {
        if (c === "\\" && q === '"') j++;
        else if (c === q) q = null;
      } else if (c === "'" || c === '"') q = c;
      else if (c === "\\") j++;
      else if (c === open) depth++;
      else if (c === close && --depth === 0) return [src.slice(from, j), j + 1];
      j++;
    }
    return [src.slice(from), src.length];
  };
  const dollar = () => {
    // at src[i] === "$"
    const n = src[i + 1];
    if (n === "(" && src[i + 2] === "(") {
      const [, e] = capture("(", ")", i + 2);
      i = e + (src[e] === ")" ? 1 : 0);
      cur().dyn = true;
      return;
    }
    if (n === "(") {
      const [inner, e] = capture("(", ")", i + 2);
      nested.push(inner);
      i = e;
      cur().dyn = true;
      return;
    }
    if (n === "{") {
      const [, e] = capture("{", "}", i + 2);
      i = e;
      cur().dyn = true;
      return;
    }
    if (n && /[A-Za-z0-9_@*#?$!-]/.test(n)) {
      i += 2;
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) i++;
      cur().dyn = true;
      return;
    }
    cur().v += "$";
    i++;
  };
  const backtick = () => {
    let j = i + 1;
    let s = "";
    while (j < src.length && src[j] !== "`") {
      if (src[j] === "\\") {
        s += src[j + 1] || "";
        j += 2;
      } else {
        s += src[j++];
      }
    }
    nested.push(s);
    i = j + 1;
    cur().dyn = true;
  };
  while (i < src.length) {
    const c = src[i];
    if (c === "\n") {
      push();
      toks.push({ t: "sep" });
      i++;
      while (heredocs.length) {
        const { delim, strip } = heredocs.shift();
        while (i < src.length) {
          let e = src.indexOf("\n", i);
          if (e < 0) e = src.length;
          const line = src.slice(i, e);
          i = e + 1;
          if ((strip ? line.replace(/^\t+/, "") : line) === delim) break;
        }
      }
      continue;
    }
    if (c === " " || c === "\t") {
      push();
      i++;
      continue;
    }
    if (c === "\\") {
      if (src[i + 1] === "\n") {
        i += 2;
        continue;
      }
      cur().v += src[i + 1] || "";
      i += 2;
      continue;
    }
    if (c === "'") {
      const e = src.indexOf("'", i + 1);
      const end = e < 0 ? src.length : e;
      cur().v += src.slice(i + 1, end);
      w.quoted = true;
      i = end + 1;
      continue;
    }
    if (c === '"') {
      cur().quoted = true;
      i++;
      while (i < src.length && src[i] !== '"') {
        if (src[i] === "\\" && /["\\$`\n]/.test(src[i + 1] || "")) {
          if (src[i + 1] !== "\n") w.v += src[i + 1];
          i += 2;
        } else if (src[i] === "$") dollar();
        else if (src[i] === "`") backtick();
        else w.v += src[i++];
      }
      i++;
      continue;
    }
    if (c === "$") {
      dollar();
      continue;
    }
    if (c === "`") {
      backtick();
      continue;
    }
    if (c === "#" && !w) {
      while (i < src.length && src[i] !== "\n") i++;
      continue;
    }
    if ((c === "<" || c === ">") && src[i + 1] === "(") {
      push();
      const [inner, e] = capture("(", ")", i + 2);
      nested.push(inner);
      i = e;
      continue;
    }
    if (c === "<" || c === ">" || (c === "&" && src[i + 1] === ">")) {
      if (w && /^\d+$/.test(w.v) && !w.quoted && !w.dyn) w = null;
      else push();
      if (c === "<" && src.startsWith("<<<", i)) {
        i += 3;
        skipWord();
        continue;
      }
      if (c === "<" && src[i + 1] === "<") {
        i += 2;
        let strip = false;
        if (src[i] === "-") {
          strip = true;
          i++;
        }
        while (src[i] === " " || src[i] === "\t") i++;
        let d = "";
        while (i < src.length && !/[\s;&|<>()]/.test(src[i])) {
          if (!"'\"\\".includes(src[i])) d += src[i];
          i++;
        }
        heredocs.push({ delim: d, strip });
        continue;
      }
      i++;
      while (src[i] === ">" || src[i] === "&" || src[i] === "|") i++;
      if (/^\d|-/.test(src[i] || "") && src[i - 1] === "&") {
        while (i < src.length && /[\d-]/.test(src[i])) i++;
        continue;
      }
      skipWord();
      continue;
    }
    if (c === ";" || c === "&" || c === "|") {
      push();
      toks.push({ t: "sep" });
      i++;
      while (src[i] === "&" || src[i] === "|" || src[i] === ";") i++;
      continue;
    }
    if (c === "(" || c === ")") {
      push();
      toks.push({ t: c });
      i++;
      continue;
    }
    cur().v += c;
    i++;
  }
  push();
  return { toks, nested };

  function skipWord() {
    while (src[i] === " " || src[i] === "\t") i++;
    const save = w;
    w = null;
    while (i < src.length && !/[\s;&|<>()]/.test(src[i])) {
      if (src[i] === "'") {
        const e = src.indexOf("'", i + 1);
        i = e < 0 ? src.length : e + 1;
      } else if (src[i] === '"') {
        i++;
        while (i < src.length && src[i] !== '"') {
          if (src[i] === "\\") i++;
          i++;
        }
        i++;
      } else {
        i++;
      }
    }
    w = save;
  }
}

// ---------- helpers ----------
const GIT_SENSITIVE_ENV_RE = /^GIT_(DIR|COMMON_DIR|WORK_TREE|CONFIG|CONFIG_GLOBAL|CONFIG_SYSTEM|CONFIG_NOSYSTEM|CONFIG_PARAMETERS|CONFIG_COUNT|CONFIG_KEY_\d+|CONFIG_VALUE_\d+|NAMESPACE)$/;

function isLongPrefix(name, full, minLen) {
  return name.length >= minLen && full.startsWith(name);
}

function normalizeSlashes(ref) {
  return ref.replace(/\/+/g, "/");
}

function branchOfRef(ref) {
  // Destination ref -> branch name, or null when it is not a branch (tags, notes).
  const r = normalizeSlashes(ref);
  if (r.startsWith("refs/heads/")) return r.slice(11);
  if (r.startsWith("refs/")) return null;
  if (r.startsWith("heads/")) return r.slice(6);
  return r;
}

function globHitsProtected(pattern, protectedSet) {
  const norm = normalizeSlashes(pattern);
  if (!norm.includes("*")) return false;
  const re = new RegExp(
    "^" + norm.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$",
  );
  for (const b of protectedSet) {
    if (re.test(`refs/heads/${b}`) || re.test(b) || re.test(`heads/${b}`)) return true;
  }
  return false;
}

function resolveDir(base, d) {
  if (d === "~" || d.startsWith("~/")) return path.join(os.homedir(), d.slice(1));
  if (path.isAbsolute(d)) return path.resolve(d);
  if (!base) return null;
  return path.resolve(base, d);
}

function gitOut(ctx, args) {
  if (ctx.gitDirDyn || ctx.configDyn || ctx.envGitUnknown) return null;
  const effectiveGitDir = ctx.gitDir || (ctx.env && ctx.env.GIT_DIR) || null;
  const hasAbsGitDir = Boolean(effectiveGitDir && path.isAbsolute(effectiveGitDir));
  if (!ctx.dir && !hasAbsGitDir) return null;
  const argv = [];
  if (ctx.dir) argv.push("-C", ctx.dir);
  if (ctx.bare) argv.push("--bare");
  if (ctx.gitDir) argv.push("--git-dir", ctx.gitDir);
  if (ctx.workTree) argv.push("--work-tree", ctx.workTree);
  if (ctx.namespace) argv.push("--namespace", ctx.namespace);
  for (const kv of ctx.config) argv.push("-c", kv);
  for (const ce of ctx.configEnv) argv.push(`--config-env=${ce}`);
  argv.push(...args);
  try {
    return execFileSync("git", argv, {
      encoding: "utf8",
      env: ctx.env,
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 5000,
    }).trim();
  } catch {
    return null;
  }
}

function currentBranch(ctx) {
  return gitOut(ctx, ["symbolic-ref", "--short", "-q", "HEAD"]) || null;
}

function isConfiguredRemoteOrUrl(ctx, name) {
  if (!name) return false;
  if (name.includes("://") || name.includes("@") || name.includes(":") || name.includes("/") || name.startsWith(".")) {
    return true;
  }
  const remotes = (gitOut(ctx, ["remote"]) || "").split(/\r?\n/).filter(Boolean);
  return remotes.includes(name);
}

function parseConfigEntries(configList) {
  const entries = [];
  for (const raw of configList) {
    const eq = raw.indexOf("=");
    if (eq < 0) entries.push({ key: raw.toLowerCase(), value: "true" });
    else entries.push({ key: raw.slice(0, eq).toLowerCase(), value: raw.slice(eq + 1) });
  }
  return entries;
}

// ---------- command evaluation ----------
export function evaluateGitCommand(command, options = {}) {
  const protectedSet = parseProtectedBranches(options.protectedBranches);
  const startDir = options.cwd || process.cwd();
  const baseEnv = options.env || process.env;
  const reasons = [];

  if (typeof command !== "string" || !command.trim()) {
    return { blocked: false, reasons };
  }

  const block = (why, words) => {
    reasons.push(`${why} [${words.join(" ").slice(0, 120)}]`);
  };

  function analyse(src, dir, depth, envState, dynSource) {
    if (depth > 6) return;
    const { toks, nested } = lexShellCommand(src);
    for (const n of nested) {
      analyse(n, dir, depth + 1, { vars: { ...envState.vars }, gitUnknown: envState.gitUnknown }, dynSource);
    }
    const dirs = [dir];
    const envStack = [{ vars: { ...envState.vars }, gitUnknown: envState.gitUnknown }];
    let words = [];
    const flush = () => {
      if (words.length) simple(words);
      words = [];
    };
    for (const t of toks) {
      if (t.t === "w") {
        words.push(t);
        continue;
      }
      flush();
      if (t.t === "(") {
        dirs.push(dirs[dirs.length - 1]);
        const top = envStack[envStack.length - 1];
        envStack.push({ vars: { ...top.vars }, gitUnknown: top.gitUnknown });
      } else if (t.t === ")" && dirs.length > 1) {
        dirs.pop();
        envStack.pop();
      }
    }
    flush();

    function applyAssignment(target, token) {
      const eq = token.v.indexOf("=");
      if (eq < 1) return false;
      const key = token.v.slice(0, eq);
      const val = token.v.slice(eq + 1);
      if (GIT_SENSITIVE_ENV_RE.test(key)) {
        if (token.dyn) target.gitUnknown = true;
        else target.vars[key] = val;
      } else if (!token.dyn) {
        target.vars[key] = val;
      }
      return true;
    }

    function simple(ws) {
      let k = 0;
      const KEYWORDS = new Set(["if", "then", "else", "elif", "do", "while", "until", "!", "{", "}", "time", "fi", "done"]);
      const frameEnv = envStack[envStack.length - 1];
      const cmdEnvState = { vars: { ...frameEnv.vars }, gitUnknown: frameEnv.gitUnknown };
      let cmdDir = dirs[dirs.length - 1];

      while (k < ws.length) {
        if (KEYWORDS.has(ws[k].v) && !ws[k].q) {
          k++;
          continue;
        }
        if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(ws[k].v) && !ws[k].q) {
          applyAssignment(cmdEnvState, ws[k]);
          k++;
          continue;
        }
        break;
      }

      // wrappers
      for (;;) {
        const v = ws[k] && ws[k].v;
        if (v === undefined) return;
        const base = path.basename(v);
        if (["command", "builtin", "exec", "nohup", "nice", "stdbuf", "chronic", "unbuffer"].includes(base)) {
          k++;
          while (ws[k] && ws[k].v.startsWith("-")) {
            if (["-n", "-o", "-e", "-i"].includes(ws[k].v) && base !== "command") k++;
            k++;
          }
          continue;
        }
        if (base === "sudo" || base === "doas") {
          k++;
          while (ws[k] && ws[k].v.startsWith("-")) {
            if (["-u", "-g", "-C", "-D"].includes(ws[k].v)) k++;
            k++;
          }
          continue;
        }
        if (base === "env") {
          k++;
          while (ws[k]) {
            const tv = ws[k].v;
            if (tv === "--") {
              k++;
              break;
            }
            if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tv)) {
              applyAssignment(cmdEnvState, ws[k]);
              k++;
              continue;
            }
            if (!tv.startsWith("-") || tv === "-") break;
            if (tv === "-u" || tv === "--unset") {
              const nameTok = ws[k + 1];
              if (nameTok) delete cmdEnvState.vars[nameTok.v];
              k += 2;
              continue;
            }
            if (tv.startsWith("--unset=")) {
              delete cmdEnvState.vars[tv.slice("--unset=".length)];
              k++;
              continue;
            }
            if (tv === "-C" || tv === "--chdir") {
              const dirTok = ws[k + 1];
              cmdDir = !dirTok || dirTok.dyn ? null : resolveDir(cmdDir, dirTok.v);
              k += 2;
              continue;
            }
            if (tv.startsWith("-C") && tv.length > 2) {
              cmdDir = ws[k].dyn ? null : resolveDir(cmdDir, tv.slice(2));
              k++;
              continue;
            }
            if (tv.startsWith("--chdir=")) {
              cmdDir = ws[k].dyn ? null : resolveDir(cmdDir, tv.slice("--chdir=".length));
              k++;
              continue;
            }
            if (tv === "-S" || tv === "--split-string") {
              const strTok = ws[k + 1];
              if (strTok) {
                const rest = ws.slice(k + 2).map((x) => x.v).join(" ");
                const combined = rest ? `${strTok.v} ${rest}` : strTok.v;
                analyse(combined, cmdDir, depth + 1, cmdEnvState, dynSource || Boolean(strTok.dyn));
              }
              return;
            }
            if (tv.startsWith("--split-string=")) {
              const inner = tv.slice("--split-string=".length);
              const rest = ws.slice(k + 1).map((x) => x.v).join(" ");
              const combined = rest ? `${inner} ${rest}` : inner;
              analyse(combined, cmdDir, depth + 1, cmdEnvState, dynSource || Boolean(ws[k].dyn));
              return;
            }
            k++;
          }
          continue;
        }
        if (base === "timeout") {
          k++;
          while (ws[k] && ws[k].v.startsWith("-")) {
            if (["-s", "-k", "--signal", "--kill-after"].includes(ws[k].v)) k++;
            k++;
          }
          k++;
          continue;
        }
        if (base === "xargs") {
          k++;
          while (ws[k] && ws[k].v.startsWith("-")) {
            if (["-I", "-n", "-P", "-L", "-d", "-E", "-s"].includes(ws[k].v)) k++;
            k++;
          }
          if (ws[k]) ws.push({ v: "$XARGS", dyn: true });
          continue;
        }
        break;
      }

      const head = path.basename(ws[k].v);
      const args = ws.slice(k + 1);

      if (head === "export") {
        for (const a of args) {
          if (a.v.startsWith("-")) continue;
          if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(a.v)) {
            applyAssignment(frameEnv, a);
          }
        }
        return;
      }
      if (head === "unset") {
        for (const a of args) {
          if (a.v.startsWith("-")) continue;
          delete frameEnv.vars[a.v];
        }
        return;
      }
      if (head === "cd" || head === "pushd") {
        const target = args.find((a) => !a.v.startsWith("-") || a.v === "-");
        if (!target) dirs[dirs.length - 1] = os.homedir();
        else if (target.dyn || target.v === "-") dirs[dirs.length - 1] = null;
        else dirs[dirs.length - 1] = resolveDir(cmdDir, target.v);
        return;
      }
      if (["bash", "sh", "zsh", "dash", "ksh"].includes(head)) {
        const ci = args.findIndex((a) => /^-[a-z]*c[a-z]*$/.test(a.v));
        if (ci >= 0 && args[ci + 1]) {
          analyse(args[ci + 1].v, cmdDir, depth + 1, cmdEnvState, dynSource || Boolean(args[ci + 1].dyn));
        }
        return;
      }
      if (head === "eval") {
        const anyDyn = args.some((a) => a.dyn);
        analyse(args.map((a) => a.v).join(" "), cmdDir, depth + 1, cmdEnvState, dynSource || anyDyn);
        return;
      }
      if (head === "git") {
        gitCommand(args, cmdDir, cmdEnvState, dynSource);
      }
    }
  }

  function gitCommand(args, dir, envState, dynSource) {
    let k = 0;
    let d = dir;
    const config = [];
    const configEnv = [];
    let configDyn = false;
    let gitDir = null;
    let gitDirDyn = false;
    let workTree = null;
    let namespace = null;
    let bare = false;

    while (k < args.length && args[k].v.startsWith("-")) {
      const tok = args[k];
      const a = tok.v;
      if (a === "-C") {
        const t = args[k + 1];
        d = !t || t.dyn ? null : resolveDir(d, t.v);
        k += 2;
        continue;
      }
      if (a.startsWith("-C") && a.length > 2) {
        d = tok.dyn ? null : resolveDir(d, a.slice(2));
        k++;
        continue;
      }
      if (a === "-c") {
        const t = args[k + 1];
        if (!t || t.dyn) configDyn = true;
        else config.push(t.v);
        k += 2;
        continue;
      }
      if (a.startsWith("-c") && a.length > 2) {
        if (tok.dyn) configDyn = true;
        else config.push(a.slice(2));
        k++;
        continue;
      }
      if (a === "--git-dir") {
        const t = args[k + 1];
        if (!t || t.dyn) gitDirDyn = true;
        else gitDir = t.v;
        k += 2;
        continue;
      }
      if (a.startsWith("--git-dir=")) {
        if (tok.dyn) gitDirDyn = true;
        else gitDir = a.slice("--git-dir=".length);
        k++;
        continue;
      }
      if (a === "--work-tree") {
        const t = args[k + 1];
        if (!t || t.dyn) gitDirDyn = true;
        else workTree = t.v;
        k += 2;
        continue;
      }
      if (a.startsWith("--work-tree=")) {
        if (tok.dyn) gitDirDyn = true;
        else workTree = a.slice("--work-tree=".length);
        k++;
        continue;
      }
      if (a === "--namespace") {
        const t = args[k + 1];
        if (t && !t.dyn) namespace = t.v;
        k += 2;
        continue;
      }
      if (a.startsWith("--namespace=")) {
        if (!tok.dyn) namespace = a.slice("--namespace=".length);
        k++;
        continue;
      }
      if (a === "--config-env") {
        const t = args[k + 1];
        if (!t || t.dyn) configDyn = true;
        else configEnv.push(t.v);
        k += 2;
        continue;
      }
      if (a.startsWith("--config-env=")) {
        if (tok.dyn) configDyn = true;
        else configEnv.push(a.slice("--config-env=".length));
        k++;
        continue;
      }
      if (a === "--bare") {
        bare = true;
        k++;
        continue;
      }
      if (["--exec-path", "--super-prefix", "--list-cmds"].includes(a)) {
        k += 2;
        continue;
      }
      k++;
    }

    const sub = args[k];
    if (!sub || sub.v !== "push") return;

    const ctx = {
      dir: d,
      bare,
      gitDir,
      gitDirDyn,
      workTree,
      namespace,
      config,
      configEnv,
      configDyn,
      envGitUnknown: envState.gitUnknown,
      env: { ...baseEnv, ...envState.vars },
      dynSource,
    };
    gitPush(args.slice(k + 1), ctx, ["git", ...args.map((x) => x.v)]);
  }

  function gitPush(args, ctx, shown) {
    if (ctx.dynSource) {
      return block(
        "push command inside a dynamically interpolated shell string cannot be checked; write the branch name literally",
        shown,
      );
    }

    const pos = [];
    let force = false;
    let del = false;
    let mirror = false;
    let all = false;
    let prune = false;
    let endOpts = false;
    let repoOpt = null;
    let repoOptDyn = false;

    for (let k = 0; k < args.length; k++) {
      const a = args[k];
      const v = a.v;
      if (!endOpts && v === "--") {
        endOpts = true;
        continue;
      }
      if (!endOpts && v.startsWith("--")) {
        const eq = v.indexOf("=");
        const name = eq >= 0 ? v.slice(0, eq) : v;
        if (name === "--no-repo") {
          repoOpt = null;
          repoOptDyn = false;
        } else if (name.startsWith("--force")) {
          force = true;
        } else if (isLongPrefix(name, "--mirror", 3)) {
          mirror = true;
        } else if (isLongPrefix(name, "--all", 4) || isLongPrefix(name, "--branches", 3)) {
          all = true;
        } else if (isLongPrefix(name, "--prune", 5)) {
          prune = true;
        } else if (isLongPrefix(name, "--delete", 4)) {
          del = true;
        } else if (isLongPrefix(name, "--repo", 5)) {
          if (eq >= 0) {
            repoOpt = v.slice(eq + 1);
            repoOptDyn = Boolean(a.dyn);
          } else {
            const val = args[++k];
            repoOpt = val ? val.v : "";
            repoOptDyn = !val || Boolean(val.dyn);
          }
        } else if (
          eq < 0 &&
          (isLongPrefix(name, "--receive-pack", 6) ||
            isLongPrefix(name, "--exec", 4) ||
            isLongPrefix(name, "--push-option", 4))
        ) {
          k++;
        }
        continue;
      }
      if (!endOpts && v.startsWith("-") && v.length > 1) {
        for (let j = 1; j < v.length; j++) {
          const f = v[j];
          if (f === "f") force = true;
          else if (f === "d") del = true;
          else if (f === "o") {
            if (j === v.length - 1) k++;
            break;
          }
        }
        continue;
      }
      pos.push(a);
    }

    if (force) return block("force-push is not allowed", shown);
    if (mirror) return block("--mirror overwrites every remote branch, including main", shown);
    if (all) return block("--all/--branches pushes every local branch, including main", shown);
    if (prune) return block("--prune can delete remote branches, including main", shown);
    if (repoOptDyn) {
      return block("--repo contains a variable or command substitution and cannot be checked; write the remote literally", shown);
    }
    if (pos.some((p) => p.dyn)) {
      return block(
        "the push target contains a variable or command substitution and cannot be checked; write the branch name literally",
        shown,
      );
    }

    const branch = currentBranch(ctx);
    const isProt = (b) => b !== null && protectedSet.has(b);

    const stripTagKeyword = (rawSpecs) => {
      const cleaned = [];
      for (let k = 0; k < rawSpecs.length; k++) {
        if (rawSpecs[k] === "tag") {
          k++;
          continue;
        }
        cleaned.push(rawSpecs[k]);
      }
      return cleaned;
    };

    const checkBarePush = (remote) => {
      if (del) return; // git refuses --delete without refs
      const parsedCfg = parseConfigEntries(ctx.config);
      let cfgPushDefault = null;
      for (const entry of parsedCfg) {
        if (entry.key === "push.default") cfgPushDefault = entry.value;
      }
      const gitPushDefault = gitOut(ctx, ["config", "--get", "push.default"]);
      const pushDefault = gitPushDefault ?? cfgPushDefault;
      if (pushDefault === "matching") {
        return block("push.default=matching pushes main too; push one branch explicitly", shown);
      }

      const r =
        remote ||
        (branch && gitOut(ctx, ["config", "--get", `branch.${branch}.pushRemote`])) ||
        gitOut(ctx, ["config", "--get", "remote.pushDefault"]) ||
        (branch && gitOut(ctx, ["config", "--get", `branch.${branch}.remote`])) ||
        "origin";

      const gitConfigured = (gitOut(ctx, ["config", "--get-all", `remote.${r}.push`]) || "")
        .split(/\r?\n/)
        .filter(Boolean);
      const inlineConfigured = parsedCfg
        .filter((e) => e.key === `remote.${r.toLowerCase()}.push`)
        .map((e) => e.value)
        .filter(Boolean);
      const configured = gitConfigured.length ? gitConfigured : inlineConfigured;
      if (configured.length) return checkSpecs(configured, branch, del, shown);

      if (!branch) {
        return block(
          "cannot determine the current branch for a bare git push; push with an explicit branch: git push origin <branch>",
          shown,
        );
      }
      if (isProt(branch)) {
        return block(`the current branch is ${branch}; work on a branch and merge through a pull request`, shown);
      }
      const dest = gitOut(ctx, ["rev-parse", "--symbolic-full-name", "@{push}"]);
      if (dest) {
        const m = /^refs\/remotes\/(.+)$/.exec(dest);
        if (m && [...protectedSet].some((b) => m[1].endsWith(`/${b}`))) {
          return block(`branch ${branch} pushes to ${m[1]}; push to a branch of the same name instead`, shown);
        }
      }
    };

    if (repoOpt !== null) {
      if (pos.length === 0) {
        return checkBarePush(repoOpt);
      }
      const allPosSpecs = stripTagKeyword(pos.map((p) => p.v));
      checkSpecs(allPosSpecs, branch, del, shown);
      if (pos.length === 1 && isConfiguredRemoteOrUrl(ctx, pos[0].v)) {
        checkBarePush(pos[0].v);
      }
      return;
    }

    const remote = pos[0] ? pos[0].v : null;
    const specs = stripTagKeyword(pos.slice(1).map((p) => p.v));

    if (!specs.length) {
      return checkBarePush(remote);
    }
    return checkSpecs(specs, branch, del, shown);
  }

  function checkSpecs(specs, branch, del, shown) {
    for (const spec of specs) {
      if (spec === ":") {
        return block('":" is a matching refspec that pushes main too; push one branch explicitly', shown);
      }
      if (spec.startsWith("+")) return block(`"${spec}" is a force-push refspec`, shown);
      let src;
      let dst;
      const c = spec.indexOf(":");
      if (c >= 0) {
        src = spec.slice(0, c);
        dst = spec.slice(c + 1);
      } else {
        src = spec;
        dst = spec;
      }
      if (globHitsProtected(dst, protectedSet)) return block(`refspec "${spec}" matches a protected branch`, shown);
      if (c >= 0 && src === "") {
        const b = branchOfRef(dst);
        if (b && protectedSet.has(b)) return block(`"${spec}" deletes ${b}`, shown);
        continue;
      }
      if (dst === "") continue;
      let target;
      if (dst === "HEAD" || dst === "@") {
        if (!branch) return block("HEAD is not on a branch (or the branch cannot be read); name the destination branch", shown);
        target = branch;
      } else {
        target = branchOfRef(dst);
      }
      if (target && protectedSet.has(target)) {
        return block(
          del ? `this deletes ${target}` : `this pushes to ${target}; work on a branch and merge through a pull request`,
          shown,
        );
      }
    }
  }

  analyse(command, startDir, 0, { vars: {}, gitUnknown: false }, false);
  return { blocked: reasons.length > 0, reasons };
}

// ---------- Claude Code PreToolUse hook adapter ----------
export function evaluateClaudeHookPayload(rawStdin, options = {}) {
  let input;
  try {
    input = JSON.parse(rawStdin);
  } catch {
    return { exitCode: 0, stderr: "", blocked: false, reasons: [] };
  }
  if (!input || typeof input !== "object") {
    return { exitCode: 0, stderr: "", blocked: false, reasons: [] };
  }
  if (input.tool_name && input.tool_name !== "Bash") {
    return { exitCode: 0, stderr: "", blocked: false, reasons: [] };
  }
  const command = input.tool_input && input.tool_input.command;
  if (typeof command !== "string" || !command.trim()) {
    return { exitCode: 0, stderr: "", blocked: false, reasons: [] };
  }
  const env = options.env || process.env;
  const startDir = (typeof input.cwd === "string" && input.cwd) || env.CLAUDE_PROJECT_DIR || options.cwd || process.cwd();
  const protectedBranches = options.protectedBranches ?? env.WC_GUARD_PROTECTED ?? env.WC_PROTECTED_BRANCHES;

  const { blocked, reasons } = evaluateGitCommand(command, { cwd: startDir, protectedBranches, env });
  if (!blocked) {
    return { exitCode: 0, stderr: "", blocked: false, reasons: [] };
  }
  const stderr =
    "web-coding guard: blocked. " +
    reasons.join("; ") +
    ". Hard rule: never push to main or master and never force-push. Push your own branch and open a pull request; if the owner really wants this, they run it themselves.\n";
  return { exitCode: 2, stderr, blocked: true, reasons };
}

// ---------- Agent-neutral Git pre-push hook evaluator ----------
function isZeroSha(sha) {
  return /^0{40}(?:0{24})?$/.test(sha);
}

function defaultIsAncestor(remoteSha, localSha, { cwd, env }) {
  const cat = spawnSync("git", ["cat-file", "-e", `${remoteSha}^{commit}`], {
    cwd,
    env,
    stdio: "ignore",
    timeout: 5000,
  });
  if (cat.status !== 0) return "missing";
  const mb = spawnSync("git", ["merge-base", "--is-ancestor", remoteSha, localSha], {
    cwd,
    env,
    stdio: "ignore",
    timeout: 5000,
  });
  if (mb.status === 0) return "yes";
  if (mb.status === 1) return "no";
  return "error";
}

export function evaluatePrePushRefs(stdinText, options = {}) {
  const cwd = options.cwd || process.cwd();
  const env = options.env || process.env;
  const protectedSet = parseProtectedBranches(options.protectedBranches ?? env.WC_GUARD_PROTECTED ?? env.WC_PROTECTED_BRANCHES);
  const checkAncestor = options.isAncestor || ((remoteSha, localSha) => defaultIsAncestor(remoteSha, localSha, { cwd, env }));
  const reasons = [];

  if (typeof stdinText !== "string" || !stdinText.trim()) {
    return { blocked: false, reasons };
  }

  for (const rawLine of stdinText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 4) {
      reasons.push(`malformed pre-push ref line: "${line}"`);
      continue;
    }
    const [, localSha, remoteRefRaw, remoteSha] = parts;
    const remoteRef = normalizeSlashes(remoteRefRaw);
    const remoteBranch = remoteRef.startsWith("refs/heads/") ? remoteRef.slice("refs/heads/".length) : null;

    if (remoteBranch && protectedSet.has(remoteBranch)) {
      if (isZeroSha(localSha)) {
        reasons.push(`deleting protected branch ${remoteBranch} (${remoteRef}) is not allowed`);
      } else {
        reasons.push(`pushing to protected branch ${remoteBranch} (${remoteRef}) is not allowed; work on a branch and merge through a pull request`);
      }
      continue;
    }

    if (isZeroSha(localSha)) continue; // deleting non-protected ref
    if (isZeroSha(remoteSha)) continue; // creating new ref
    if (localSha === remoteSha) continue; // no-op

    if (remoteRef.startsWith("refs/tags/")) {
      reasons.push(`force-updating existing tag ${remoteRef} is not allowed`);
      continue;
    }

    const ans = checkAncestor(remoteSha, localSha);
    if (ans === "yes") continue;
    if (ans === "no") {
      reasons.push(
        `force-push (non-fast-forward) to ${remoteRef} is not allowed (${remoteSha.slice(0, 12)} is not an ancestor of ${localSha.slice(0, 12)})`,
      );
    } else if (ans === "missing") {
      reasons.push(
        `cannot verify fast-forward for ${remoteRef}: remote commit ${remoteSha.slice(0, 12)} is not in local history (run "git fetch" and rebase/merge instead of force-pushing)`,
      );
    } else {
      reasons.push(`cannot verify fast-forward ancestry for ${remoteRef} (git merge-base failed)`);
    }
  }

  return { blocked: reasons.length > 0, reasons };
}

export function formatPrePushBlockMessage(reasons) {
  return (
    "web-coding pre-push guard: push blocked.\n" +
    reasons.map((r) => `  - ${r}`).join("\n") +
    "\nHard rule: never push to main or master and never force-push. Push to your feature branch and open a pull request.\n"
  );
}

// ---------- CLI entrypoint ----------
function main(argv) {
  if (argv.includes("-h") || argv.includes("--help")) {
    process.stdout.write(`${HELP}\n`);
    return 0;
  }
  const mode = argv[0];
  if (mode === "--claude-hook") {
    if (argv.length > 1) {
      process.stderr.write(`guard-push-core: unexpected argument "${argv[1]}"\n`);
      return 2;
    }
    const stdin = fs.readFileSync(0, "utf8");
    const res = evaluateClaudeHookPayload(stdin, { env: process.env, cwd: process.cwd() });
    if (res.stderr) process.stderr.write(res.stderr);
    return res.exitCode;
  }
  if (mode === "--pre-push") {
    const remote = argv[1] || "";
    const url = argv[2] || "";
    const stdin = fs.readFileSync(0, "utf8");
    const res = evaluatePrePushRefs(stdin, { cwd: process.cwd(), env: process.env, remote, url });
    if (res.blocked) {
      process.stderr.write(formatPrePushBlockMessage(res.reasons));
      return 1;
    }
    return 0;
  }
  process.stderr.write(`guard-push-core: unknown or missing mode "${mode ?? ""}"\n\n${HELP}\n`);
  return 2;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = main(process.argv.slice(2));
}
