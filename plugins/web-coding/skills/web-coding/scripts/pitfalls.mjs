#!/usr/bin/env node
// pitfalls.mjs: lint and query the web-coding pitfall base.
// Node >= 20, standard library only. Entry format: CONTRIBUTING.md, "Pitfall entries".

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DIR = path.resolve(SCRIPT_DIR, "..", "references", "pitfalls");

const TOPIC_PREFIX = {
  frontend: "FE",
  "backend-api": "API",
  "auth-security": "SEC",
  "data-contract": "DATA",
  "ai-integration": "AI",
  "ci-testing": "CI",
  deploy: "DEP",
  "remote-workflow": "REM",
  "docs-process": "DOC",
};
const CATEGORIES = ["showcase", "content", "utility", "data-app", "ai-app"];
const MODIFIERS = ["commerce", "community"];
const PROFILES = { "data-app": ["personal-system"] };
const PHASES = ["P0", "P1", "P2", "P3", "P4"];
const SEVERITIES = ["P0", "P1", "P2", "P3"];
const FIELDS = ["symptom", "cause", "rule", "check", "source"];
const SOURCE_KINDS = /^(Atlas |user guide |research |WCS-0\d |https?:\/\/)/;
const ID_RE = /^(WC-([A-Z]+)-(\d{3})|WCM-([A-Z0-9]+)-(\d{3})|WCL-(\d{3}))$/;
const SEP = " · ";

const HELP = `Usage:
  pitfalls.mjs lint [path...]
  pitfalls.mjs query [options] [path...]
  pitfalls.mjs --help

Lint and query pitfall entries written in the format of CONTRIBUTING.md
("Pitfall entries").

Paths can be directories or files. In a directory, these Markdown files are read
(not recursively): the nine core topic files (frontend.md, backend-api.md, ...),
any file named pitfalls*.md, and, in a directory named "pitfalls", every *.md
except README.md.

lint
  Checks every entry: heading and ID format, ID prefix matches the file, IDs
  unique across all given paths, the six fields present and in order, allowed
  values for applies, phase, stack and severity, non-empty fields, source kinds
  for core entries, and at most one paragraph after the fields.
  With no paths, lints the core pitfalls directory:
    ${DEFAULT_DIR}
  Prints "file:line: message" per problem and exits 1 if there is any.

query
  Prints the entries that match all given filters. The core pitfalls directory
  is always included (unless --no-default); paths add more, for example a
  project's .web-coding/ or a module's references/ directory.

  --category <c>     showcase | content | utility | data-app | ai-app, with
                     optional profile and modifiers, e.g. data-app/personal-system
                     or data-app+community. Entries for "any" always match; an
                     entry for data-app/personal-system matches data-app; an
                     entry with a modifier matches only queries with it.
  --phase <P>        P0..P4, comma-separated for several, or "any" for all phases (the default).
                     Entries whose phase is "any" always match.
  --stack <a,b>      Slot names without "stack:". "any" entries always match;
                     others match when they share at least one stack.
  --severity <list>  e.g. P0,P1. Default: all.
  --format <f>       list (default): one line per entry; full: entry text.
  --no-default       Do not include the core pitfalls directory.

Exit codes: 0 ok, 1 lint problems, 2 usage error.

Examples:
  node scripts/pitfalls.mjs lint
  node scripts/pitfalls.mjs query --category data-app --phase P2 --stack nextjs,vercel
  node scripts/pitfalls.mjs query --phase P3 --severity P0 --format full .web-coding
`;

// ---------- file collection ----------

function collectFiles(paths) {
  const files = [];
  const problems = [];
  for (const p of paths) {
    const abs = path.resolve(p);
    let st;
    try {
      st = fs.statSync(abs);
    } catch {
      problems.push(`${p}: no such file or directory`);
      continue;
    }
    if (st.isFile()) {
      files.push(abs);
      continue;
    }
    const isPitfallsDir = path.basename(abs) === "pitfalls";
    for (const name of fs.readdirSync(abs).sort()) {
      if (!name.endsWith(".md") || name === "README.md") continue;
      const base = name.slice(0, -3);
      if (isPitfallsDir || base in TOPIC_PREFIX || /^pitfalls.*\.md$/.test(name)) {
        const full = path.join(abs, name);
        if (fs.statSync(full).isFile()) files.push(full);
      }
    }
  }
  return { files: [...new Set(files)], problems };
}

// ---------- parsing ----------

function splitList(s) {
  return s.split(",").map((x) => x.trim());
}

function parseCategoryItem(item) {
  const m = /^([a-z-]*)(?:\/([a-z-]+))?((?:\+[a-z]+)*)$/.exec(item);
  if (!m) return null;
  const mods = m[3] ? m[3].split("+").filter(Boolean) : [];
  return { base: m[1] || "", profile: m[2] || "", mods };
}

function validateApplies(value) {
  const errs = [];
  const items = splitList(value);
  if (items.includes("any")) {
    if (items.length > 1) errs.push(`applies: "any" cannot be combined with other values`);
    return { errs, items: ["any"] };
  }
  for (const item of items) {
    const c = parseCategoryItem(item);
    if (!c || (!c.base && !c.mods.length) || (!c.base && c.profile)) {
      errs.push(`applies: invalid value "${item}"`);
      continue;
    }
    if (c.base && !CATEGORIES.includes(c.base)) errs.push(`applies: unknown category "${c.base}"`);
    if (c.profile && !(PROFILES[c.base] || []).includes(c.profile))
      errs.push(`applies: unknown profile "${c.base}/${c.profile}"`);
    for (const mod of c.mods) if (!MODIFIERS.includes(mod)) errs.push(`applies: unknown modifier "+${mod}"`);
  }
  if (new Set(items).size !== items.length) errs.push("applies: duplicate values");
  return { errs, items };
}

function validateEnumList(name, value, allowed) {
  const errs = [];
  const items = splitList(value);
  if (items.includes("any")) {
    if (items.length > 1) errs.push(`${name}: "any" cannot be combined with other values`);
    return { errs, items: ["any"] };
  }
  for (const it of items) if (!allowed(it)) errs.push(`${name}: invalid value "${it}"`);
  if (new Set(items).size !== items.length) errs.push(`${name}: duplicate values`);
  return { errs, items };
}

function parseFile(file) {
  const text = fs.readFileSync(file, "utf8");
  const lines = text.split(/\r?\n/);
  const entries = [];
  const errors = [];
  const err = (lineNo, msg) => errors.push({ file, line: lineNo, msg });
  const base = path.basename(file, ".md");
  const corePrefix = TOPIC_PREFIX[base];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.startsWith("### ")) {
      i++;
      continue;
    }
    const headLine = i + 1;
    const entry = { file, line: headLine, ok: true };
    const hm = /^### (\S+) · (.+)$/.exec(line);
    if (!hm) {
      err(headLine, `heading must be "### <ID> · <title>"`);
      entry.ok = false;
    } else {
      entry.id = hm[1];
      entry.title = hm[2].trim();
      const idm = ID_RE.exec(entry.id);
      if (!idm) {
        err(headLine, `invalid ID "${entry.id}" (expected WC-<TOPIC>-NNN, WCM-<MODULE>-NNN or WCL-NNN)`);
        entry.ok = false;
      } else if (corePrefix) {
        if (idm[2] !== corePrefix) {
          err(headLine, `ID "${entry.id}" does not match file ${base}.md (expected WC-${corePrefix}-NNN)`);
          entry.ok = false;
        }
      } else if (idm[2]) {
        err(headLine, `core ID "${entry.id}" outside a core topic file (use WCM-<MODULE>-NNN or WCL-NNN)`);
        entry.ok = false;
      }
      if (!entry.title) {
        err(headLine, "empty title");
        entry.ok = false;
      }
    }

    // six fields, directly after the heading
    const fieldLines = lines.slice(i + 1, i + 7);
    const f0 = fieldLines[0] ?? "";
    const am = /^- applies: (.*) · phase: (.*) · stack: (.*) · severity: (.*)$/.exec(f0);
    if (!am) {
      err(headLine + 1, `first field must be "- applies: … · phase: … · stack: … · severity: …"`);
      entry.ok = false;
    } else {
      const [, applies, phase, stack, severity] = am.map((s) => s.trim());
      const a = validateApplies(applies);
      const p = validateEnumList("phase", phase, (x) => PHASES.includes(x));
      const s = validateEnumList("stack", stack, (x) => /^[a-z0-9][a-z0-9.-]*$/.test(x) && !x.startsWith("stack:"));
      const msgs = [...a.errs, ...p.errs, ...s.errs];
      if (!SEVERITIES.includes(severity)) msgs.push(`severity: invalid value "${severity}" (P0..P3)`);
      for (const m of msgs) err(headLine + 1, m);
      if (msgs.length) entry.ok = false;
      Object.assign(entry, { applies: a.items, phase: p.items, stack: s.items, severity });
    }
    entry.fields = {};
    FIELDS.forEach((name, k) => {
      const fl = fieldLines[k + 1];
      const ln = headLine + 2 + k;
      const fm = fl === undefined ? null : /^- ([a-z]+):(.*)$/.exec(fl);
      if (!fm) {
        err(ln, `expected field "- ${name}: …"`);
        entry.ok = false;
        return;
      }
      if (fm[1] !== name) {
        err(ln, `expected field "${name}", found "${fm[1]}" (fields: applies line, ${FIELDS.join(", ")})`);
        entry.ok = false;
        return;
      }
      const v = fm[2].trim();
      if (!v) {
        err(ln, `field "${name}" is empty`);
        entry.ok = false;
      }
      entry.fields[name] = v;
    });
    if (entry.fields.source && entry.id && entry.id.startsWith("WC-")) {
      for (const part of entry.fields.source.split(SEP)) {
        if (!SOURCE_KINDS.test(part.trim()))
          err(headLine + 6, `source "${part.trim()}" must start with Atlas, user guide, research, WCS-0N or a URL`);
      }
    }

    // tail: at most one paragraph, no other structure, until the next heading
    let j = i + 7;
    let paragraphs = 0;
    let inPara = false;
    while (j < lines.length && !lines[j].startsWith("#")) {
      const t = lines[j];
      if (t.trim() === "") {
        inPara = false;
      } else {
        if (/^\s*([-*+] |\d+\. |\||```|>)/.test(t)) {
          err(j + 1, "no lists, tables, quotes or code blocks inside an entry (one short paragraph allowed)");
          entry.ok = false;
        } else if (!inPara) {
          paragraphs++;
          inPara = true;
          if (paragraphs === 2) {
            err(j + 1, "at most one paragraph after the six fields");
            entry.ok = false;
          }
        }
      }
      j++;
    }
    entry.text = lines.slice(i, j).join("\n").trimEnd();
    entries.push(entry);
    i = j;
  }
  return { entries, errors };
}

function loadAll(paths) {
  const { files, problems } = collectFiles(paths);
  const entries = [];
  const errors = problems.map((msg) => ({ file: null, line: 0, msg }));
  for (const f of files) {
    const r = parseFile(f);
    entries.push(...r.entries);
    errors.push(...r.errors);
  }
  const seen = new Map();
  for (const e of entries) {
    if (!e.id) continue;
    if (seen.has(e.id)) {
      const first = seen.get(e.id);
      errors.push({ file: e.file, line: e.line, msg: `duplicate ID ${e.id} (first at ${rel(first.file)}:${first.line})` });
      e.ok = false;
    } else seen.set(e.id, e);
  }
  return { files, entries, errors };
}

function rel(f) {
  const r = path.relative(process.cwd(), f);
  return !r || r.startsWith("..") ? f : r;
}

// ---------- matching ----------

function categoryMatches(entryItems, query) {
  if (!query) return true;
  if (entryItems.includes("any")) return true;
  const q = parseCategoryItem(query);
  return entryItems.some((item) => {
    const c = parseCategoryItem(item);
    if (!c) return false;
    if (c.base && c.base !== q.base) return false;
    if (c.profile && q.profile && c.profile !== q.profile) return false;
    return c.mods.every((m) => q.mods.includes(m));
  });
}

function listMatches(entryItems, queryItems) {
  if (!queryItems) return true;
  if (entryItems.includes("any")) return true;
  return entryItems.some((x) => queryItems.includes(x));
}

// ---------- CLI ----------

function parseArgs(argv) {
  const opts = { positional: [] };
  const withValue = new Set(["--category", "--phase", "--stack", "--severity", "--format"]);
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    if (a === "--help" || a === "-h") opts.help = true;
    else if (a === "--no-default") opts.noDefault = true;
    else if (withValue.has(a)) {
      const v = argv[++k];
      if (v === undefined || v.startsWith("--")) throw new Error(`${a} needs a value`);
      opts[a.slice(2)] = v;
    } else if (a.startsWith("--") && withValue.has(a.split("=")[0])) {
      const [key, ...rest] = a.split("=");
      opts[key.slice(2)] = rest.join("=");
    } else if (a.startsWith("-")) throw new Error(`unknown option ${a}`);
    else opts.positional.push(a);
  }
  return opts;
}

function printErrors(errors) {
  for (const e of errors) {
    if (e.file) console.log(`${rel(e.file)}:${e.line}: ${e.msg}`);
    else console.log(e.msg);
  }
}

function cmdLint(opts) {
  const paths = opts.positional.length ? opts.positional : [DEFAULT_DIR];
  const { files, entries, errors } = loadAll(paths);
  if (!files.length) errors.push({ file: null, line: 0, msg: "no pitfall files found" });
  if (errors.length) {
    printErrors(errors);
    console.log(`${errors.length} problem(s) in ${files.length} file(s)`);
    return 1;
  }
  const bySev = Object.fromEntries(SEVERITIES.map((s) => [s, 0]));
  for (const e of entries) bySev[e.severity]++;
  const sev = SEVERITIES.map((s) => `${s} ${bySev[s]}`).join(", ");
  console.log(`ok: ${entries.length} entries in ${files.length} file(s) (${sev})`);
  return 0;
}

function cmdQuery(opts) {
  const paths = [...(opts.noDefault ? [] : [DEFAULT_DIR]), ...opts.positional];
  if (!paths.length) throw new Error("no paths to read (--no-default without paths)");
  const format = opts.format || "list";
  if (!["list", "full"].includes(format)) throw new Error(`--format must be list or full`);
  if (opts.category) {
    const v = validateApplies(opts.category);
    if (v.errs.length || opts.category.includes(",") || opts.category === "any")
      throw new Error(`invalid --category "${opts.category}"`);
  }
  const phases = opts.phase && opts.phase !== "any" ? splitList(opts.phase) : null;
  if (phases && phases.some((p) => !PHASES.includes(p))) throw new Error(`invalid --phase "${opts.phase}"`);
  const stacks = opts.stack ? splitList(opts.stack) : null;
  const sevs = opts.severity ? splitList(opts.severity) : null;
  if (sevs && sevs.some((s) => !SEVERITIES.includes(s))) throw new Error(`invalid --severity "${opts.severity}"`);

  const { entries, errors } = loadAll(paths);
  if (errors.length) {
    console.error(`warning: ${errors.length} lint problem(s); malformed entries skipped (run lint)`);
  }
  const order = (e) => SEVERITIES.indexOf(e.severity);
  const hits = entries
    .filter((e) => e.ok)
    .filter((e) => categoryMatches(e.applies, opts.category))
    .filter((e) => listMatches(e.phase, phases))
    .filter((e) => listMatches(e.stack, stacks))
    .filter((e) => !sevs || sevs.includes(e.severity))
    .map((e, idx) => ({ e, idx }))
    .sort((a, b) => order(a.e) - order(b.e) || a.idx - b.idx)
    .map((x) => x.e);

  if (format === "list") {
    for (const e of hits) console.log(`${e.id} ${e.severity} ${e.title} (${rel(e.file)}:${e.line})`);
  } else {
    console.log(hits.map((e) => e.text).join("\n\n"));
  }
  console.error(`${hits.length} matching entr${hits.length === 1 ? "y" : "ies"}`);
  return 0;
}

function main() {
  let opts;
  const [cmd, ...rest] = process.argv.slice(2);
  try {
    if (!cmd || cmd === "--help" || cmd === "-h" || cmd === "help") {
      process.stdout.write(HELP);
      return cmd ? 0 : 2;
    }
    opts = parseArgs(rest);
    if (opts.help) {
      process.stdout.write(HELP);
      return 0;
    }
    if (cmd === "lint") return cmdLint(opts);
    if (cmd === "query") return cmdQuery(opts);
    throw new Error(`unknown command "${cmd}"`);
  } catch (e) {
    console.error(`error: ${e.message}\nRun with --help for usage.`);
    return 2;
  }
}

process.exitCode = main();
