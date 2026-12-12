import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  REALITY_RIFT_BASE_COMMIT,
  REALITY_RIFT_FROZEN_PATHS,
  REPO_ROOT,
  assertRelativeLinksExist,
  formatCmdDiag,
  parseJsonStrict,
  parsePitfallEntriesInDir,
  runCmd,
  sha256File,
} from "../helpers/e2e-env.mjs";

// ============================================================================
// F14 Boundaries (5 tests)
// ============================================================================

test("T2-F14-1 [F14] [M4] lessons/reality-rift.md and lessons/README.md contain zero broken relative links", () => {
  assertRelativeLinksExist(path.join(REPO_ROOT, "lessons/reality-rift.md"));
  assertRelativeLinksExist(path.join(REPO_ROOT, "lessons/README.md"));
});

test("T2-F14-2 [F14] [M4] sites/reality-rift/ frozen app files remain 100% untouched vs 41ef027 after lessons synthesis", () => {
  const res = runCmd("git", [
    "diff",
    "--name-only",
    REALITY_RIFT_BASE_COMMIT,
    "--",
    ...REALITY_RIFT_FROZEN_PATHS,
  ]);
  assert.equal(res.status, 0, formatCmdDiag(res, "git diff frozen Reality Rift app files"));
  const changed = res.stdout.split("\n").map((s) => s.trim()).filter(Boolean);
  assert.deepEqual(changed, [], `Frozen Reality Rift files modified:\n${changed.join("\n")}`);
});

test("T2-F14-3 [F14] [M4] pitfalls in frontend.md and deploy.md have unique IDs and complete required 6-field schema", () => {
  const pitfallsDir = path.join(REPO_ROOT, "skills/web-coding/references/pitfalls");
  const all = parsePitfallEntriesInDir(pitfallsDir, { includeSubdirs: false }).filter(
    (e) => e.file === "frontend.md" || e.file === "deploy.md",
  );
  assert.ok(all.length > 0, "Expected pitfalls in frontend.md and deploy.md");

  const required = ["severity", "applies", "phase", "stack", "symptom", "cause", "rule", "check", "source"];
  const seen = new Set();
  const problems = [];
  for (const e of all) {
    if (seen.has(e.id)) problems.push(`duplicate ID ${e.id}`);
    seen.add(e.id);
    for (const field of required) {
      if (!e.fields[field] || !e.fields[field].trim()) {
        problems.push(`${e.file}:${e.line} ${e.id} missing ${field}`);
      }
    }
  }
  assert.deepEqual(problems, [], `Schema problems in frontend.md/deploy.md:\n  - ${problems.join("\n  - ")}`);
});

test("T2-F14-4 [F14] [M4] smoke.spec.ts.tmpl contains zero Playwright networkidle anti-pattern", () => {
  const smoke = fs.readFileSync(
    path.join(REPO_ROOT, "skills/web-coding/assets/templates/e2e/smoke.spec.ts.tmpl"),
    "utf8",
  );
  assert.doesNotMatch(
    smoke,
    /\bnetworkidle\b/,
    "smoke.spec.ts.tmpl must never use Playwright networkidle anti-pattern",
  );
});

test("T2-F14-5 [F14] [M4] lessons/reality-rift.md documents concrete failure modes (EXIF GPS leak, soft-404, Vercel root-dir/subtree)", () => {
  const text = fs.readFileSync(path.join(REPO_ROOT, "lessons/reality-rift.md"), "utf8");
  assert.match(text, /EXIF|0x8825|GPS/i, "Must document EXIF GPS failure mode");
  assert.match(text, /soft-?404|cacheComponents/i, "Must document Next 16 dynamic route soft-404 failure mode");
  assert.match(text, /subtree\s+split|root\s+dir/i, "Must document Vercel root-dir / subtree split failure mode");
});

// ============================================================================
// F15 Boundaries (5 tests)
// ============================================================================

test("T2-F15-1 [F15] [M4] zero broken relative markdown links across ARCHITECTURE.md, AGENT_ONBOARDING.md, README.md, CONTRIBUTING.md", () => {
  for (const rel of [
    "docs/ARCHITECTURE.md",
    "docs/AGENT_ONBOARDING.md",
    "README.md",
    "CONTRIBUTING.md",
  ]) {
    assertRelativeLinksExist(path.join(REPO_ROOT, rel));
  }
});

test("T2-F15-2 [F15] [M4] docs/AGENT_ONBOARDING.md explicitly warns all agents never to hand-edit generated mirrors", () => {
  const guidePath = path.join(REPO_ROOT, "docs/AGENT_ONBOARDING.md");
  assert.ok(fs.existsSync(guidePath), "docs/AGENT_ONBOARDING.md must exist");
  const text = fs.readFileSync(guidePath, "utf8");
  assert.match(text, /never\s+hand-edit|do\s+not\s+edit|generated|mirrored/i);
  assert.match(text, /plugins\/web-coding\//);
  assert.match(text, /sync-skill\.mjs/);
});

test("T2-F15-3 [F15] [M4] docs/ARCHITECTURE.md documents .agents/teamwork/ exclusion and Reality Rift P2 boundary", () => {
  const archPath = path.join(REPO_ROOT, "docs/ARCHITECTURE.md");
  assert.ok(fs.existsSync(archPath), "docs/ARCHITECTURE.md must exist");
  const text = fs.readFileSync(archPath, "utf8");
  assert.match(text, /\.agents\/teamwork\//, "ARCHITECTURE.md must document .agents/teamwork/ exclusion");
  assert.match(text, /sites\/reality-rift\//, "ARCHITECTURE.md must document sites/reality-rift/ boundary");
});

test("T2-F15-4 [F15] [M4] plugins/web-coding/.claude-plugin/plugin.json has valid metadata with zero template placeholders", () => {
  const raw = fs.readFileSync(
    path.join(REPO_ROOT, "plugins/web-coding/.claude-plugin/plugin.json"),
    "utf8",
  );
  assert.doesNotMatch(raw, /\{\{[^}]+\}\}|TBD|TODO/i, "plugin.json must have zero template placeholders");
  const data = parseJsonStrict(raw, "plugin.json");
  assert.equal(data.name, "web-coding");
  assert.match(String(data.version), /^\d+\.\d+\.\d+$/);
  assert.ok(typeof data.description === "string" && data.description.length > 10);
});

test("T2-F15-5 [F15] [M4] sites/reality-rift .skill-manifest.json has schemaVersion 1, 64-hex SHA-256 values, and matches live files", () => {
  const skillDir = path.join(REPO_ROOT, "sites/reality-rift/.agents/skills/web-coding");
  const manifestPath = path.join(skillDir, ".skill-manifest.json");
  assert.ok(fs.existsSync(manifestPath), "sites/reality-rift .skill-manifest.json must exist");
  const manifest = parseJsonStrict(fs.readFileSync(manifestPath, "utf8"), "reality-rift manifest");
  assert.equal(manifest.schemaVersion, 1);
  assert.ok(manifest.files && typeof manifest.files === "object");

  const entries = Object.entries(manifest.files);
  assert.ok(entries.length >= 60, `Expected >= 60 tracked files in manifest, got ${entries.length}`);
  const mismatches = [];
  for (const [rel, expectedSha] of entries) {
    assert.match(expectedSha, /^[0-9a-f]{64}$/, `Invalid SHA-256 for ${rel}: ${expectedSha}`);
    const full = path.join(skillDir, rel);
    if (!fs.existsSync(full)) {
      mismatches.push(`missing file ${rel}`);
      continue;
    }
    const actualSha = sha256File(full);
    if (actualSha !== expectedSha) {
      mismatches.push(`hash mismatch for ${rel}`);
    }
  }
  assert.deepEqual(mismatches, [], `Manifest integrity failures:\n  - ${mismatches.join("\n  - ")}`);
});

// ============================================================================
// F16 Boundaries (5 tests)
// ============================================================================

test("T2-F16-1 [F16] [M4] docs/ROUND2_PLAN.md contains zero broken relative markdown links", () => {
  assertRelativeLinksExist(path.join(REPO_ROOT, "docs/ROUND2_PLAN.md"));
});

test("T2-F16-2 [F16] [M4] docs/ROUND2_PLAN.md clearly distinguishes Round 1 (completed) vs Round 2 (planned)", () => {
  const text = fs.readFileSync(path.join(REPO_ROOT, "docs/ROUND2_PLAN.md"), "utf8");
  assert.match(text, /Round\s*1/i, "ROUND2_PLAN.md must summarize Round 1 baseline");
  assert.match(text, /Round\s*2/i, "ROUND2_PLAN.md must specify Round 2 scope");
});

test("T2-F16-3 [F16] [M4] docs/ROUND2_PLAN.md includes concrete verification or exit criteria for Round 2 items", () => {
  const text = fs.readFileSync(path.join(REPO_ROOT, "docs/ROUND2_PLAN.md"), "utf8");
  assert.match(
    text,
    /exit\s+criteria|acceptance|verification|done\s+when|success\s+criteria/i,
    "ROUND2_PLAN.md must include concrete verification/exit criteria",
  );
});

test("T2-F16-4 [F16] [M4] docs/ROUND2_PLAN.md explicitly references P2/P3 (data-app/Supabase/RLS) and take-over/upgrade", () => {
  const text = fs.readFileSync(path.join(REPO_ROOT, "docs/ROUND2_PLAN.md"), "utf8");
  assert.match(text, /data-app/i);
  assert.match(text, /Supabase/i);
  assert.match(text, /RLS/i);
  assert.match(text, /take-?over/i);
  assert.match(text, /upgrade/i);
});

test("T2-F16-5 [F16] [M4] docs/ROUND2_PLAN.md contains no TBD/TODO/FIXME stub placeholders", () => {
  const text = fs.readFileSync(path.join(REPO_ROOT, "docs/ROUND2_PLAN.md"), "utf8");
  assert.doesNotMatch(
    text,
    /\b(?:TBD|TODO|FIXME|PLACEHOLDER)\b/,
    "ROUND2_PLAN.md must not contain unfinished TBD/TODO/FIXME placeholders",
  );
});
