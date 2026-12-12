#!/usr/bin/env node
// pitfalls.mjs: lint and query the web-coding pitfall base.
// Node >= 20, standard library only. Entry format: CONTRIBUTING.md, "Pitfall entries".

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_DIR = path.resolve(SCRIPT_DIR, "..", "references", "pitfalls");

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
// Traits switch rules on independently of the category (PLAN §4). Categories are presets
// that switch some on by default; the old modifiers map to traits.
const TRAITS = ["auth", "multi-user", "user-data", "ai", "payments", "user-content", "public-seo"];
const DEFAULT_TRAITS = {
  showcase: ["public-seo"],
  content: ["public-seo"],
  utility: ["public-seo"],
  "data-app": ["user-data"],
  "ai-app": ["ai"],
};
const MOD_TRAITS = { commerce: ["payments"], community: ["user-content", "multi-user", "auth"] };
const PHASES = ["P0", "P1", "P1a", "P1b", "P2", "P3", "P4", "P5"];
// A query for P1 also matches P1a and P1b; a query for P1a or P1b also matches P1 (the old
// name, used by entries written before the split).
const PHASE_ALIASES = { P1: ["P1", "P1a", "P1b"], P1a: ["P1a", "P1"], P1b: ["P1b", "P1"] };
export const CHECK_PREFIXES = ["ci", "test", "grep", "review", "owner"];
export const QUERY_KINDS = ["ci", "grep", "test-template", "test", "review", "owner"];
export const MACHINE_KINDS = new Set(["ci", "grep", "test-template"]);
const DEFAULT_LIMIT = 15;
export const TEMPLATES_DIR = path.resolve(SCRIPT_DIR, "..", "assets", "templates");

// --files: changed paths that point at topic files. Each rule: a path pattern and the topic
// files (basenames) whose entries are weighted up when a changed path matches.
export const FILE_TOPICS = [
  { re: /(^|\/)(auth|login|logout|sign-?in|sign-?up|session|sessions|oauth|callback|access)(\/|\.|$)|(^|\/)(middleware|proxy)\.[cm]?[jt]s$/i, topics: ["auth-security"] },
  { re: /(^|\/)(migrations?|supabase)(\/|$)|\.sql$/i, topics: ["data-contract", "deploy"] },
  { re: /(^|\/)(contract|schemas?)(\/|\.|$)/i, topics: ["data-contract"] },
  { re: /(^|\/)data\//, topics: ["json-in-git", "data-contract"] },
  { re: /^\.github\/workflows\//, topics: ["ci-testing", "remote-workflow"] },
  { re: /(^|\/)e2e(\/|$)|(^|\/)playwright\.config\./, topics: ["e2e-headless", "ci-testing"] },
  { re: /(^|\/)(tests?|__tests__)\/|\.(test|spec)\.[cm]?[jt]sx?$/, topics: ["ci-testing"] },
  { re: /(^|\/)app\/api\/|(^|\/)route\.[cm]?[jt]s$|(^|\/)(server|actions?)(\/|\.|$)/, topics: ["backend-api"] },
  { re: /(^|\/)(ai|llm|prompts?|models?|rag)(\/|\.|$)/i, topics: ["ai-integration"] },
  { re: /(^|\/)(vercel\.json|next\.config\.[cm]?[jt]s|\.env\.example)$/, topics: ["deploy"] },
  { re: /(^|\/)(package(-lock)?\.json|\.nvmrc)$/, topics: ["ci-testing", "deploy"] },
  { re: /(^|\/)(AGENTS\.md|CLAUDE\.md|\.cursorrules)$|(^|\/)\.(claude|agents|cursor|web-coding)\//, topics: ["remote-workflow", "docs-process"] },
  { re: /(^|\/)(ui|components|app)\/.*\.(tsx|jsx|css)$|\.css$/, topics: ["frontend"] },
];
// Stems too generic to match entry text by file name.
const GENERIC_STEMS = new Set(["index", "page", "layout", "utils", "util", "types", "readme", "main", "app", "test", "spec", "lib"]);
const SEVERITIES = ["P0", "P1", "P2", "P3"];
const FIELDS = ["symptom", "cause", "rule", "check", "source"];
const SOURCE_KINDS = /^(Atlas |user guide |research |project |WCS-0\d |https?:\/\/)/;
const ID_RE = /^(WC-([A-Z]+)-(\d{3})|WCM-([A-Z0-9]+)-(\d{3})|WCL-(\d{3}))$/;
const SEP = " · ";

const HELP = `Usage:
  pitfalls.mjs lint [path...]
  pitfalls.mjs query [options] [path...]
  pitfalls.mjs stats [--json] [path...]
  pitfalls.mjs --help

Lint, query, and summarize pitfall entries (format: references/pitfalls/README.md).

Paths can be directories or files. In a directory, these Markdown files are read
(not recursively): the nine core topic files (frontend.md, backend-api.md, ...),
any file named pitfalls*.md, and, in a directory named "pitfalls", every *.md
except README.md. Entries under archived/ and unsupported/ are excluded from
query, but lint verifies global ID uniqueness across active + archived/ +
unsupported/ so retired IDs are never reused.

lint
  Checks every active entry: heading and ID format, ID prefix matches the file,
  global ID uniqueness across active + archived/ + unsupported/, the six fields
  present and in order, allowed values for applies, phase, stack and severity,
  non-empty fields, source kinds for core entries, strict check prefix, and at
  most one paragraph after the fields.

  Check prefixes (REQUIRED on 100% of active entries):
    ci: <step name>            workflow step name in assets/templates/*.yml.tmpl (machine-checked)
    grep: <id>[, <id>...]      wc-check ID(s) from scripts/wc-check.mjs --list (machine-checked)
    test: template:<relpath>   template-shipped test under assets/templates/ (machine-checked)
    test: <spec>               project-authored automated test (visible in default query)
    review: <spec>             code/config/diff review check (visible in default query)
    owner: <spec>              owner dashboard/preview/DNS check (visible in default query)
  Notes may follow a machine reference after "; ". Unprefixed or unknown-prefix
  checks fail lint with exit 1.
  With no paths, lints the core pitfalls directory:
    ${DEFAULT_DIR}
  Prints "file:line: message" per problem and exits 1 if there is any.

query
  Prints the active entries that match all given filters, within a budget. The
  core pitfalls directory is always included (unless --no-default); paths add
  more, for example a project's .web-coding/ directory.

  Machine-checked entries (ci, grep, test-template) are left out by default:
  CI, wc-check, and shipped templates enforce them. Project-authored test:,
  review:, and owner: entries stay visible by default. At most --limit entries
  are printed, chosen by severity first, then round-robin across topic files so
  one topic cannot fill the list; with --files, matching topics get two picks
  per round and matching entries go first within their topic. When entries are
  left out by the budget, the output ends with "(+N omitted; run with --all)".

  --category <c>     showcase | content | utility | data-app | ai-app, with
                     optional profile and modifiers, e.g. data-app/personal-system
                     or data-app+community. Entries for "any" always match; an
                     entry for data-app/personal-system matches data-app; an
                     entry with a modifier (+commerce = trait payments,
                     +community = trait user-content) matches only
                     queries with it.
  --traits <t,...>   Traits switched on in the project (auth, multi-user, user-data, ai,
                     payments, user-content, public-seo). The category adds its default
                     traits. Entries whose applies names a trait match when it is on.
  --phase <P>        P0, P1a, P1b, P2, P3, P4, P5 (P1 = P1a and P1b), comma-
                     separated for several, or "any" for all phases (the default).
                     Entries whose phase is "any" always match; entries for P1
                     match P1a and P1b.
  --stack <a,b>      Stack names, e.g. nextjs,supabase,vercel. "any" entries always match;
                     others match when they share at least one stack.
  --severity <list>  e.g. P0,P1. Default: all.
  --kind <list>      Comma-separated check kinds: ci, grep, test-template, test,
                     review, owner. Explicitly requesting ci, grep, or
                     test-template shows them without --include-machine; --kind test
                     shows project-authored test entries (add --include-machine to
                     also include test-template).
  --format <f>       list (default): one line per entry; full: entry text;
                     json: one JSON object {"entries": [...], "shown", "matched",
                     "machineExcluded", "omitted", "omittedNote"} and nothing else
                     on stdout. Each entry includes checkKind and machineChecked.
  --limit <n>        Budget (default ${DEFAULT_LIMIT}).
  --all              No budget: print every matching entry.
  --include-machine  Also print ci, grep, and test-template entries.
  --files <paths>    Comma-separated changed paths (e.g. from git diff --name-only).
                     Path patterns map to topic files, for example: auth/, login,
                     session, middleware.ts, proxy.ts -> auth-security;
                     migrations/, supabase/, *.sql -> data-contract, deploy;
                     contract/, schema -> data-contract; data/ -> json-in-git,
                     data-contract; .github/workflows/ -> ci-testing,
                     remote-workflow; e2e/, playwright.config -> e2e-headless,
                     ci-testing; tests, *.test.* -> ci-testing; app/api/,
                     route.ts, server/, actions -> backend-api; ai/, prompts ->
                     ai-integration; vercel.json, next.config, .env.example ->
                     deploy; package.json, .nvmrc -> ci-testing, deploy;
                     AGENTS.md, CLAUDE.md, .agents/, .claude/, .cursor/,
                     .cursorrules, .web-coding/ -> remote-workflow, docs-process;
                     ui/, components/, app/*.tsx, *.css -> frontend. Entries
                     whose title, rule or check names a changed file are weighted too.
  --no-default       Do not include the core pitfalls directory.

stats
  Prints per-file counts, severity breakdown, check-kind breakdown, machine-
  checked vs query-visible counts, and archived/unsupported ID reservation counts.
  --json             Print one JSON object instead of the text summary.

Summary counts (matched, machine-checked left out, omitted) go to stderr on query.

Exit codes: 0 ok, 1 lint problems, 2 usage error.

Examples:
  node scripts/pitfalls.mjs lint
  node scripts/pitfalls.mjs stats --json
  node scripts/pitfalls.mjs query --category data-app --phase P2 --stack nextjs,vercel
  node scripts/pitfalls.mjs query --phase P3 --severity P0 --kind test,review --format full .web-coding
  node scripts/pitfalls.mjs query --phase P2 --files src/middleware.ts,supabase/migrations/1.sql
`;

// ---------- file collection ----------

export function collectFiles(paths) {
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

function walkMarkdown(dir) {
  const out = [];
  let st;
  try {
    st = fs.statSync(dir);
  } catch {
    return out;
  }
  if (!st.isDirectory()) return out;
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    let ents;
    try {
      ents = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of ents) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) stack.push(full);
      else if (e.isFile() && e.name.endsWith(".md") && e.name !== "README.md") out.push(full);
    }
  }
  return out.sort();
}

export function collectRetiredFiles(paths, activeFiles = []) {
  const activeSet = new Set(activeFiles.map((f) => path.resolve(f)));
  const roots = new Set();
  for (const p of paths) {
    const abs = path.resolve(p);
    let st;
    try {
      st = fs.statSync(abs);
    } catch {
      continue;
    }
    roots.add(st.isDirectory() ? abs : path.dirname(abs));
  }
  const archived = [];
  const unsupported = [];
  for (const root of roots) {
    for (const f of walkMarkdown(path.join(root, "archived"))) {
      if (!activeSet.has(f)) archived.push(f);
    }
    for (const f of walkMarkdown(path.join(root, "unsupported"))) {
      if (!activeSet.has(f)) unsupported.push(f);
    }
  }
  return {
    archivedFiles: [...new Set(archived)].sort(),
    unsupportedFiles: [...new Set(unsupported)].sort(),
  };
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
    if (TRAITS.includes(item)) continue;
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

// Every active entry must start with an explicit canonical kind prefix:
// "ci: ...", "grep: ...", "test: template:...", "test: ...", "review: ...", or "owner: ...".
// The reference is the text up to the first "; ".
export function parseCheck(value) {
  const m = /^([A-Za-z][A-Za-z-]*):(.*)$/.exec(value);
  if (!m) {
    return { error: "check: missing kind prefix (must start with ci:, test:, grep:, review:, or owner:)" };
  }
  const kind = m[1];
  const rawRest = m[2];
  if (!CHECK_PREFIXES.includes(kind)) {
    return { error: `check: unknown kind "${kind}:" (use ${CHECK_PREFIXES.map((k) => `${k}:`).join(", ")})` };
  }
  if (!rawRest.trim()) {
    return { error: `check: "${kind}:" needs a value` };
  }
  if (!/^\s/.test(rawRest)) {
    return { error: `check: "${kind}:" must be followed by a space and a value` };
  }
  const body = rawRest.trim();
  const semi = body.indexOf("; ");
  const ref = (semi >= 0 ? body.slice(0, semi) : body).trim();
  if ((kind === "ci" || kind === "grep") && !ref) {
    return { error: `check: "${kind}:" needs a reference before "; "` };
  }
  if (!ref) {
    return { error: `check: "${kind}:" needs a value before "; "` };
  }
  if (kind === "grep") {
    const ids = ref.split(",").map((x) => x.trim());
    if (ids.some((id) => !id)) {
      return { error: 'check: "grep:" contains an empty check ID' };
    }
  }
  if (kind === "test") {
    if (/^template:/i.test(body) && !/^template:/.test(body)) {
      return { error: 'check: "test: template:" prefix must be lowercase ("template:")' };
    }
    const tm = /^template:(.*)$/.exec(ref);
    if (tm) {
      const tplRaw = tm[1].trim();
      const tpl = /^`([^`]+)`$/.test(tplRaw) ? tplRaw.slice(1, -1).trim() : tplRaw;
      if (!tpl) {
        return { error: 'check: "test: template:" needs a template path' };
      }
      return { kind: "test-template", explicit: true, ref: tpl, rest: body, machine: true };
    }
    return { kind: "test", explicit: true, ref, rest: body, machine: false };
  }
  return { kind, explicit: true, ref, rest: body, machine: kind === "ci" || kind === "grep" };
}

export function parseFile(file) {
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
    if (entry.fields.check) {
      const c = parseCheck(entry.fields.check);
      if (c.error) {
        err(headLine + 5, c.error);
        entry.ok = false;
      } else {
        entry.checkKind = c.kind;
        entry.checkRef = c.ref;
        entry.machineChecked = c.machine;
        entry.checkLine = headLine + 5;
      }
    }
    if (entry.fields.source && entry.id && entry.id.startsWith("WC-")) {
      for (const part of entry.fields.source.split(SEP)) {
        if (!SOURCE_KINDS.test(part.trim()))
          err(headLine + 6, `source "${part.trim()}" must start with Atlas, user guide, research, project, WCS-0N or a URL`);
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

export function parseRetiredFile(file) {
  const text = fs.readFileSync(file, "utf8");
  const lines = text.split(/\r?\n/);
  const ids = [];
  const errors = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.startsWith("### ")) continue;
    const lineNo = i + 1;
    const hm = /^### (\S+) · (.+)$/.exec(line);
    if (!hm) {
      errors.push({ file, line: lineNo, msg: `retired heading must be "### <ID> · <title>"` });
      continue;
    }
    const id = hm[1];
    const title = hm[2].trim();
    if (!ID_RE.test(id)) {
      errors.push({ file, line: lineNo, msg: `invalid retired ID "${id}" (expected WC-<TOPIC>-NNN, WCM-<MODULE>-NNN or WCL-NNN)` });
      continue;
    }
    if (!title) {
      errors.push({ file, line: lineNo, msg: "empty title" });
      continue;
    }
    ids.push({ id, title, file, line: lineNo });
  }
  return { ids, errors };
}

export function loadAll(paths) {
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
  return { files, entries, errors, problems };
}

function rel(f) {
  const r = path.relative(process.cwd(), f);
  return !r || r.startsWith("..") ? f : r;
}

// ---------- matching ----------

function effectiveTraits(query, traits) {
  const out = new Set(traits || []);
  if (query) {
    const q = parseCategoryItem(query);
    for (const t of DEFAULT_TRAITS[q.base] || []) out.add(t);
    for (const m of q.mods) for (const t of MOD_TRAITS[m] || []) out.add(t);
  }
  return out;
}

function categoryMatches(entryItems, query, traits) {
  if (!query && !(traits && traits.length)) return true;
  if (entryItems.includes("any")) return true;
  const eff = effectiveTraits(query, traits);
  const q = query ? parseCategoryItem(query) : { base: "", profile: "", mods: [] };
  return entryItems.some((item) => {
    if (TRAITS.includes(item)) return eff.has(item);
    if (!query) return false;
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
  const withValue = new Set(["--category", "--traits", "--phase", "--stack", "--severity", "--kind", "--format", "--limit", "--files"]);
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    if (a === "--help" || a === "-h") opts.help = true;
    else if (a === "--no-default") opts.noDefault = true;
    else if (a === "--all") opts.all = true;
    else if (a === "--include-machine") opts.includeMachine = true;
    else if (a === "--json") opts.json = true;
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

function unquoteYamlStepName(raw) {
  const s = raw.trim();
  if (s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"') {
    return s.slice(1, -1).replace(/\\(["\\])/g, "$1");
  }
  if (s.length >= 2 && s[0] === "'" && s[s.length - 1] === "'") {
    return s.slice(1, -1).replace(/''/g, "'");
  }
  return s.replace(/\s+#.*$/, "").trim();
}

// Step names in the project workflow templates, for "ci:" references.
export function templateStepNames(templatesDir = TEMPLATES_DIR) {
  const names = new Set();
  const stack = [templatesDir];
  while (stack.length) {
    const d = stack.pop();
    let ents = [];
    try {
      ents = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of ents) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) stack.push(full);
      else if (/\.ya?ml\.tmpl$/.test(e.name)) {
        for (const m of fs.readFileSync(full, "utf8").matchAll(/^\s*-\s+name:\s*(.+?)\s*$/gm)) {
          const name = unquoteYamlStepName(m[1]);
          if (name) names.add(name);
        }
      }
    }
  }
  return names;
}

async function wcCheckIds() {
  try {
    const mod = await import(pathToFileURL(path.join(SCRIPT_DIR, "wc-check.mjs")).href);
    return new Set(mod.CHECK_IDS);
  } catch {
    return null;
  }
}

export function validateTemplateRef(tplPath, templatesDir = TEMPLATES_DIR) {
  if (!tplPath || tplPath.includes("\0") || tplPath.includes("\\") || path.isAbsolute(tplPath)) {
    return { ok: false, error: `check: invalid test template path "${tplPath}"` };
  }
  const segs = tplPath.split("/");
  if (segs.some((seg) => seg === "" || seg === "." || seg === "..")) {
    return { ok: false, error: `check: invalid test template path "${tplPath}" (no ".", "..", or empty segments)` };
  }
  const rootAbs = path.resolve(templatesDir);
  const resolved = path.resolve(rootAbs, tplPath);
  const relPath = path.relative(rootAbs, resolved);
  if (!relPath || relPath.startsWith("..") || path.isAbsolute(relPath)) {
    return { ok: false, error: `check: test template path "${tplPath}" escapes assets/templates/` };
  }
  let st;
  try {
    st = fs.statSync(resolved);
  } catch {
    return { ok: false, error: `check: test template "${tplPath}" not found under assets/templates/` };
  }
  if (!st.isFile()) {
    return { ok: false, error: `check: test template "${tplPath}" is not a regular file` };
  }
  try {
    const realRoot = fs.realpathSync(rootAbs);
    const realTarget = fs.realpathSync(resolved);
    const realRel = path.relative(realRoot, realTarget);
    if (!realRel || realRel.startsWith("..") || path.isAbsolute(realRel)) {
      return { ok: false, error: `check: test template path "${tplPath}" escapes assets/templates/` };
    }
  } catch {
    return { ok: false, error: `check: test template "${tplPath}" could not be resolved` };
  }
  return { ok: true, resolved };
}

export async function checkReferences(entries, errors, { templatesDir = TEMPLATES_DIR, wcIds = undefined } = {}) {
  const candidates = entries.filter((e) => e.id && e.checkKind && MACHINE_KINDS.has(e.checkKind));
  if (!candidates.length) return;
  let steps = null;
  let ids = wcIds;
  for (const e of candidates) {
    const at = (msg) => errors.push({ file: e.file, line: e.checkLine, msg });
    const isCore = /^WCM?-/.test(e.id);
    if (e.checkKind === "test-template") {
      const vr = validateTemplateRef(e.checkRef, templatesDir);
      if (!vr.ok) at(vr.error);
    } else if (e.checkKind === "ci" && isCore) {
      if (!steps) steps = templateStepNames(templatesDir);
      if (!steps.has(e.checkRef)) at(`check: no step named "${e.checkRef}" in assets/templates/*.yml.tmpl`);
    } else if (e.checkKind === "grep") {
      if (ids === undefined) ids = await wcCheckIds();
      if (!ids) at("check: scripts/wc-check.mjs could not be loaded to verify grep IDs");
      else {
        for (const id of e.checkRef.split(",").map((x) => x.trim())) {
          if (!ids.has(id)) at(`check: "${id}" is not a wc-check ID (wc-check.mjs --list)`);
        }
      }
    }
  }
}

async function cmdLint(opts) {
  const paths = opts.positional.length ? opts.positional : [DEFAULT_DIR];
  const { files, entries, errors } = loadAll(paths);
  await checkReferences(entries, errors);

  // Enforce global ID uniqueness across active + archived/ + unsupported/
  const seen = new Map();
  for (const e of entries) {
    if (e.id && !seen.has(e.id)) seen.set(e.id, e);
  }
  const { archivedFiles, unsupportedFiles } = collectRetiredFiles(paths, files);
  for (const f of [...archivedFiles, ...unsupportedFiles]) {
    const r = parseRetiredFile(f);
    errors.push(...r.errors);
    for (const item of r.ids) {
      if (seen.has(item.id)) {
        const first = seen.get(item.id);
        errors.push({ file: item.file, line: item.line, msg: `duplicate ID ${item.id} (first at ${rel(first.file)}:${first.line})` });
      } else {
        seen.set(item.id, item);
      }
    }
  }

  if (!files.length) errors.push({ file: null, line: 0, msg: "no pitfall files found" });
  if (errors.length) {
    printErrors(errors);
    console.log(`${errors.length} problem(s) in ${files.length} file(s)`);
    return 1;
  }
  const bySev = Object.fromEntries(SEVERITIES.map((s) => [s, 0]));
  for (const e of entries) bySev[e.severity]++;
  const sev = SEVERITIES.map((s) => `${s} ${bySev[s]}`).join(", ");
  const machine = entries.filter((e) => MACHINE_KINDS.has(e.checkKind)).length;
  console.log(`ok: ${entries.length} entries in ${files.length} file(s) (${sev}; ${machine} machine-checked)`);
  return 0;
}

export function fileWeights(changed) {
  // topic basename -> weight; keywords from file names for matching entry text
  const topics = new Map();
  const keywords = new Set();
  for (const raw of changed) {
    const f = raw.trim().replace(/^\.\//, "");
    if (!f) continue;
    for (const r of FILE_TOPICS) if (r.re.test(f)) for (const t of r.topics) topics.set(t, 1);
    const base = path.posix.basename(f);
    const stem = base.replace(/\.[^.]+$/, "");
    if (base.includes(".")) keywords.add(base.toLowerCase());
    if (stem.length >= 4 && !GENERIC_STEMS.has(stem.toLowerCase())) keywords.add(stem.toLowerCase());
  }
  return { topics, keywords };
}

function entryWeight(e, w) {
  if (!w) return 0;
  let score = w.topics.has(path.basename(e.file, ".md")) ? 2 : 0;
  const text = `${e.title} ${e.fields.rule ?? ""} ${e.fields.check ?? ""}`.toLowerCase();
  for (const k of w.keywords) {
    const re = new RegExp(`(^|[^a-z0-9_-])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9_-]|$)`);
    if (re.test(text)) {
      score += 1;
      break;
    }
  }
  return score;
}

// Severity first; within a severity, round-robin across topic files (weighted topics take
// two per round), weighted entries first within their topic.
function selectBudget(hits, limit, weights) {
  if (limit === Infinity || hits.length <= limit) return hits;
  const chosen = [];
  for (const sev of SEVERITIES) {
    if (chosen.length >= limit) break;
    const group = hits.filter((e) => e.severity === sev);
    const byTopic = new Map();
    for (const e of group) {
      const t = e.file;
      if (!byTopic.has(t)) byTopic.set(t, []);
      byTopic.get(t).push(e);
    }
    const queues = [...byTopic.entries()].map(([t, list], order) => {
      const scored = list.map((e, i) => ({ e, i, w: entryWeight(e, weights) })).sort((a, b) => b.w - a.w || a.i - b.i);
      return { t, order, max: scored[0].w, items: scored.map((x) => x.e) };
    });
    queues.sort((a, b) => b.max - a.max || a.order - b.order);
    while (chosen.length < limit && queues.some((q) => q.items.length)) {
      for (const q of queues) {
        const take = q.max > 0 ? 2 : 1;
        for (let k = 0; k < take && q.items.length && chosen.length < limit; k++) chosen.push(q.items.shift());
        if (chosen.length >= limit) break;
      }
    }
  }
  const keep = new Set(chosen);
  return hits.filter((e) => keep.has(e));
}

function cmdQuery(opts) {
  const paths = [...(opts.noDefault ? [] : [DEFAULT_DIR]), ...opts.positional];
  if (!paths.length) throw new Error("no paths to read (--no-default without paths)");
  const format = opts.format || "list";
  if (!["list", "full", "json"].includes(format)) throw new Error(`--format must be list, full or json`);
  if (opts.category) {
    const v = validateApplies(opts.category);
    if (v.errs.length || opts.category.includes(",") || opts.category === "any")
      throw new Error(`invalid --category "${opts.category}"`);
  }
  const traits = opts.traits ? splitList(opts.traits).filter(Boolean) : [];
  if (traits.some((t) => !TRAITS.includes(t))) throw new Error(`invalid --traits "${opts.traits}" (use ${TRAITS.join(", ")})`);
  const phaseArg = opts.phase && opts.phase !== "any" ? splitList(opts.phase) : null;
  if (phaseArg && phaseArg.some((p) => !PHASES.includes(p))) throw new Error(`invalid --phase "${opts.phase}"`);
  const phases = phaseArg ? [...new Set(phaseArg.flatMap((p) => PHASE_ALIASES[p] || [p]))] : null;
  const stacks = opts.stack ? splitList(opts.stack) : null;
  const sevs = opts.severity ? splitList(opts.severity) : null;
  if (sevs && sevs.some((s) => !SEVERITIES.includes(s))) throw new Error(`invalid --severity "${opts.severity}"`);
  const kinds = opts.kind !== undefined ? splitList(opts.kind).filter(Boolean) : null;
  if (opts.kind !== undefined && (!kinds || !kinds.length)) {
    throw new Error(`invalid --kind "${opts.kind}" (use ${QUERY_KINDS.join(", ")})`);
  }
  if (kinds && kinds.some((k) => !QUERY_KINDS.includes(k))) {
    throw new Error(`invalid --kind "${opts.kind}" (use ${QUERY_KINDS.join(", ")})`);
  }
  const kindSet = kinds ? new Set(kinds) : null;

  let limit = DEFAULT_LIMIT;
  if (opts.limit !== undefined) {
    if (!/^[1-9]\d*$/.test(opts.limit)) throw new Error(`--limit must be a positive integer`);
    limit = Number(opts.limit);
  }
  if (opts.all) limit = Infinity;
  const weights = opts.files ? fileWeights(splitList(opts.files)) : null;

  const { entries, errors } = loadAll(paths);
  if (errors.length) {
    console.error(`warning: ${errors.length} lint problem(s); malformed entries skipped (run lint)`);
  }
  const kindMatches = (e) => {
    if (!kindSet) return true;
    if (kindSet.has(e.checkKind)) return true;
    // `--kind test` matches project-authored `test` AND considers `test-template`
    // (which is then machine-excluded unless `--include-machine` is also passed).
    if (e.checkKind === "test-template" && kindSet.has("test")) return true;
    return false;
  };
  const isExcludedMachine = (e) => {
    if (opts.includeMachine) return false;
    if (!MACHINE_KINDS.has(e.checkKind)) return false;
    // Explicitly requesting a machine kind (--kind ci, --kind grep, --kind test-template) shows it.
    if (kindSet && kindSet.has(e.checkKind)) return false;
    return true;
  };

  const order = (e) => SEVERITIES.indexOf(e.severity);
  const matched = entries
    .filter((e) => e.ok)
    .filter((e) => categoryMatches(e.applies, opts.category, traits))
    .filter((e) => listMatches(e.phase, phases))
    .filter((e) => listMatches(e.stack, stacks))
    .filter((e) => !sevs || sevs.includes(e.severity))
    .filter((e) => kindMatches(e))
    .map((e, idx) => ({ e, idx }))
    .sort((a, b) => order(a.e) - order(b.e) || a.idx - b.idx)
    .map((x) => x.e);
  const machine = matched.filter(isExcludedMachine);
  const hits = matched.filter((e) => !isExcludedMachine(e));
  const shown = selectBudget(hits, limit, weights);
  const omitted = hits.length - shown.length;
  const note = omitted > 0 ? `(+${omitted} omitted; run with --all)` : null;

  if (format === "json") {
    const out = {
      entries: shown.map((e) => ({
        id: e.id, title: e.title, severity: e.severity, applies: e.applies, phase: e.phase, stack: e.stack,
        checkKind: e.checkKind, machineChecked: Boolean(e.machineChecked), ...e.fields, file: rel(e.file), line: e.line,
      })),
      shown: shown.length, matched: matched.length, machineExcluded: machine.length, omitted, omittedNote: note,
    };
    process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
  } else {
    if (format === "list") {
      for (const e of shown) console.log(`${e.id} ${e.severity} ${e.title} (${rel(e.file)}:${e.line})`);
    } else if (shown.length) {
      console.log(shown.map((e) => e.text).join("\n\n"));
    }
    if (note) console.log(format === "full" ? `\n${note}` : note);
  }
  console.error(
    `${shown.length} shown of ${matched.length} matching entr${matched.length === 1 ? "y" : "ies"}` +
      (machine.length ? `; ${machine.length} machine-checked left to CI (--include-machine)` : "") +
      (omitted ? `; ${omitted} omitted by the budget (--all)` : ""));
  return 0;
}

function emptySevCounts() {
  return Object.fromEntries(SEVERITIES.map((s) => [s, 0]));
}

function emptyKindCounts() {
  return Object.fromEntries(QUERY_KINDS.map((k) => [k, 0]));
}

export function computeStats(paths = [DEFAULT_DIR]) {
  const { files, entries, errors, problems } = loadAll(paths);
  if (problems.length) throw new Error(problems.join("; "));
  if (!files.length) throw new Error("no pitfall files found");

  const valid = entries.filter((e) => e.ok);
  const byFileMap = new Map(
    files.map((f) => [
      f,
      {
        file: path.basename(f),
        path: rel(f),
        total: 0,
        bySeverity: emptySevCounts(),
        byKind: emptyKindCounts(),
        machineChecked: 0,
        humanChecked: 0,
      },
    ]),
  );

  const bySeverity = emptySevCounts();
  const byKind = emptyKindCounts();
  let machineChecked = 0;
  let humanChecked = 0;

  for (const e of valid) {
    const fRec = byFileMap.get(e.file);
    if (fRec) {
      fRec.total++;
      if (e.severity in fRec.bySeverity) fRec.bySeverity[e.severity]++;
      if (e.checkKind in fRec.byKind) fRec.byKind[e.checkKind]++;
      if (MACHINE_KINDS.has(e.checkKind)) fRec.machineChecked++;
      else fRec.humanChecked++;
    }
    if (e.severity in bySeverity) bySeverity[e.severity]++;
    if (e.checkKind in byKind) byKind[e.checkKind]++;
    if (MACHINE_KINDS.has(e.checkKind)) machineChecked++;
    else humanChecked++;
  }

  const { archivedFiles, unsupportedFiles } = collectRetiredFiles(paths, files);
  const summarizeRetired = (rFiles) => {
    const list = [];
    let count = 0;
    for (const f of rFiles) {
      const r = parseRetiredFile(f);
      list.push({ file: path.basename(f), path: rel(f), count: r.ids.length });
      count += r.ids.length;
    }
    return { count, files: list };
  };
  const archived = summarizeRetired(archivedFiles);
  const unsupported = summarizeRetired(unsupportedFiles);

  return {
    stats: {
      total: valid.length,
      files: [...byFileMap.values()],
      bySeverity,
      byKind,
      machineChecked,
      humanChecked,
      archived,
      unsupported,
      totalReservedIds: valid.length + archived.count + unsupported.count,
    },
    errors,
  };
}

function cmdStats(opts) {
  const paths = opts.positional.length ? opts.positional : [DEFAULT_DIR];
  const { stats, errors } = computeStats(paths);
  if (errors.length) {
    console.error(`warning: ${errors.length} lint problem(s); malformed entries skipped (run lint)`);
  }
  if (opts.json) {
    process.stdout.write(`${JSON.stringify(stats, null, 2)}\n`);
    return 0;
  }
  const nameW = Math.max(10, ...stats.files.map((f) => f.file.length)) + 2;
  const pad = (v, w = 6) => String(v).padStart(w);
  console.log(
    `${"File".padEnd(nameW)}${pad("Total")}${pad("P0", 5)}${pad("P1", 5)}${pad("P2", 5)}${pad("P3", 5)}${pad("Mach", 6)}${pad("Vis", 6)}`,
  );
  console.log("-".repeat(nameW + 38));
  for (const f of stats.files) {
    console.log(
      `${f.file.padEnd(nameW)}${pad(f.total)}${pad(f.bySeverity.P0, 5)}${pad(f.bySeverity.P1, 5)}${pad(f.bySeverity.P2, 5)}${pad(f.bySeverity.P3, 5)}${pad(f.machineChecked, 6)}${pad(f.humanChecked, 6)}`,
    );
  }
  console.log("-".repeat(nameW + 38));
  console.log(
    `${"Total".padEnd(nameW)}${pad(stats.total)}${pad(stats.bySeverity.P0, 5)}${pad(stats.bySeverity.P1, 5)}${pad(stats.bySeverity.P2, 5)}${pad(stats.bySeverity.P3, 5)}${pad(stats.machineChecked, 6)}${pad(stats.humanChecked, 6)}`,
  );
  console.log("");
  console.log(`Severity:        ${SEVERITIES.map((s) => `${s} ${stats.bySeverity[s]}`).join(", ")}`);
  console.log(`Check kinds:     ${QUERY_KINDS.map((k) => `${k} ${stats.byKind[k]}`).join(", ")}`);
  console.log(`Machine-checked: ${stats.machineChecked} (ci + grep + test-template) | Query-visible: ${stats.humanChecked} (test + review + owner)`);
  console.log(
    `Archived:        ${stats.archived.count} (${stats.archived.files.length} file(s)) | Unsupported: ${stats.unsupported.count} (${stats.unsupported.files.length} file(s)) | Total reserved IDs: ${stats.totalReservedIds}`,
  );
  return 0;
}

async function main() {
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
    if (cmd === "lint") return await cmdLint(opts);
    if (cmd === "query") return cmdQuery(opts);
    if (cmd === "stats") return cmdStats(opts);
    throw new Error(`unknown command "${cmd}"`);
  } catch (e) {
    console.error(`error: ${e.message}\nRun with --help for usage.`);
    return 2;
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = await main();
}
