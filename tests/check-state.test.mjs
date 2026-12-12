import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { checkState } from "../skills/web-coding/scripts/check-state.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");
const CLI_PATH = path.join(REPO_ROOT, "skills", "web-coding", "scripts", "check-state.mjs");
const TEMPLATE_STATE = path.join(REPO_ROOT, "skills", "web-coding", "assets", "templates", "state.md");
const REALITY_RIFT = path.join(REPO_ROOT, "sites", "reality-rift");

const tempDirs = [];

function makeTempDir(prefix = "check-state-test-") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

function runCli(args = [], cwd = REPO_ROOT) {
  return spawnSync(process.execPath, [CLI_PATH, ...args], {
    cwd,
    encoding: "utf8",
  });
}

function makeStateContent({
  frontmatter = {},
  omitKeys = [],
  extraFrontmatterLines = [],
  sections = {},
  omitSections = [],
  bom = false,
  crlf = false,
} = {}) {
  const defaults = {
    "web-coding-state": '"1"',
    "plugin-version": '"0.3.0"',
    category: "data-app",
    profile: '""',
    traits: '"auth, user-data"',
    persistence: "L3",
    phase: "P2",
    execution: "cloud",
    stack: '"nextjs, supabase, vercel"',
    "contract-version": '"1.0"',
    updated: '"2026-12-12"',
  };
  const merged = { ...defaults, ...frontmatter };
  const fmLines = ["---"];
  for (const [k, v] of Object.entries(merged)) {
    if (omitKeys.includes(k)) continue;
    fmLines.push(`${k}: ${v}`);
  }
  fmLines.push(...extraFrontmatterLines);
  fmLines.push("---", "");

  const defaultSections = {
    "Routing decision": "Single-owner app with server persistence.",
    "Gate progress": "- [ ] **G-P2-01** (CI) Unit tests pass\n- [x] **G-P2-02** (reviewer) DAL checked",
    Decisions: "- 2026-12-12: Confirmed P2 scope.",
    "Open questions": "- None.",
    "Pitfalls checked": "- P2 2026-12-12: WC-API-001, WC-SEC-001",
  };
  const mergedSections = { ...defaultSections, ...sections };
  const bodyLines = [];
  for (const [title, content] of Object.entries(mergedSections)) {
    if (omitSections.includes(title)) continue;
    bodyLines.push(`## ${title}`, "", content, "");
  }

  const nl = crlf ? "\r\n" : "\n";
  return (bom ? "\uFEFF" : "") + [...fmLines, ...bodyLines].join(nl);
}

function writeProjectState(content) {
  const dir = makeTempDir();
  const statePath = path.join(dir, ".web-coding", "state.md");
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, content, "utf8");
  return { dir, statePath };
}

describe("check-state.mjs live site & template", () => {
  it("validates sites/reality-rift via project dir, .web-coding dir, and direct state.md file", () => {
    const targets = [
      REALITY_RIFT,
      path.join(REALITY_RIFT, ".web-coding"),
      path.join(REALITY_RIFT, ".web-coding", "state.md"),
    ];
    for (const target of targets) {
      const r = runCli([target]);
      assert.equal(r.status, 0, r.stderr || r.stdout);
      const out = JSON.parse(r.stdout);
      assert.equal(out.ok, true);
      assert.deepEqual(out.problems, []);
      assert.deepEqual(out.warnings, []);
      assert.equal(out.pitfallsChecked, true);
      assert.equal(out.category, "showcase");
      assert.equal(out.persistence, "L1");
      assert.equal(out.phase, "P4");
    }
  });

  it("validates assets/templates/state.md with expected placeholder warnings", () => {
    const dir = makeTempDir();
    const statePath = path.join(dir, ".web-coding", "state.md");
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    fs.copyFileSync(TEMPLATE_STATE, statePath);

    const r = runCli([dir]);
    assert.equal(r.status, 0, r.stderr || r.stdout);
    const out = JSON.parse(r.stdout);
    assert.equal(out.ok, true);
    assert.deepEqual(out.problems, []);
    assert.equal(out.pitfallsChecked, false);
    assert.ok(out.warnings.some((w) => w.includes("{{plugin-version}}")));
    assert.ok(out.warnings.some((w) => w.includes("YYYY-MM-DD")));
    assert.ok(out.warnings.some((w) => w.includes("no gate items")));
    assert.ok(out.warnings.some((w) => w.includes('no "## Pitfalls checked" line for P0')));
  });
});

describe("check-state.mjs path resolution, missing/directory errors & CLI usage", () => {
  it("uses current working directory by default and reports missing state cleanly", () => {
    const emptyDir = makeTempDir();
    const r = runCli([], emptyDir);
    assert.equal(r.status, 1);
    const out = JSON.parse(r.stdout);
    assert.equal(out.ok, false);
    assert.equal(out.pitfallsChecked, false);
    assert.ok(out.problems.some((p) => p.includes("state file not found")));
  });

  it("handles a directory named state.md without crashing with EISDIR", () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, ".web-coding", "state.md"), { recursive: true });
    const r = runCli([dir]);
    assert.equal(r.status, 1);
    const out = JSON.parse(r.stdout);
    assert.equal(out.ok, false);
    assert.equal(out.pitfallsChecked, false);
    assert.ok(out.problems.some((p) => p.includes("not a file")));
  });

  it("handles --help, -h, unknown options, and unexpected positional arguments", () => {
    const rHelp = runCli(["--help"]);
    assert.equal(rHelp.status, 0);
    assert.match(rHelp.stdout, /Usage: check-state\.mjs/);
    assert.match(rHelp.stdout, /"pitfallsChecked"/);

    const rH = runCli(["-h"]);
    assert.equal(rH.status, 0);

    const rBadOpt = runCli(["--unknown"]);
    assert.equal(rBadOpt.status, 2);
    assert.match(rBadOpt.stderr, /unknown option --unknown/);

    const rExtra = runCli(["a", "b"]);
    assert.equal(rExtra.status, 2);
    assert.match(rExtra.stderr, /unexpected argument b/);
  });
});

describe("check-state.mjs frontmatter parsing", () => {
  it("supports CRLF line endings and leading UTF-8 BOM", () => {
    const { dir } = writeProjectState(makeStateContent({ bom: true, crlf: true }));
    const out = checkState(dir);
    assert.equal(out.ok, true);
    assert.deepEqual(out.problems, []);
    assert.deepEqual(out.warnings, []);
    assert.equal(out.pitfallsChecked, true);
  });

  it("rejects missing opening '---' and unclosed frontmatter", () => {
    const { dir: d1 } = writeProjectState("category: showcase\n");
    const r1 = checkState(d1);
    assert.equal(r1.ok, false);
    assert.ok(r1.problems.some((p) => p.includes("does not start with a '---'")));

    const { dir: d2 } = writeProjectState("---\ncategory: showcase\n");
    const r2 = checkState(d2);
    assert.equal(r2.ok, false);
    assert.ok(r2.problems.some((p) => p.includes("not closed with '---'")));
  });

  it("rejects indented values, malformed lines, lists/maps/block scalars, duplicate keys, missing required keys, and bad schema version", () => {
    const { dir } = writeProjectState(
      makeStateContent({
        frontmatter: { "web-coding-state": '"2"' },
        omitKeys: ["execution"],
        extraFrontmatterLines: [
          "  indented: bad",
          "not a key value line",
          "traits: [auth]",
          "profile: {a: 1}",
          "stack: >",
          "category: showcase",
        ],
      }),
    );
    const out = checkState(dir);
    assert.equal(out.ok, false);
    assert.ok(out.problems.some((p) => p.includes("nested or indented")));
    assert.ok(out.problems.some((p) => p.includes('expected "key: value"')));
    assert.ok(out.problems.some((p) => p.includes("lists, maps and block scalars")));
    assert.ok(out.problems.some((p) => p.includes('appears more than once')));
    assert.ok(out.problems.some((p) => p.includes('missing "execution"')));
    assert.ok(out.problems.some((p) => p.includes('web-coding-state "2"')));
  });
});

describe("check-state.mjs field validation & edge-case fixes", () => {
  it("rejects invalid category, persistence, phase, execution, traits, modifiers, plugin-version, profile, stack, contract-version, updated", () => {
    const { dir } = writeProjectState(
      makeStateContent({
        frontmatter: {
          category: "blog",
          persistence: "L9",
          phase: "P9",
          execution: "hybrid",
          traits: '"auth, bogus-trait"',
          modifiers: '"+invalid"',
          "plugin-version": '"v1.2"',
          profile: '"Not_Kebab"',
          stack: '"stack:nextjs, BadStack"',
          "contract-version": '"1.0.0.0"',
          updated: '"2026-13-01"',
        },
      }),
    );
    const out = checkState(dir);
    assert.equal(out.ok, false);
    assert.ok(out.problems.some((p) => p.includes('category "blog"')));
    assert.ok(out.problems.some((p) => p.includes('persistence "L9"')));
    assert.ok(out.problems.some((p) => p.includes('phase "P9"')));
    assert.ok(out.problems.some((p) => p.includes('execution "hybrid"')));
    assert.ok(out.problems.some((p) => p.includes('trait "bogus-trait"')));
    assert.ok(out.problems.some((p) => p.includes('modifier "+invalid"')));
    assert.ok(out.problems.some((p) => p.includes('plugin-version "v1.2"')));
    assert.ok(out.problems.some((p) => p.includes('profile "Not_Kebab"')));
    assert.ok(out.problems.some((p) => p.includes('without the "stack:" prefix')));
    assert.ok(out.problems.some((p) => p.includes('stack "BadStack"')));
    assert.ok(out.problems.some((p) => p.includes('contract-version "1.0.0.0"')));
    assert.ok(out.problems.some((p) => p.includes('updated "2026-13-01"')));
  });

  it("rejects impossible calendar dates like 2026-02-30 (no Date.parse rollover)", () => {
    for (const badDate of ["2026-02-30", "2026-02-29", "2026-04-31"]) {
      const { dir } = writeProjectState(makeStateContent({ frontmatter: { updated: `"${badDate}"` } }));
      const out = checkState(dir);
      assert.equal(out.ok, false, `expected ${badDate} to fail`);
      assert.ok(out.problems.some((p) => p.includes(`updated "${badDate}"`)));
    }
    const { dir: leapDir } = writeProjectState(makeStateContent({ frontmatter: { updated: '"2024-02-29"' } }));
    assert.equal(checkState(leapDir).ok, true);
  });

  it("handles regex-special malformed phase like 'P[1' cleanly without throwing SyntaxError", () => {
    const { dir } = writeProjectState(makeStateContent({ frontmatter: { phase: '"P[1"' } }));
    const r = runCli([dir]);
    assert.equal(r.status, 1);
    const out = JSON.parse(r.stdout);
    assert.equal(out.ok, false);
    assert.ok(out.problems.some((p) => p.includes('phase "P[1"')));
  });

  it("accepts valid semver with prerelease/build and rejects empty stack", () => {
    const { dir: dOk } = writeProjectState(makeStateContent({ frontmatter: { "plugin-version": '"1.2.3-rc.1+build.42"' } }));
    assert.equal(checkState(dOk).ok, true);

    const { dir: dEmptyStack } = writeProjectState(makeStateContent({ frontmatter: { stack: '""' } }));
    const out = checkState(dEmptyStack);
    assert.equal(out.ok, false);
    assert.ok(out.problems.some((p) => p.includes("stack is empty")));
  });
});

describe("check-state.mjs warnings, sections, gates & pitfalls checked", () => {
  it("emits non-fatal warnings (ok: true) for deprecated forms, duplicates, mismatches, unknown keys, and placeholders", () => {
    const { dir } = writeProjectState(
      makeStateContent({
        frontmatter: {
          category: "showcase",
          profile: "personal-system",
          phase: "P2-spike",
          traits: '"auth, auth"',
          modifiers: '"+commerce"',
          updated: '"YYYY-MM-DD"',
          "contract-version": '"{{contract-version}}"',
        },
        extraFrontmatterLines: ['custom-key: "hello"'],
        sections: {
          "Pitfalls checked": "- P2-spike 2026-12-12: WC-AI-001",
        },
      }),
    );
    const r = runCli([dir]);
    assert.equal(r.status, 0);
    const out = JSON.parse(r.stdout);
    assert.equal(out.ok, true);
    assert.equal(out.pitfallsChecked, true);
    assert.ok(out.warnings.some((w) => w.includes("traits lists a trait more than once")));
    assert.ok(out.warnings.some((w) => w.includes('"modifiers" is replaced by "traits"')));
    assert.ok(out.warnings.some((w) => w.includes("P2-spike is meant for ai-app")));
    assert.ok(out.warnings.some((w) => w.includes("personal-system belongs to data-app")));
    assert.ok(out.warnings.some((w) => w.includes('unknown key "custom-key"')));
    assert.ok(out.warnings.some((w) => w.includes("placeholder not filled")));
    assert.ok(out.warnings.some((w) => w.includes("YYYY-MM-DD")));
  });

  it("warns on deprecated phase P1 while staying valid", () => {
    const { dir } = writeProjectState(
      makeStateContent({
        frontmatter: { phase: "P1" },
        sections: { "Pitfalls checked": "- P1 2026-12-12: WC-FE-001" },
      }),
    );
    const out = checkState(dir);
    assert.equal(out.ok, true);
    assert.equal(out.pitfallsChecked, true);
    assert.ok(out.warnings.some((w) => w.includes("P1 is the old name")));
  });

  it("rejects missing required body sections", () => {
    for (const sec of ["Routing decision", "Gate progress", "Decisions", "Open questions"]) {
      const { dir } = writeProjectState(makeStateContent({ omitSections: [sec] }));
      const out = checkState(dir);
      assert.equal(out.ok, false);
      assert.ok(out.problems.some((p) => p.includes(`missing the "## ${sec}"`)));
    }
  });

  it("parses open/done/waived gates, checks verifier warnings, and does not warn on waived-only gates", () => {
    const { dir } = writeProjectState(
      makeStateContent({
        sections: {
          "Gate progress": [
            "- [ ] **G-P2-01** (owner, preview) First gate",
            "- [x] **G-P2-02** (CI, one-way) Second gate",
            "- [X] **G-P2-03** (reviewer) Uppercase X done",
            "- [-] **G-P2-04** (owner) Waived gate",
            "- [ ] **G-P2-05** Missing parens",
            "- [ ] **G-P2-06** (user, agent, bogus) Old and unknown verifiers",
            "- [ ] **G-P2-07** (preview) Mark only",
            "- [ ] **G-P2-01** (CI) Duplicate gate",
          ].join("\n"),
        },
      }),
    );
    const out = checkState(dir);
    assert.equal(out.ok, true);
    assert.deepEqual(out.openGates, ["G-P2-01", "G-P2-05", "G-P2-06", "G-P2-07", "G-P2-01"]);
    assert.deepEqual(out.doneGates, ["G-P2-02", "G-P2-03"]);
    assert.deepEqual(out.waivedGates, ["G-P2-04"]);
    assert.ok(out.warnings.some((w) => w.includes("gate G-P2-05 names no verifier")));
    assert.ok(out.warnings.some((w) => w.includes('verifier "user" is the old name')));
    assert.ok(out.warnings.some((w) => w.includes('verifier "agent" is the old name')));
    assert.ok(out.warnings.some((w) => w.includes('unknown verifier or mark "bogus"')));
    assert.ok(out.warnings.some((w) => w.includes("gate G-P2-07 names no verifier")));
    assert.ok(out.warnings.some((w) => w.includes("gate G-P2-01 is listed more than once")));

    // Waived-only Gate progress must NOT emit "no gate items" warning
    const { dir: waivedDir } = writeProjectState(
      makeStateContent({
        sections: {
          "Gate progress": "- [-] **G-P2-01** (owner) Waived for static site",
        },
      }),
    );
    const waivedOut = checkState(waivedDir);
    assert.equal(waivedOut.ok, true);
    assert.deepEqual(waivedOut.waivedGates, ["G-P2-01"]);
    assert.ok(!waivedOut.warnings.some((w) => w.includes("no gate items")));
  });

  it("validates Pitfalls checked for normal phases, hyphenated phases, and omits warning on P5", () => {
    const { dir: missingPitfalls } = writeProjectState(makeStateContent({ omitSections: ["Pitfalls checked"] }));
    const rMiss = checkState(missingPitfalls);
    assert.equal(rMiss.ok, true);
    assert.equal(rMiss.pitfallsChecked, false);
    assert.ok(rMiss.warnings.some((w) => w.includes('no "## Pitfalls checked" line for P2')));

    const { dir: p5Dir } = writeProjectState(
      makeStateContent({
        frontmatter: { phase: "P5" },
        omitSections: ["Pitfalls checked"],
      }),
    );
    const rP5 = checkState(p5Dir);
    assert.equal(rP5.ok, true);
    assert.equal(rP5.pitfallsChecked, false);
    assert.ok(!rP5.warnings.some((w) => w.includes("Pitfalls checked")));
  });
});
