#!/usr/bin/env node
// check-state: validate a web-coding project's .web-coding/state.md and modules.json.
// Node >= 20, standard library only. Non-interactive. Prints one JSON object on stdout.

import { readFileSync, existsSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const HELP = `Usage: check-state.mjs [path] [--modules <file>] [--help]

Validates the web-coding project state and prints a JSON summary on stdout.

Arguments:
  path              .web-coding/state.md, the .web-coding directory, or the project root.
                    Default: .web-coding/state.md under the current directory.
  --modules <file>  modules.json to check. Default: modules.json next to state.md.
  --help, -h        Show this help.

Checks:
  state.md frontmatter (string values, no nesting):
    web-coding-state "1"; category showcase|content|utility|data-app|ai-app;
    profile empty or kebab-case (optional); modifiers empty or "+commerce, +community";
    persistence L0-L4; phase P0-P4 or P2-spike (ai-app); execution cloud|local;
    stack comma-separated kebab-case slot names (no "stack:" prefix);
    contract-version a number or dotted version; updated YYYY-MM-DD.
  state.md body sections: Routing decision, Gate progress, Decisions, Open questions.
  Gate items in "## Gate progress": "- [ ] **G-...**" (open), "- [x] **G-...**" (done) and
  "- [-] **G-...**" (waived or not applicable; the reason goes under "## Decisions").
  modules.json: parses; "modules" is an array; every "skill" is a fully qualified
    "plugin:skill" name (bare names only with "source": "project"); every slot is
    phase:P0-P4, stack:<name>, concern:<name> or pitfalls:<pack>.

Output: {"ok", "stateFile", "category", "profile", "modifiers", "persistence", "phase",
  "execution", "stack", "contractVersion", "updated", "openGates", "doneGates", "waivedGates",
  "modules", "problems", "warnings"}.

Exit status: 0 valid (warnings allowed), 1 invalid or missing, 2 bad usage.`;

const CATEGORIES = ["showcase", "content", "utility", "data-app", "ai-app"];
const MODIFIERS = ["+commerce", "+community"];
const PERSISTENCE = ["L0", "L1", "L2", "L3", "L4"];
const PHASES = ["P0", "P1", "P2", "P3", "P4", "P2-spike"];
const EXECUTION = ["cloud", "local"];
const SECTIONS = ["Routing decision", "Gate progress", "Decisions", "Open questions"];
const KNOWN_KEYS = [
  "web-coding-state", "category", "profile", "modifiers", "persistence", "phase",
  "execution", "stack", "contract-version", "updated",
];
const REQUIRED_KEYS = KNOWN_KEYS.filter((k) => k !== "profile" && k !== "modifiers");
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const QUALIFIED = /^[a-z0-9]+(?:-[a-z0-9]+)*:[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLOT = /^(?:phase:P[0-4]|(?:stack|concern|pitfalls):[a-z0-9]+(?:-[a-z0-9]+)*)$/;

function parseArgs(argv) {
  const opts = { path: null, modules: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") return { help: true };
    if (a === "--modules") {
      if (i + 1 >= argv.length) return { error: "--modules needs a file" };
      opts.modules = argv[++i];
    } else if (a.startsWith("--modules=")) {
      opts.modules = a.slice("--modules=".length);
    } else if (a.startsWith("-")) {
      return { error: `unknown option ${a}` };
    } else if (opts.path === null) {
      opts.path = a;
    } else {
      return { error: `unexpected argument ${a}` };
    }
  }
  return opts;
}

function resolveStatePath(p) {
  const base = resolve(p ?? ".");
  if (existsSync(base) && statSync(base).isDirectory()) {
    const direct = join(base, "state.md");
    if (existsSync(direct)) return direct;
    return join(base, ".web-coding", "state.md");
  }
  return base;
}

function unquote(v) {
  const t = v.trim();
  if (t.length >= 2 && ((t[0] === '"' && t.at(-1) === '"') || (t[0] === "'" && t.at(-1) === "'"))) {
    return { value: t.slice(1, -1), quoted: true };
  }
  return { value: t, quoted: false };
}

function parseFrontmatter(text, problems) {
  const lines = text.split(/\r?\n/);
  if (lines[0] !== "---") {
    problems.push("state.md does not start with a '---' frontmatter line");
    return { data: {}, bodyStart: 0 };
  }
  const end = lines.indexOf("---", 1);
  if (end === -1) {
    problems.push("frontmatter is not closed with '---'");
    return { data: {}, bodyStart: lines.length };
  }
  const data = {};
  for (let i = 1; i < end; i++) {
    const line = lines[i];
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    if (/^\s/.test(line)) {
      problems.push(`frontmatter line ${i + 1}: nested or indented values are not allowed`);
      continue;
    }
    const m = /^([A-Za-z0-9_-]+):(.*)$/.exec(line);
    if (!m) {
      problems.push(`frontmatter line ${i + 1}: expected "key: value"`);
      continue;
    }
    const key = m[1];
    const raw = m[2].replace(/\s+#.*$/, "");
    if (/^\s*[[{|>]/.test(raw)) {
      problems.push(`frontmatter "${key}": lists, maps and block scalars are not allowed; use a string`);
      continue;
    }
    if (key in data) problems.push(`frontmatter "${key}" appears more than once`);
    data[key] = unquote(raw).value;
  }
  return { data, bodyStart: end + 1 };
}

function splitList(v) {
  return v.split(",").map((s) => s.trim()).filter(Boolean);
}

function checkFrontmatter(fm, problems, warnings) {
  for (const k of REQUIRED_KEYS) {
    if (!(k in fm)) problems.push(`frontmatter is missing "${k}"`);
  }
  for (const k of Object.keys(fm)) {
    if (!KNOWN_KEYS.includes(k)) warnings.push(`frontmatter has unknown key "${k}"`);
  }
  const oneOf = (key, allowed) => {
    if (key in fm && !allowed.includes(fm[key])) {
      problems.push(`${key} "${fm[key]}" is not one of: ${allowed.join(", ")}`);
    }
  };
  if ("web-coding-state" in fm && fm["web-coding-state"] !== "1") {
    problems.push(`web-coding-state "${fm["web-coding-state"]}" is not supported (expected "1")`);
  }
  oneOf("category", CATEGORIES);
  oneOf("persistence", PERSISTENCE);
  oneOf("phase", PHASES);
  oneOf("execution", EXECUTION);
  if (fm.phase === "P2-spike" && fm.category && fm.category !== "ai-app") {
    warnings.push(`phase P2-spike is meant for ai-app, category is ${fm.category}`);
  }
  if (fm.profile && !KEBAB.test(fm.profile)) {
    problems.push(`profile "${fm.profile}" must be empty or kebab-case`);
  }
  if (fm.profile === "personal-system" && fm.category && fm.category !== "data-app") {
    warnings.push(`profile personal-system belongs to data-app, category is ${fm.category}`);
  }
  if (fm.modifiers) {
    for (const mod of splitList(fm.modifiers)) {
      if (!MODIFIERS.includes(mod)) problems.push(`modifier "${mod}" is not one of: ${MODIFIERS.join(", ")}`);
    }
  }
  if ("stack" in fm) {
    const items = splitList(fm.stack);
    if (items.length === 0) problems.push("stack is empty");
    for (const s of items) {
      if (s.startsWith("stack:")) problems.push(`stack "${s}": write slot names without the "stack:" prefix`);
      else if (!KEBAB.test(s)) problems.push(`stack "${s}" is not a kebab-case name`);
    }
  }
  if ("contract-version" in fm && !/^\d+(?:\.\d+){0,2}$/.test(fm["contract-version"])) {
    problems.push(`contract-version "${fm["contract-version"]}" must be a number or dotted version`);
  }
  if ("updated" in fm) {
    const u = fm.updated;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(u) || Number.isNaN(Date.parse(`${u}T00:00:00Z`))) {
      if (u === "YYYY-MM-DD") warnings.push('updated is still the template placeholder "YYYY-MM-DD"');
      else problems.push(`updated "${u}" is not a YYYY-MM-DD date`);
    }
  }
}

function sections(bodyLines) {
  const map = new Map();
  let current = null;
  for (const line of bodyLines) {
    const m = /^##\s+(.+?)\s*$/.exec(line);
    if (m && !line.startsWith("###")) {
      current = m[1];
      if (!map.has(current)) map.set(current, []);
      continue;
    }
    if (current) map.get(current).push(line);
  }
  return map;
}

function gateItems(lines, warnings) {
  const open = [];
  const done = [];
  const waived = [];
  for (const line of lines) {
    const m = /^\s*[-*]\s+\[([ xX-])\]\s+\*\*(G-[A-Za-z0-9-]+)\*\*/.exec(line);
    if (!m) continue;
    const id = m[2];
    if (open.includes(id) || done.includes(id) || waived.includes(id)) warnings.push(`gate ${id} is listed more than once`);
    (m[1] === " " ? open : m[1] === "-" ? waived : done).push(id);
  }
  return { open, done, waived };
}

function checkModules(file, problems, warnings) {
  const result = { file, count: 0, skills: [] };
  if (!existsSync(file)) {
    problems.push(`modules file not found: ${file}`);
    return result;
  }
  let j;
  try {
    j = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    problems.push(`modules.json does not parse: ${e.message}`);
    return result;
  }
  if (j === null || typeof j !== "object" || Array.isArray(j)) {
    problems.push("modules.json must be a JSON object");
    return result;
  }
  if (j["web-coding-modules"] === undefined) warnings.push('modules.json has no "web-coding-modules" version');
  else if (j["web-coding-modules"] !== "1") problems.push(`modules.json version "${j["web-coding-modules"]}" is not supported (expected "1")`);
  if (!Array.isArray(j.modules)) {
    problems.push('modules.json "modules" must be an array');
    return result;
  }
  const seen = new Set();
  j.modules.forEach((m, i) => {
    const at = `modules[${i}]`;
    if (m === null || typeof m !== "object" || Array.isArray(m)) {
      problems.push(`${at} must be an object`);
      return;
    }
    const isProject = m.source === "project";
    if (typeof m.skill !== "string" || m.skill === "") {
      problems.push(`${at}.skill is missing`);
    } else if (isProject ? !(KEBAB.test(m.skill) || QUALIFIED.test(m.skill)) : !QUALIFIED.test(m.skill)) {
      problems.push(isProject
        ? `${at}.skill "${m.skill}" is not a valid skill name`
        : `${at}.skill "${m.skill}" is not fully qualified ("plugin:skill"); bare names need "source": "project"`);
    } else {
      if (seen.has(m.skill)) warnings.push(`${at}.skill "${m.skill}" is listed more than once`);
      seen.add(m.skill);
      result.skills.push(m.skill);
    }
    if (!Array.isArray(m.slots) || m.slots.length === 0) {
      problems.push(`${at}.slots must be a non-empty array`);
    } else {
      for (const s of m.slots) {
        if (typeof s !== "string" || !SLOT.test(s)) problems.push(`${at}.slots: "${s}" is not a valid slot`);
      }
    }
    if (m.source !== undefined && (typeof m.source !== "string" || m.source === "")) {
      problems.push(`${at}.source must be a non-empty string when present`);
    }
  });
  result.count = j.modules.length;
  return result;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    process.stdout.write(`${HELP}\n`);
    return 0;
  }
  if (opts.error) {
    process.stderr.write(`check-state: ${opts.error}\n\n${HELP}\n`);
    return 2;
  }

  const stateFile = resolveStatePath(opts.path);
  const problems = [];
  const warnings = [];
  const summary = {
    ok: false, stateFile, category: null, profile: null, modifiers: [], persistence: null,
    phase: null, execution: null, stack: [], contractVersion: null, updated: null,
    openGates: [], doneGates: [], waivedGates: [], modules: null, problems, warnings,
  };

  if (!existsSync(stateFile)) {
    problems.push(`state file not found: ${stateFile}`);
  } else {
    const text = readFileSync(stateFile, "utf8");
    const { data: fm, bodyStart } = parseFrontmatter(text, problems);
    checkFrontmatter(fm, problems, warnings);
    summary.category = fm.category ?? null;
    summary.profile = fm.profile || null;
    summary.modifiers = fm.modifiers ? splitList(fm.modifiers) : [];
    summary.persistence = fm.persistence ?? null;
    summary.phase = fm.phase ?? null;
    summary.execution = fm.execution ?? null;
    summary.stack = fm.stack ? splitList(fm.stack) : [];
    summary.contractVersion = fm["contract-version"] ?? null;
    summary.updated = fm.updated ?? null;

    const secs = sections(text.split(/\r?\n/).slice(bodyStart));
    for (const s of SECTIONS) {
      if (!secs.has(s)) problems.push(`state.md is missing the "## ${s}" section`);
    }
    if (secs.has("Gate progress")) {
      const g = gateItems(secs.get("Gate progress"), warnings);
      summary.openGates = g.open;
      summary.doneGates = g.done;
      summary.waivedGates = g.waived;
      if (g.open.length === 0 && g.done.length === 0) {
        warnings.push("no gate items in Gate progress; copy them from the current phase file");
      }
    }
  }

  const modulesFile = opts.modules ? resolve(opts.modules) : join(dirname(stateFile), "modules.json");
  summary.modules = checkModules(modulesFile, problems, warnings);

  summary.ok = problems.length === 0;
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  return summary.ok ? 0 : 1;
}

process.exitCode = main();
