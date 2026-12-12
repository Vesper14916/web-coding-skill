#!/usr/bin/env node
// check-state: validate a web-coding project's .web-coding/state.md.
// Node >= 20, standard library only. Non-interactive. Prints one JSON object on stdout.

import { readFileSync, existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const HELP = `Usage: check-state.mjs [path] [--help]

Validates the web-coding project state and prints a JSON summary on stdout.

Arguments:
  path              .web-coding/state.md, the .web-coding directory, or the project root.
                    Default: .web-coding/state.md under the current directory.
  --help, -h        Show this help.

Checks:
  state.md frontmatter (string values, no nesting):
    web-coding-state "1"; category showcase|content|utility|data-app|ai-app;
    profile empty or kebab-case (optional);
    traits empty or comma-separated from auth, multi-user, user-data, ai, payments,
      user-content, public-seo (optional);
    plugin-version semver x.y.z, optionally with a pre-release (optional);
    persistence L0-L4; phase P0, P1a, P1b, P2, P2-spike, P3, P4, P5;
    execution cloud|local; stack comma-separated kebab-case names (no "stack:" prefix);
    contract-version a number or dotted version; updated YYYY-MM-DD.
    Old forms give a warning, not a problem: phase P1 (now P1a/P1b) and modifiers
    (replaced by traits: +commerce -> payments, +community -> user-content).
    A value that still contains a template placeholder ("{{...}}") gives a warning
    and is not validated further.
  state.md body sections: Routing decision, Gate progress, Decisions, Open questions.
  Gate items in "## Gate progress": "- [ ] **G-...**" (open), "- [x] **G-...**" (done) and
  "- [-] **G-...**" (waived or not applicable; the reason goes under "## Decisions").
  The parentheses after the ID name the verifiers: owner, CI, reviewer, plus the marks
  preview and one-way, e.g. "- [ ] **G-P1b-03** (owner, preview) ...". The old verifiers
  user and agent give a warning; other words give a warning too.

Output: {"ok", "stateFile", "pluginVersion", "category", "profile", "traits", "modifiers",
  "persistence", "phase",
  "execution", "stack", "contractVersion", "updated", "openGates", "doneGates", "waivedGates",
  "pitfallsChecked", "problems", "warnings"}.

Exit status: 0 valid (warnings allowed), 1 invalid or missing, 2 bad usage.`;

const CATEGORIES = ["showcase", "content", "utility", "data-app", "ai-app"];
const MODIFIERS = ["+commerce", "+community"];
const PERSISTENCE = ["L0", "L1", "L2", "L3", "L4"];
const PHASES = ["P0", "P1a", "P1b", "P2", "P2-spike", "P3", "P4", "P5"];
const OLD_PHASES = { P1: "P1 is the old name; use P1a (explore) or P1b (frontend)" };
const TRAITS = ["auth", "multi-user", "user-data", "ai", "payments", "user-content", "public-seo"];
const VERIFIERS = ["owner", "CI", "reviewer"];
const GATE_MARKS = ["one-way", "preview"];
const OLD_VERIFIERS = { user: "owner", agent: "reviewer or CI" };
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const EXECUTION = ["cloud", "local"];
const SECTIONS = ["Routing decision", "Gate progress", "Decisions", "Open questions"];
const KNOWN_KEYS = [
  "web-coding-state", "plugin-version", "category", "profile", "traits", "modifiers", "persistence", "phase",
  "execution", "stack", "contract-version", "updated",
];
const OPTIONAL_KEYS = ["profile", "modifiers", "traits", "plugin-version"];
const REQUIRED_KEYS = KNOWN_KEYS.filter((k) => !OPTIONAL_KEYS.includes(k));
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function parseArgs(argv) {
  const opts = { path: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") return { help: true };
    if (a.startsWith("-")) {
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

function isValidIsoDate(u) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(u)) return false;
  const d = new Date(`${u}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === u;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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

function checkFrontmatter(fmAll, problems, warnings) {
  for (const k of REQUIRED_KEYS) {
    if (!(k in fmAll)) problems.push(`frontmatter is missing "${k}"`);
  }
  // Values that still hold a template placeholder are reported once and not validated.
  const fm = {};
  for (const [k, v] of Object.entries(fmAll)) {
    if (v.includes("{{")) warnings.push(`${k}: placeholder not filled ("${v}")`);
    else fm[k] = v;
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
  if (fm.phase in OLD_PHASES) warnings.push(OLD_PHASES[fm.phase]);
  else oneOf("phase", PHASES);
  oneOf("execution", EXECUTION);
  const traits = fm.traits ? splitList(fm.traits) : [];
  for (const t of traits) {
    if (!TRAITS.includes(t)) problems.push(`trait "${t}" is not one of: ${TRAITS.join(", ")}`);
  }
  if (new Set(traits).size !== traits.length) warnings.push("traits lists a trait more than once");
  if ("modifiers" in fm) {
    warnings.push('"modifiers" is replaced by "traits" (+commerce -> payments, +community -> user-content)');
  }
  if ("plugin-version" in fm && fm["plugin-version"] !== "" && !SEMVER.test(fm["plugin-version"])) {
    problems.push(`plugin-version "${fm["plugin-version"]}" is not a semver version (x.y.z)`);
  }
  if (fm.phase === "P2-spike" && fm.category && fm.category !== "ai-app" && !traits.includes("ai")) {
    warnings.push(`phase P2-spike is meant for ai-app or the ai trait, category is ${fm.category}`);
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
    if (!isValidIsoDate(u)) {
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
    const m = /^\s*[-*]\s+\[([ xX-])\]\s+\*\*(G-[A-Za-z0-9-]+)\*\*(?:\s+\(([^)]*)\))?/.exec(line);
    if (!m) continue;
    const id = m[2];
    if (m[3] === undefined) warnings.push(`gate ${id} names no verifier, e.g. "(owner)", "(CI)", "(reviewer)"`);
    else {
      const words = m[3].split(",").map((w) => w.trim()).filter(Boolean);
      for (const w of words) {
        if (w in OLD_VERIFIERS) warnings.push(`gate ${id}: verifier "${w}" is the old name; use ${OLD_VERIFIERS[w]}`);
        else if (!VERIFIERS.includes(w) && !GATE_MARKS.includes(w)) warnings.push(`gate ${id}: unknown verifier or mark "${w}" (use ${[...VERIFIERS, ...GATE_MARKS].join(", ")})`);
      }
      if (!words.some((w) => VERIFIERS.includes(w) || w in OLD_VERIFIERS)) warnings.push(`gate ${id} names no verifier (owner, CI or reviewer)`);
    }
    if (open.includes(id) || done.includes(id) || waived.includes(id)) warnings.push(`gate ${id} is listed more than once`);
    (m[1] === " " ? open : m[1] === "-" ? waived : done).push(id);
  }
  return { open, done, waived };
}

export function checkState(targetPath = null) {
  const stateFile = resolveStatePath(targetPath);
  const problems = [];
  const warnings = [];
  const summary = {
    ok: false, stateFile, pluginVersion: null, category: null, profile: null, traits: [], modifiers: [], persistence: null,
    phase: null, execution: null, stack: [], contractVersion: null, updated: null,
    openGates: [], doneGates: [], waivedGates: [], pitfallsChecked: false, problems, warnings,
  };

  if (!existsSync(stateFile)) {
    problems.push(`state file not found: ${stateFile}`);
  } else if (!statSync(stateFile).isFile()) {
    problems.push(`state path is not a file: ${stateFile}`);
  } else {
    const text = readFileSync(stateFile, "utf8").replace(/^\uFEFF/, "");
    const { data: fm, bodyStart } = parseFrontmatter(text, problems);
    checkFrontmatter(fm, problems, warnings);
    summary.category = fm.category ?? null;
    summary.profile = fm.profile || null;
    summary.pluginVersion = fm["plugin-version"] || null;
    summary.traits = fm.traits ? splitList(fm.traits) : [];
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
      if (g.open.length === 0 && g.done.length === 0 && g.waived.length === 0) {
        warnings.push("no gate items in Gate progress; copy them from the current phase file");
      }
    }
    // The pitfall query must be visibly run for the current phase (dogfood D-23).
    const phase = summary.phase;
    const validPhase = Boolean(phase && (PHASES.includes(phase) || phase in OLD_PHASES));
    const checked = secs.has("Pitfalls checked") ? secs.get("Pitfalls checked").join("\n") : "";
    const phaseRe = validPhase ? new RegExp(`^\\s*[-*]\\s+${escapeRegExp(phase)}\\b.*\\b(WC|WCM|WCL)-`, "m") : null;
    summary.pitfallsChecked = Boolean(phaseRe && phaseRe.test(checked));
    if (validPhase && phase !== "P5" && !summary.pitfallsChecked) {
      warnings.push(`no "## Pitfalls checked" line for ${phase}: run the pitfall query for this phase and record "- ${phase} <date>: <IDs checked>"`);
    }
  }

  summary.ok = problems.length === 0;
  return summary;
}

function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    process.stdout.write(`${HELP}\n`);
    return 0;
  }
  if (opts.error) {
    process.stderr.write(`check-state: ${opts.error}\n\n${HELP}\n`);
    return 2;
  }

  const summary = checkState(opts.path);
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  return summary.ok ? 0 : 1;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = main();
}
