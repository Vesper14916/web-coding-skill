import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  REPO_ROOT,
  assertRelativeLinksExist,
  formatCmdDiag,
  parseFrontmatter,
  parseJsonStrict,
  runNode,
} from "../helpers/e2e-env.mjs";

const SYNC_SCRIPT = path.join(REPO_ROOT, "scripts/sync-skill.mjs");
const PITFALLS_SCRIPT = path.join(REPO_ROOT, "skills/web-coding/scripts/pitfalls.mjs");

// ============================================================================
// F14: Reality Rift lessons synthesis (5 tests)
// ============================================================================

test("T1-F14-1 [F14] [M4] lessons/reality-rift.md synthesizes complete v1, v2, and deploy lessons", () => {
  const lessonsPath = path.join(REPO_ROOT, "lessons/reality-rift.md");
  assert.ok(fs.existsSync(lessonsPath), "lessons/reality-rift.md must exist");
  const text = fs.readFileSync(lessonsPath, "utf8");

  const expectedTopics = [
    [/content-visibility:\s*auto/i, "content-visibility: auto"],
    [/mask-image/i, "CSS mask-image feathering"],
    [/viewport|resting/i, "resting viewport ratio critique"],
    [/wall-clock|intro/i, "wall-clock intro timing"],
    [/cacheComponents|soft-?404|\[slug\]/i, "Next 16 cacheComponents / dynamic [slug] soft-404"],
    [/EXIF|0x8825|GPS/i, "EXIF GPS 0x8825 build check"],
    [/subtree\s+split/i, "Vercel git subtree split"],
    [/parallel/i, "parallel-branch conflict rule"],
    [/\.nvmrc/i, ".nvmrc major pin"],
    [/drift|sync-skill/i, "skill copy drift prevention"],
  ];

  const missing = expectedTopics
    .filter(([re]) => !re.test(text))
    .map(([, label]) => label);
  assert.deepEqual(
    missing,
    [],
    `lessons/reality-rift.md is missing synthesized v1/v2/deploy lessons:\n  - ${missing.join("\n  - ")}`,
  );
});

test("T1-F14-2 [F14] [M4] references/categories/showcase.md incorporates v2 showcase engineering lessons", () => {
  const showcasePath = path.join(REPO_ROOT, "skills/web-coding/references/categories/showcase.md");
  const text = fs.readFileSync(showcasePath, "utf8");
  const markers = [
    [/content-visibility/i, "content-visibility"],
    [/mask-image/i, "mask-image"],
    [/viewport/i, "resting viewport check"],
    [/wall-clock|clock/i, "wall-clock timing"],
  ];
  const missing = markers.filter(([re]) => !re.test(text)).map(([, label]) => label);
  assert.deepEqual(
    missing,
    [],
    `showcase.md is missing v2 showcase lessons:\n  - ${missing.join("\n  - ")}`,
  );
});

test("T1-F14-3 [F14] [M4] pitfalls/frontend.md and deploy.md incorporate distilled Reality Rift pitfalls passing pitfalls.mjs lint", () => {
  const frontend = fs.readFileSync(
    path.join(REPO_ROOT, "skills/web-coding/references/pitfalls/frontend.md"),
    "utf8",
  );
  const deploy = fs.readFileSync(
    path.join(REPO_ROOT, "skills/web-coding/references/pitfalls/deploy.md"),
    "utf8",
  );
  const combined = frontend + "\n" + deploy;

  assert.match(combined, /cacheComponents|soft-?404|\[slug\]/i, "Expected Next 16 dynamic route / cacheComponents pitfall");
  assert.match(combined, /EXIF|GPS|0x8825/i, "Expected EXIF GPS pitfall");
  assert.match(combined, /subtree\s+split/i, "Expected Vercel git subtree split pitfall");

  const lintRes = runNode(PITFALLS_SCRIPT, ["lint", path.join(REPO_ROOT, "skills/web-coding/references/pitfalls")]);
  assert.equal(lintRes.status, 0, formatCmdDiag(lintRes, "pitfalls.mjs lint after F14"));
});

test("T1-F14-4 [F14] [M4] smoke.spec.ts.tmpl and SKILL.md reflect distilled Reality Rift operational lessons", () => {
  const smokePath = path.join(REPO_ROOT, "skills/web-coding/assets/templates/e2e/smoke.spec.ts.tmpl");
  const smokeText = fs.readFileSync(smokePath, "utf8");
  assert.ok(smokeText.trim().length > 0, "smoke.spec.ts.tmpl must be non-empty");
  assert.match(smokeText, /404|not\s*found|status/i, "smoke.spec.ts.tmpl should cover status/404 check");

  const skillText = fs.readFileSync(path.join(REPO_ROOT, "skills/web-coding/SKILL.md"), "utf8");
  assert.match(skillText, /\.nvmrc/, "SKILL.md must cover .nvmrc");
  assert.match(skillText, /sync-skill|drift|upgrade/i, "SKILL.md should note skill copy sync/drift");
});

test("T1-F14-5 [F14] [M4] lessons/README.md indexes reality-rift.md with valid relative links", () => {
  const readmePath = path.join(REPO_ROOT, "lessons/README.md");
  assert.ok(fs.existsSync(readmePath), "lessons/README.md must exist");
  const text = fs.readFileSync(readmePath, "utf8");
  assert.match(text, /reality-rift\.md/, "lessons/README.md must link to reality-rift.md");
  assertRelativeLinksExist(readmePath);
});

// ============================================================================
// F15: Multi-agent architecture & onboarding docs + full sync (5 tests)
// ============================================================================

test("T1-F15-1 [F15] [M4] docs/ARCHITECTURE.md exists and explains Layer 1 vs Layer 2 and sync model", () => {
  const archPath = path.join(REPO_ROOT, "docs/ARCHITECTURE.md");
  assert.ok(fs.existsSync(archPath), "docs/ARCHITECTURE.md must exist");
  const text = fs.readFileSync(archPath, "utf8");
  assert.ok(text.length >= 500, "docs/ARCHITECTURE.md must be substantive");
  assert.match(text, /skills\/web-coding\//);
  assert.match(text, /plugins\/web-coding\//);
  assert.match(text, /sync-skill\.mjs/);
  assert.match(text, /\.skill-manifest\.json/);
});

test("T1-F15-2 [F15] [M4] docs/AGENT_ONBOARDING.md exists and covers Antigravity, Claude Code, Codex, and Cursor", () => {
  const guidePath = path.join(REPO_ROOT, "docs/AGENT_ONBOARDING.md");
  assert.ok(fs.existsSync(guidePath), "docs/AGENT_ONBOARDING.md must exist");
  const text = fs.readFileSync(guidePath, "utf8");
  assert.ok(text.length >= 500, "docs/AGENT_ONBOARDING.md must be substantive");
  for (const agent of ["Antigravity", "Claude Code", "Codex", "Cursor"]) {
    assert.match(
      text,
      new RegExp(agent, "i"),
      `docs/AGENT_ONBOARDING.md must include onboarding instructions for ${agent}`,
    );
  }
});

test("T1-F15-3 [F15] [M4] README.md, CONTRIBUTING.md, docs/PROGRESS.md, docs/HANDOFF.md, and evals/README.md have multi-agent guidance and valid links", () => {
  const files = [
    "README.md",
    "CONTRIBUTING.md",
    "docs/PROGRESS.md",
    "docs/HANDOFF.md",
    "evals/README.md",
  ];
  for (const rel of files) {
    const full = path.join(REPO_ROOT, rel);
    assert.ok(fs.existsSync(full), `Expected ${rel} to exist`);
    assertRelativeLinksExist(full);
  }

  const readme = fs.readFileSync(path.join(REPO_ROOT, "README.md"), "utf8");
  assert.match(readme, /skills\/web-coding\//, "README.md must reference canonical skills/web-coding/");
  assert.match(readme, /docs\/ARCHITECTURE\.md/, "README.md must link to docs/ARCHITECTURE.md");
  assert.match(readme, /docs\/AGENT_ONBOARDING\.md/, "README.md must link to docs/AGENT_ONBOARDING.md");
});

test("T1-F15-4 [F15] [M4] plugins/web-coding/.claude-plugin/plugin.json version matches SKILL.md web-coding-version", () => {
  const skillFm = parseFrontmatter(
    fs.readFileSync(path.join(REPO_ROOT, "skills/web-coding/SKILL.md"), "utf8"),
  );
  assert.equal(skillFm.ok, true);
  const skillVer = String(skillFm.data.metadata["web-coding-version"]);

  const pluginJson = parseJsonStrict(
    fs.readFileSync(path.join(REPO_ROOT, "plugins/web-coding/.claude-plugin/plugin.json"), "utf8"),
    "plugin.json",
  );
  assert.equal(
    pluginJson.version,
    skillVer,
    `plugin.json version (${pluginJson.version}) must match SKILL.md web-coding-version (${skillVer})`,
  );
});

test("T1-F15-5 [F15] [M4] live sync-skill.mjs check --all --json exits 0 with clean: true and byte-for-byte SKILL.md parity", () => {
  const res = runNode(SYNC_SCRIPT, ["check", "--all", "--json"]);
  assert.equal(res.status, 0, formatCmdDiag(res, "live sync-skill.mjs check --all --json"));
  const data = parseJsonStrict(res.stdout, "live check --all --json");
  assert.equal(data.clean, true);
  assert.equal(data.adapters.clean, true);
  assert.equal(data.adapters.reviewerInSync, true);
  assert.ok(
    data.targets.some((t) => t.projectDir.endsWith("sites/reality-rift") && t.clean === true),
    "sites/reality-rift must be cleanly synced",
  );

  const canonBytes = fs.readFileSync(path.join(REPO_ROOT, "skills/web-coding/SKILL.md"));
  const pluginBytes = fs.readFileSync(
    path.join(REPO_ROOT, "plugins/web-coding/skills/web-coding/SKILL.md"),
  );
  const siteBytes = fs.readFileSync(
    path.join(REPO_ROOT, "sites/reality-rift/.agents/skills/web-coding/SKILL.md"),
  );
  assert.equal(Buffer.compare(canonBytes, pluginBytes), 0, "canonical vs plugin SKILL.md byte mismatch");
  assert.equal(Buffer.compare(canonBytes, siteBytes), 0, "canonical vs sites/reality-rift SKILL.md byte mismatch");
});

// ============================================================================
// F16: Round 2 Roadmap & Iteration Plan (docs/ROUND2_PLAN.md) (5 tests)
// ============================================================================

test("T1-F16-1 [F16] [M4] docs/ROUND2_PLAN.md exists and is substantive", () => {
  const planPath = path.join(REPO_ROOT, "docs/ROUND2_PLAN.md");
  assert.ok(fs.existsSync(planPath), "docs/ROUND2_PLAN.md must exist");
  const text = fs.readFileSync(planPath, "utf8");
  assert.ok(text.length >= 800, `docs/ROUND2_PLAN.md must be substantive (got ${text.length} chars)`);
  assert.match(text, /^#\s+/m, "docs/ROUND2_PLAN.md must have markdown headings");
});

test("T1-F16-2 [F16] [M4] docs/ROUND2_PLAN.md covers P2/P3 real-project dogfooding (data-app/Supabase/RLS or ai-app)", () => {
  const text = fs.readFileSync(path.join(REPO_ROOT, "docs/ROUND2_PLAN.md"), "utf8");
  assert.match(text, /\bP2\b/, "ROUND2_PLAN.md must cover P2");
  assert.match(text, /\bP3\b/, "ROUND2_PLAN.md must cover P3");
  assert.match(text, /data-app|ai-app/i, "ROUND2_PLAN.md must specify data-app or ai-app dogfooding");
  assert.match(text, /Supabase|RLS/i, "ROUND2_PLAN.md must address Supabase/RLS dogfooding");
});

test("T1-F16-3 [F16] [M4] docs/ROUND2_PLAN.md covers secondary workflows (take-over, upgrade, redesign/audit)", () => {
  const text = fs.readFileSync(path.join(REPO_ROOT, "docs/ROUND2_PLAN.md"), "utf8");
  assert.match(text, /take-?over/i, "ROUND2_PLAN.md must cover take-over workflow");
  assert.match(text, /upgrade/i, "ROUND2_PLAN.md must cover upgrade workflow");
  assert.match(text, /redesign|audit/i, "ROUND2_PLAN.md must cover redesign/audit workflows");
});

test("T1-F16-4 [F16] [M4] docs/ROUND2_PLAN.md covers multi-run evals and routing re-run", () => {
  const text = fs.readFileSync(path.join(REPO_ROOT, "docs/ROUND2_PLAN.md"), "utf8");
  assert.match(text, /eval/i, "ROUND2_PLAN.md must cover evals");
  assert.match(text, /routing/i, "ROUND2_PLAN.md must cover routing re-run");
});

test("T1-F16-5 [F16] [M4] docs/ROUND2_PLAN.md covers prioritization/phases, remaining M4a/marketplace checks, and valid relative links", () => {
  const planPath = path.join(REPO_ROOT, "docs/ROUND2_PLAN.md");
  const text = fs.readFileSync(planPath, "utf8");
  assert.match(text, /P0|P1|priority|phase|milestone|track/i, "ROUND2_PLAN.md must prioritize work");
  assert.match(text, /M4a|marketplace|template/i, "ROUND2_PLAN.md must cover remaining M4a/marketplace checks");
  assertRelativeLinksExist(planPath);
});
