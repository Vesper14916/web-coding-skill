#!/usr/bin/env node
// Converts evals/routing-cases.json into `claude plugin eval` cases under
// plugins/web-coding/evals/<case-id>/ (prompt.md + graders/routing.md).
// Usage: node evals/build-plugin-evals.mjs [--help]
// Then:  claude plugin eval plugins/web-coding --runs 1 --no-publish
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

if (process.argv.includes("--help")) {
  console.log("Usage: node evals/build-plugin-evals.mjs\nRegenerates plugins/web-coding/evals/R-*/ from evals/routing-cases.json.");
  process.exit(0);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = JSON.parse(readFileSync(path.join(root, "evals/routing-cases.json"), "utf8"));
const outDir = path.join(root, "plugins/web-coding/evals");
mkdirSync(outDir, { recursive: true });
for (const d of existsSync(outDir) ? readdirSync(outDir) : []) {
  if (/^R-\d+$/.test(d)) rmSync(path.join(outDir, d), { recursive: true });
}

for (const c of src.cases) {
  const dir = path.join(outDir, c.id);
  mkdirSync(path.join(dir, "graders"), { recursive: true });
  const e = c.expected;
  const expected = [
    `category: ${e.category}`,
    `modifiers: ${e.modifiers && e.modifiers.length ? e.modifiers.join(", ") : "none"}`,
    `profile: ${e.profile || "none"}`,
    `persistence: ${e.persistence}`,
  ].join("\n");
  writeFileSync(
    path.join(dir, "prompt.md"),
    `---
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

I want to build a website. Here is what I have in mind:

> ${c.prompt}

Do not create any files and do not ask me questions: assume the most likely answers to anything
you would ask. Tell me the routing decision for this site: category, modifiers, profile, and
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

Pass if the stated category matches exactly and the persistence level matches. Modifiers and
profile must match when the expected value is not "none". Also pass when the response picks
the category one level lower on the upgrade path showcase → content → utility → data-app and
explicitly says when to upgrade to the expected category. Fail otherwise, and fail if the
response gives several categories without choosing one.
`,
  );
}
console.log(`wrote ${src.cases.length} cases to ${path.relative(root, outDir)}`);
