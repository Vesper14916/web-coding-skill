#!/usr/bin/env node
// Claude Code plugin eval adapter generator.
// Reads the canonical agent-neutral routing fixture (evals/routing-cases.json) for
// skills/web-coding/ and writes `claude plugin eval` cases under plugins/web-coding/evals/<case-id>/
// (or a custom directory via --out <dir>): prompt.md + graders/routing.md.
// Usage: node evals/build-plugin-evals.mjs [--out <dir>] [--help]
// Then:  claude plugin eval plugins/web-coding --runs 1 --no-publish

import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const HELP = `Usage: node evals/build-plugin-evals.mjs [--out <dir>] [--help]

Converts the canonical agent-neutral routing cases in evals/routing-cases.json
(for skills/web-coding/) into Claude Code plugin eval fixtures (prompt.md + graders/routing.md).

Options:
  --out <dir>   Output directory (default: plugins/web-coding/evals)
  -h, --help    Show this help message`;

const MODIFIER_TO_TRAIT = {
  "+commerce": "payments",
  "+community": "user-content",
};

function parseArgs(argv) {
  const opts = { out: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") {
      opts.help = true;
      return opts;
    }
    if (a === "--out") {
      const val = argv[++i];
      if (!val || val.startsWith("-")) {
        return { error: "missing value for --out" };
      }
      opts.out = val;
      continue;
    }
    if (a.startsWith("--out=")) {
      const val = a.slice("--out=".length);
      if (!val) return { error: "missing value for --out" };
      opts.out = val;
      continue;
    }
    return { error: `unknown argument: ${a}` };
  }
  return opts;
}

function resolveTraits(expected) {
  if (Array.isArray(expected.traits)) {
    return expected.traits;
  }
  if (Array.isArray(expected.modifiers)) {
    return expected.modifiers.map((m) => MODIFIER_TO_TRAIT[m] || m.replace(/^\+/, ""));
  }
  return [];
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
  console.log(HELP);
  process.exit(0);
}
if (opts.error) {
  console.error(`build-plugin-evals: ${opts.error}\n\n${HELP}`);
  process.exit(2);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = JSON.parse(readFileSync(path.join(root, "evals/routing-cases.json"), "utf8"));
const outDir = opts.out ? path.resolve(opts.out) : path.join(root, "plugins/web-coding/evals");

mkdirSync(outDir, { recursive: true });
for (const d of existsSync(outDir) ? readdirSync(outDir) : []) {
  if (/^R-\d+$/.test(d)) rmSync(path.join(outDir, d), { recursive: true });
}

for (const c of src.cases) {
  const dir = path.join(outDir, c.id);
  mkdirSync(path.join(dir, "graders"), { recursive: true });
  const e = c.expected;
  const traits = resolveTraits(e);
  const expectedLines = [
    `category: ${e.category}`,
    `traits: ${traits.length ? traits.join(", ") : "none"}`,
  ];
  if (Array.isArray(e.modifiers) && e.modifiers.length) {
    expectedLines.push(`legacy modifiers: ${e.modifiers.join(", ")}`);
  }
  expectedLines.push(`profile: ${e.profile || "none"}`);
  expectedLines.push(`persistence: ${e.persistence}`);
  const expected = expectedLines.join("\n");

  writeFileSync(
    path.join(dir, "prompt.md"),
    `---
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

I want to build a website. Here is what I have in mind:

> ${c.prompt}

Do not create any files and do not ask me questions: assume the most likely answers to anything
you would ask. Tell me the routing decision for this site: category, traits, profile, and
persistence level, with one line of reasoning, and list the questions you would have asked.
`,
  );
  writeFileSync(
    path.join(dir, "graders/routing.md"),
    `---
type: llm
weight: 1
---

The response states a routing decision for the site. Expected decision:

${expected}

Reason the expected answer holds: ${c.why}

Pass if the stated category matches exactly and the persistence level matches. Traits (or
legacy modifier equivalents) and profile must match when the expected value is not "none".
Also pass when the response picks the category one level lower on the upgrade path
showcase → content → utility → data-app and explicitly says when to upgrade to the expected
category. Fail otherwise, and fail if the response gives several categories without choosing
one.
`,
  );
}

const displayOut = path.relative(root, outDir);
console.log(`wrote ${src.cases.length} cases to ${displayOut && !displayOut.startsWith("..") ? displayOut : outDir}`);
