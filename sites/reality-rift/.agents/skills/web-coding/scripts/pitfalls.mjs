#!/usr/bin/env node
// pitfalls.mjs: lint and query the web-coding pitfall base.
// Node >= 20, standard library only. Entry format: CONTRIBUTING.md, "Pitfall entries".

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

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
const CHECK_KINDS = ["ci", "test", "grep", "review", "owner"];
const MACHINE_KINDS = new Set(["ci", "test", "grep"]);
const DEFAULT_LIMIT = 15;
const TEMPLATES_DIR = path.resolve(SCRIPT_DIR, "..", "assets", "templates");

// --files: changed paths that point at topic files. Each rule: a path pattern and the topic
// files (basenames) whose entries are weighted up when a changed path matches.
const FILE_TOPICS = [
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
  { re: /^(AGENTS\.md|CLAUDE\.md)$|^\.claude\/|^\.web-coding\//, topics: ["remote-workflow", "docs-process"] },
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
  for core entries, the check kind, and at most one paragraph after the fields.

  Check kinds: a check may start with "ci:", "test:", "grep:", "review:" or
  "owner:"; no prefix counts as review. Any other "<word>:" prefix is an error.
  For core entries (WC-, WCM-) the reference is verified: "ci: <step name>" must
  name a step in assets/templates/*.yml.tmpl, "grep: <id>[, <id>...]" must name
  wc-check IDs (scripts/wc-check.mjs --list), "test: <path>" must exist under
  assets/templates/. Notes may follow the reference after "; ".
  With no paths, lints the core pitfalls directory:
    ${DEFAULT_DIR}
  Prints "file:line: message" per problem and exits 1 if there is any.

query
  Prints the entries that match all given filters, within a budget. The core
  pitfalls directory is always included (unless --no-default); paths add more,
  for example a project's .web-coding/ directory.

  Machine-checked entries (check kind ci, test or grep) are left out by default:
  CI and wc-check enforce them. At most --limit entries are printed, chosen by
  severity first, then round-robin across topic files so one topic cannot fill
  the list; with --files, matching topics get two picks per round and matching
  entries go first within their topic. When entries are left out by the budget,
  the output ends with the line "(+N omitted; run with --all)".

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
  --format <f>       list (default): one line per entry; full: entry text;
                     json: one JSON object {"entries": [...], "shown", "matched",
                     "machineExcluded", "omitted", "omittedNote"} and nothing else
                     on stdout. omittedNote is "(+N omitted; run with --all)" or null.
  --limit <n>        Budget (default ${DEFAULT_LIMIT}).
  --all              No budget: print every matching entry.
  --include-machine  Also print ci, test and grep entries.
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
                     AGENTS.md, CLAUDE.md, .claude/, .web-coding/ ->
                     remote-workflow, docs-process; ui/, components/, app/*.tsx,
                     *.css -> frontend. Entries whose title, rule or check names a
                     changed file (e.g. middleware.ts) are weighted too.
  --no-default       Do not include the core pitfalls directory.

Summary counts (matched, machine-checked left out, omitted) go to stderr.

Exit codes: 0 ok, 1 lint problems, 2 usage error.

Examples:
  node scripts/pitfalls.mjs lint
  node scripts/pitfalls.mjs query --category data-app --phase P2 --stack nextjs,vercel
  node scripts/pitfalls.mjs query --phase P3 --severity P0 --format full .web-coding
  node scripts/pitfalls.mjs query --phase P2 --files src/middleware.ts,supabase/migrations/1.sql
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

// A check value may start with a kind: "ci: ...", "test: ...", "grep: ...", "review: ...",
// "owner: ...". No prefix counts as review. The reference is the text up to the first "; ".
function parseCheck(value) {
  const m = /^([A-Za-z][A-Za-z-]*):\s+(.*)$/.exec(value);
  if (!m) return { kind: "review", explicit: false, ref: "", rest: value };
  const kind = m[1];
  if (!CHECK_KINDS.includes(kind)) return { error: `check: unknown kind "${kind}:" (use ${CHECK_KINDS.map((k) => `${k}:`).join(", ")} or no prefix)` };
  const body = m[2].trim();
  if (!body) return { error: `check: "${kind}:" needs a value` };
  const semi = body.indexOf("; ");
  const ref = (semi >= 0 ? body.slice(0, semi) : body).trim();
  return { kind, explicit: true, ref, rest: body };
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
    if (entry.fields.check) {
      const c = parseCheck(entry.fields.check);
      if (c.error) {
        err(headLine + 5, c.error);
        entry.ok = false;
      } else {
        entry.checkKind = c.kind;
        entry.checkRef = c.ref;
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
  const withValue = new Set(["--category", "--traits", "--phase", "--stack", "--severity", "--format", "--limit", "--files"]);
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    if (a === "--help" || a === "-h") opts.help = true;
    else if (a === "--no-default") opts.noDefault = true;
    else if (a === "--all") opts.all = true;
    else if (a === "--include-machine") opts.includeMachine = true;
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

// Step names in the project workflow templates, for "ci:" references.
function templateStepNames() {
  const names = new Set();
  const stack = [TEMPLATES_DIR];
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
        for (const m of fs.readFileSync(full, "utf8").matchAll(/^\s*-\s+name:\s*(.+?)\s*$/gm)) names.add(m[1].replace(/^["']|["']$/g, ""));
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

async function checkReferences(entries, errors) {
  const core = entries.filter((e) => e.id && /^WCM?-/.test(e.id) && e.checkKind && MACHINE_KINDS.has(e.checkKind));
  if (!core.length) return;
  const steps = templateStepNames();
  const ids = await wcCheckIds();
  for (const e of core) {
    const at = (msg) => errors.push({ file: e.file, line: e.checkLine, msg });
    if (e.checkKind === "ci" && !steps.has(e.checkRef)) at(`check: no step named "${e.checkRef}" in assets/templates/*.yml.tmpl`);
    if (e.checkKind === "grep") {
      if (!ids) at("check: scripts/wc-check.mjs could not be loaded to verify grep IDs");
      else for (const id of e.checkRef.split(",").map((x) => x.trim())) if (!ids.has(id)) at(`check: "${id}" is not a wc-check ID (wc-check.mjs --list)`);
    }
    if (e.checkKind === "test" && !fs.existsSync(path.join(TEMPLATES_DIR, e.checkRef.replace(/`/g, ""))))
      at(`check: test file "${e.checkRef}" not found under assets/templates/`);
  }
}

async function cmdLint(opts) {
  const paths = opts.positional.length ? opts.positional : [DEFAULT_DIR];
  const { files, entries, errors } = loadAll(paths);
  await checkReferences(entries, errors);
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

function fileWeights(changed) {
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
  const order = (e) => SEVERITIES.indexOf(e.severity);
  const matched = entries
    .filter((e) => e.ok)
    .filter((e) => categoryMatches(e.applies, opts.category, traits))
    .filter((e) => listMatches(e.phase, phases))
    .filter((e) => listMatches(e.stack, stacks))
    .filter((e) => !sevs || sevs.includes(e.severity))
    .map((e, idx) => ({ e, idx }))
    .sort((a, b) => order(a.e) - order(b.e) || a.idx - b.idx)
    .map((x) => x.e);
  const machine = opts.includeMachine ? [] : matched.filter((e) => MACHINE_KINDS.has(e.checkKind));
  const hits = opts.includeMachine ? matched : matched.filter((e) => !MACHINE_KINDS.has(e.checkKind));
  const shown = selectBudget(hits, limit, weights);
  const omitted = hits.length - shown.length;
  const note = omitted > 0 ? `(+${omitted} omitted; run with --all)` : null;

  if (format === "json") {
    const out = {
      entries: shown.map((e) => ({
        id: e.id, title: e.title, severity: e.severity, applies: e.applies, phase: e.phase, stack: e.stack,
        checkKind: e.checkKind, ...e.fields, file: rel(e.file), line: e.line,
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
    throw new Error(`unknown command "${cmd}"`);
  } catch (e) {
    console.error(`error: ${e.message}\nRun with --help for usage.`);
    return 2;
  }
}

process.exitCode = await main();
