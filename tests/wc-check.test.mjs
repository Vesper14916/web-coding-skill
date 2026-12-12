import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { CHECK_IDS, listChecks, runChecks } from "../skills/web-coding/scripts/wc-check.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");
const WC_CHECK_CLI = path.join(REPO_ROOT, "skills", "web-coding", "scripts", "wc-check.mjs");

const tempDirs = [];

function makeTempDir(prefix = "wc-check-test-") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

function writeFile(filePath, content, mode = null) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
  if (mode !== null) fs.chmodSync(filePath, mode);
}

function initGitRepo(dir) {
  execFileSync("git", ["init", "-q"], { cwd: dir });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: dir });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: dir });
}

function runCli(args, cwd = REPO_ROOT) {
  return spawnSync(process.execPath, [WC_CHECK_CLI, ...args], {
    cwd,
    encoding: "utf8",
  });
}

function runOne(root, id, opts = {}) {
  const report = runChecks(root, { only: [id], ...opts });
  assert.equal(report.checks.length, 1);
  return report.checks[0];
}

// Runtime-constructed synthetic secrets so committed-secrets never flags this test file.
function fakeOpenAiKey() {
  return ["sk", "proj", "AbCdEf1234567890GhIjKl1234567890MnOpQr"].join("-");
}
function fakeStripeLiveKey() {
  return ["sk", "live", "AbCdEf1234567890GhIjKlMnOp"].join("_");
}
function fakeAwsKey() {
  return ["AKIA", "1234567890ABCDEF"].join("");
}
function fakeServiceRoleJwt() {
  const h = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const p = Buffer.from(JSON.stringify({ role: "service_role", iss: "supabase" })).toString("base64url");
  return `${h}.${p}.signature1234567890`;
}
function fakeAnonJwt() {
  const h = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const p = Buffer.from(JSON.stringify({ role: "anon", iss: "supabase" })).toString("base64url");
  return `${h}.${p}.signature1234567890`;
}
function fakePrivateKeyHeader() {
  return ["-----BEGIN", "PRIVATE KEY-----"].join(" ");
}

const VALID_WORKFLOW = `name: CI
on: push
permissions: {}
jobs:
  check:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - run: npm ci
      - run: npm audit --omit=dev --audit-level=high
`;

describe("wc-check.mjs — exports & CLI contract", () => {
  it("exports all 28 expected CHECK_IDS and matching listChecks()", () => {
    const expected = [
      "env-files",
      "committed-secrets",
      "public-secret-names",
      "nvmrc",
      "lockfile",
      "ci-npm-ci",
      "no-pull-request-target",
      "workflow-run-injection",
      "workflow-permissions",
      "workflow-timeouts",
      "eslint-disable-reason",
      "no-static-export-on-vercel",
      "no-focused-tests",
      "server-only-import",
      "build-validates-first",
      "migrations-not-in-build",
      "supabase-user-metadata",
      "supabase-getsession-server",
      "sql-interpolation",
      "playwright-extra-headers",
      "guard-hook",
      "env-example-ignored",
      "template-placeholders",
      "bundle-secrets",
      "env-example-values",
      "no-audit-ignore",
      "no-legacy-peer-deps",
      "no-playwright-networkidle",
    ];
    assert.deepEqual(CHECK_IDS, expected);
    const listed = listChecks();
    assert.equal(listed.length, 28);
    assert.deepEqual(
      listed.map((c) => c.id),
      expected,
    );
    assert.ok(listed.every((c) => typeof c.description === "string" && c.description.length > 0));
  });

  it("handles --list, --list --json, --help, --only, --skip, and exits 2 on bad usage", () => {
    const help = runCli(["--help"]);
    assert.equal(help.status, 0);
    assert.match(help.stdout, /--workflows-dir/);

    const list = runCli(["--list"]);
    assert.equal(list.status, 0);
    assert.match(list.stdout, /env-example-values/);
    assert.match(list.stdout, /no-playwright-networkidle/);

    const listJson = runCli(["--list", "--json"]);
    assert.equal(listJson.status, 0);
    assert.equal(JSON.parse(listJson.stdout).length, 28);

    const dir = makeTempDir();
    const onlyRes = runCli(["--root", dir, "--only", "nvmrc,lockfile", "--json"]);
    assert.equal(onlyRes.status, 0);
    assert.deepEqual(
      JSON.parse(onlyRes.stdout).checks.map((c) => c.id),
      ["nvmrc", "lockfile"],
    );

    const skipRes = runCli(["--root", dir, "--skip", "nvmrc", "--json"]);
    assert.equal(skipRes.status, 0);
    assert.equal(JSON.parse(skipRes.stdout).checks.length, 27);

    // Invalid usage -> exit 2
    const fileAsDir = path.join(dir, "file.txt");
    writeFile(fileAsDir, "x");
    const badInvocations = [
      ["--bogus"],
      ["--only", "nonexistent-check"],
      ["--root", path.join(dir, "missing")],
      ["--root", fileAsDir],
      ["--workflows-dir"],
      ["--workflows-dir="],
      ["--workflows-dir", path.join(dir, "missing-wf")],
      ["--workflows-dir", fileAsDir],
      ["--workflows-dir=" + fileAsDir],
    ];
    for (const args of badInvocations) {
      const r = runCli(args);
      assert.equal(r.status, 2, `expected exit 2 for ${args.join(" ")}, got ${r.status}`);
    }
  });
});

describe("wc-check.mjs — all 24 existing checks", () => {
  it("env-files: passes with .env.example only, fails on .env or .env.local", () => {
    const dir = makeTempDir();
    writeFile(path.join(dir, ".env.example"), "API_KEY=\n");
    assert.equal(runOne(dir, "env-files").status, "pass");
    writeFile(path.join(dir, ".env.local"), "API_KEY=foo\n");
    assert.equal(runOne(dir, "env-files").status, "fail");
  });

  it("committed-secrets: detects runtime-constructed secrets and honors waivers", () => {
    const dir = makeTempDir();
    writeFile(path.join(dir, "src/ok.ts"), "export const cls = 'sk-loading-spinner-very-long-name-here';\n");
    assert.equal(runOne(dir, "committed-secrets").status, "pass");

    writeFile(path.join(dir, "src/bad.ts"), `export const k = "${fakeOpenAiKey()}";\n`);
    assert.equal(runOne(dir, "committed-secrets").status, "fail");

    writeFile(
      path.join(dir, "src/bad.ts"),
      `// wc-check-ignore committed-secrets: synthetic unit fixture\nexport const k = "${fakeAwsKey()}";\n`,
    );
    assert.equal(runOne(dir, "committed-secrets").status, "pass");
  });

  it("public-secret-names: flags secret-looking NEXT_PUBLIC_ names, honors .env.example waiver", () => {
    const dir = makeTempDir();
    writeFile(path.join(dir, ".env.example"), "NEXT_PUBLIC_SUPABASE_ANON_KEY=\n");
    writeFile(path.join(dir, "src/a.ts"), "console.log(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);\n");
    assert.equal(runOne(dir, "public-secret-names").status, "pass");

    writeFile(path.join(dir, "src/b.ts"), "console.log(process.env.NEXT_PUBLIC_API_SECRET);\n");
    assert.equal(runOne(dir, "public-secret-names").status, "fail");

    writeFile(
      path.join(dir, ".env.example"),
      "NEXT_PUBLIC_API_SECRET= # wc-check-ignore public-secret-names: intentionally public demo flag\n",
    );
    assert.equal(runOne(dir, "public-secret-names").status, "pass");
  });

  it("nvmrc & lockfile: skip without package.json, fail when missing, pass when present", () => {
    const dir = makeTempDir();
    assert.equal(runOne(dir, "nvmrc").status, "skip");
    assert.equal(runOne(dir, "lockfile").status, "skip");

    writeFile(path.join(dir, "package.json"), JSON.stringify({ name: "app" }));
    assert.equal(runOne(dir, "nvmrc").status, "fail");
    assert.equal(runOne(dir, "lockfile").status, "fail");

    writeFile(path.join(dir, ".nvmrc"), "22\n");
    writeFile(path.join(dir, "package-lock.json"), "{}\n");
    assert.equal(runOne(dir, "nvmrc").status, "pass");
    assert.equal(runOne(dir, "lockfile").status, "pass");
  });

  it("ci-npm-ci: catches real npm install/i, allows npm install -g and quoted echo strings", () => {
    const dir = makeTempDir();
    writeFile(path.join(dir, "package.json"), JSON.stringify({ name: "app" }));
    writeFile(
      path.join(dir, ".github/workflows/ci.yml"),
      `name: Never use npm install
on: push
permissions: {}
jobs:
  ci:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - name: Never run npm install
        run: |
          npm ci
          npm install -g vercel
          echo "      - run: npm install" >> /tmp/fixture.yml
`,
    );
    assert.equal(runOne(dir, "ci-npm-ci").status, "pass");

    // Real npm install in quoted YAML scalar must still fail!
    writeFile(
      path.join(dir, ".github/workflows/bad1.yml"),
      `on: push\npermissions: {}\njobs:\n  ci:\n    timeout-minutes: 5\n    steps:\n      - run: "npm install"\n`,
    );
    assert.equal(runOne(dir, "ci-npm-ci").status, "fail");

    // Chained after echo must fail!
    fs.rmSync(path.join(dir, ".github/workflows/bad1.yml"));
    writeFile(
      path.join(dir, ".github/workflows/bad2.yml"),
      `on: push\npermissions: {}\njobs:\n  ci:\n    timeout-minutes: 5\n    steps:\n      - run: echo "ok" && npm i\n`,
    );
    assert.equal(runOne(dir, "ci-npm-ci").status, "fail");
  });

  it("no-pull-request-target, workflow-run-injection, workflow-permissions, workflow-timeouts", () => {
    const dir = makeTempDir();
    writeFile(path.join(dir, ".github/workflows/ci.yml"), VALID_WORKFLOW);
    assert.equal(runOne(dir, "no-pull-request-target").status, "pass");
    assert.equal(runOne(dir, "workflow-run-injection").status, "pass");
    assert.equal(runOne(dir, "workflow-permissions").status, "pass");
    assert.equal(runOne(dir, "workflow-timeouts").status, "pass");

    writeFile(
      path.join(dir, ".github/workflows/bad.yml"),
      `on: pull_request_target
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - run: |
          echo \${{ github.event.pull_request.title }}
`,
    );
    assert.equal(runOne(dir, "no-pull-request-target").status, "fail");
    assert.equal(runOne(dir, "workflow-run-injection").status, "fail");
    assert.equal(runOne(dir, "workflow-permissions").status, "fail");
    assert.equal(runOne(dir, "workflow-timeouts").status, "fail");
  });

  it("eslint-disable-reason, no-static-export-on-vercel, no-focused-tests, server-only-import", () => {
    const dir = makeTempDir();
    writeFile(path.join(dir, "src/a.ts"), "// eslint-disable-next-line no-console -- CLI tool\nconsole.log(1);\n");
    writeFile(path.join(dir, "src/server/db.ts"), 'import "server-only";\nexport const db = 1;\n');
    writeFile(path.join(dir, "src/server/db.test.ts"), "export const t = 1;\n");
    writeFile(path.join(dir, "next.config.ts"), "export default { reactStrictMode: true };\n");
    writeFile(path.join(dir, "vercel.json"), "{}\n");

    assert.equal(runOne(dir, "eslint-disable-reason").status, "pass");
    assert.equal(runOne(dir, "no-static-export-on-vercel").status, "pass");
    assert.equal(runOne(dir, "no-focused-tests").status, "pass");
    assert.equal(runOne(dir, "server-only-import").status, "pass");

    writeFile(path.join(dir, "src/a.ts"), `// ${["eslint", "disable-next-line"].join("-")} no-console\nconsole.log(1);\n`);
    writeFile(path.join(dir, "next.config.ts"), "export default { output: 'export' };\n");
    writeFile(path.join(dir, "src/b.test.ts"), `${["it", "only"].join(".")}('x', () => {});\n`);
    writeFile(path.join(dir, "src/server/leak.ts"), "export const x = 1;\n");

    assert.equal(runOne(dir, "eslint-disable-reason").status, "fail");
    assert.equal(runOne(dir, "no-static-export-on-vercel").status, "fail");
    assert.equal(runOne(dir, "no-focused-tests").status, "fail");
    assert.equal(runOne(dir, "server-only-import").status, "fail");
  });

  it("build-validates-first & migrations-not-in-build", () => {
    const dir = makeTempDir();
    writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({ scripts: { validate: "node v.mjs", build: "npm run validate && next build" } }),
    );
    assert.equal(runOne(dir, "build-validates-first").status, "pass");
    assert.equal(runOne(dir, "migrations-not-in-build").status, "pass");

    writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({ scripts: { validate: "node v.mjs", build: "prisma migrate deploy && next build" } }),
    );
    assert.equal(runOne(dir, "build-validates-first").status, "fail");
    assert.equal(runOne(dir, "migrations-not-in-build").status, "fail");
  });

  it("supabase-user-metadata, supabase-getsession-server, sql-interpolation, playwright-extra-headers", () => {
    const dir = makeTempDir();
    writeFile(path.join(dir, "supabase/migrations/001.sql"), "CREATE POLICY p ON t USING (auth.uid() = user_id);\n");
    writeFile(path.join(dir, "src/app/client.tsx"), '"use client";\nsupabase.auth.getSession();\n');
    writeFile(path.join(dir, "src/db.ts"), "db.query('SELECT * FROM users WHERE id = $1', [id]);\n");
    writeFile(path.join(dir, "playwright.config.ts"), "export default { use: { headless: true } };\n");

    assert.equal(runOne(dir, "supabase-user-metadata").status, "pass");
    assert.equal(runOne(dir, "supabase-getsession-server").status, "pass");
    assert.equal(runOne(dir, "sql-interpolation").status, "pass");
    assert.equal(runOne(dir, "playwright-extra-headers").status, "pass");

    writeFile(path.join(dir, "supabase/migrations/002.sql"), "SELECT raw_user_meta_data, user_metadata FROM auth.users;\n");
    writeFile(path.join(dir, "src/server/auth.ts"), 'import "server-only";\nsupabase.auth.getSession();\n');
    writeFile(path.join(dir, "src/bad-sql.ts"), ["db.query", "(`SELECT * FROM users WHERE id = ${id}`);\n"].join(""));
    writeFile(path.join(dir, "playwright.config.ts"), "export default { use: { extraHTTPHeaders: { x: '1' } } };\n");

    assert.equal(runOne(dir, "supabase-user-metadata").status, "fail");
    assert.equal(runOne(dir, "supabase-getsession-server").status, "fail");
    assert.equal(runOne(dir, "sql-interpolation").status, "fail");
    assert.equal(runOne(dir, "playwright-extra-headers").status, "fail");
  });

  it("env-example-ignored, template-placeholders, bundle-secrets", () => {
    const dir = makeTempDir();
    initGitRepo(dir);
    writeFile(path.join(dir, ".gitignore"), ".env*\n");
    writeFile(path.join(dir, ".env.example"), "APP_URL=\n");
    assert.equal(runOne(dir, "env-example-ignored").status, "fail");

    writeFile(path.join(dir, ".gitignore"), ".env*\n!.env.example\n");
    assert.equal(runOne(dir, "env-example-ignored").status, "pass");

    writeFile(path.join(dir, "README.md"), "Uses ${{ github.ref }}\n");
    assert.equal(runOne(dir, "template-placeholders").status, "pass");
    writeFile(path.join(dir, "README.md"), "Name: {{project-name}}\n");
    assert.equal(runOne(dir, "template-placeholders").status, "fail");

    assert.equal(runOne(dir, "bundle-secrets").status, "skip");
    writeFile(path.join(dir, ".next/static/chunk.js"), `const k = "${fakeStripeLiveKey()}";\n`);
    assert.equal(runOne(dir, "bundle-secrets").status, "fail");
  });
});

describe("wc-check.mjs — 4 new checks (F09)", () => {
  it("env-example-values: allows placeholders/empty/local dev, catches real secrets/tokens/JWTs/passwords, honors waivers", () => {
    const dir = makeTempDir();
    assert.equal(runOne(dir, "env-example-values").status, "skip");

    writeFile(
      path.join(dir, ".env.example"),
      [
        "# Comment line",
        "EMPTY_KEY=",
        "API_KEY=<your-api-key>",
        "OPENAI_API_KEY=your-openai-key",
        "SECRET_TOKEN=changeme",
        "STRIPE_SECRET_KEY=replace-me",
        "WEBHOOK_SECRET=xxx",
        "AUTH_SECRET=dummy",
        "ADMIN_PASSWORD=example",
        "SIGNING_KEY=test-signing-key",
        "APP_URL=http://localhost:3000",
        "BIND_HOST=127.0.0.1:8080",
        "PORT=3000",
        "DEBUG=false",
        "NODE_ENV=development",
        "DATABASE_URL=postgres://postgres:postgres@localhost:5432/app",
        "NEXT_PUBLIC_SITE_URL=https://example.com",
        "AUTH_COOKIE_NAME=session",
        "TLS_CERT_PATH=./certs/dev.pem",
        "STRIPE_TEST_KEY=sk_test_xxxxxxxxxxxx",
      ].join("\n") + "\n",
    );
    assert.equal(runOne(dir, "env-example-values").status, "pass");

    // Non-placeholder secret value on secret key
    writeFile(path.join(dir, ".env.example"), "API_SECRET=superSecretProdValue98765\n");
    assert.equal(runOne(dir, "env-example-values").status, "fail");

    // Real secret token on non-secret key name
    writeFile(path.join(dir, ".env.example"), `SOME_SETTING=${fakeOpenAiKey()}\n`);
    assert.equal(runOne(dir, "env-example-values").status, "fail");

    // Real JWT (even anon role) in .env.example
    writeFile(path.join(dir, ".env.example"), `NEXT_PUBLIC_SUPABASE_ANON_KEY=${fakeAnonJwt()}\n`);
    assert.equal(runOne(dir, "env-example-values").status, "fail");

    // Service role JWT
    writeFile(path.join(dir, ".env.example"), `SUPABASE_KEY=${fakeServiceRoleJwt()}\n`);
    assert.equal(runOne(dir, "env-example-values").status, "fail");

    // Private key header
    writeFile(path.join(dir, ".env.example"), `SIGNING_KEY="${fakePrivateKeyHeader()}"\n`);
    assert.equal(runOne(dir, "env-example-values").status, "fail");

    // Production DB URL with real password
    writeFile(path.join(dir, ".env.example"), "DATABASE_URL=postgres://admin:S3cr3tPr0dPass!@db.prod.internal:5432/app\n");
    assert.equal(runOne(dir, "env-example-values").status, "fail");

    // Waiver works
    writeFile(
      path.join(dir, ".env.example"),
      "API_SECRET=nonStandardFixtureValue # wc-check-ignore env-example-values: deterministic dev fixture\n",
    );
    assert.equal(runOne(dir, "env-example-values").status, "pass");
  });

  it("no-audit-ignore: catches || true, || :, || echo, ; true, --audit-level=none, audit fix --force, continue-on-error, package.json", () => {
    const dir = makeTempDir();
    assert.equal(runOne(dir, "no-audit-ignore").status, "skip");

    // Clean workflow + continue-on-error on non-audit step + continue-on-error: false on audit step
    writeFile(
      path.join(dir, ".github/workflows/ci.yml"),
      `on: push
permissions: {}
jobs:
  ci:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - run: npm ci
      - name: Audit
        continue-on-error: false
        run: npm audit --omit=dev --audit-level=high # || true is commented out
      - name: Upload
        continue-on-error: true
        run: echo "uploading"
`,
    );
    writeFile(path.join(dir, "package.json"), JSON.stringify({ scripts: { audit: "npm audit --omit=dev --audit-level=high" } }));
    assert.equal(runOne(dir, "no-audit-ignore").status, "pass");

    const badCmds = [
      "npm audit || true",
      "npm audit || :",
      "npm audit || echo 'ignored'",
      "npm audit; true",
      "npm audit --audit-level=none",
      "npm audit --audit-level none",
      "npm audit fix --force",
      "pnpm audit || exit 0",
    ];
    for (const cmd of badCmds) {
      writeFile(
        path.join(dir, ".github/workflows/ci.yml"),
        `on: push\npermissions: {}\njobs:\n  ci:\n    timeout-minutes: 10\n    steps:\n      - run: ${cmd}\n`,
      );
      const r = runOne(dir, "no-audit-ignore");
      assert.equal(r.status, "fail", `expected fail for: ${cmd}`);
    }

    // continue-on-error BEFORE run: npm audit
    writeFile(
      path.join(dir, ".github/workflows/ci.yml"),
      `on: push
permissions: {}
jobs:
  ci:
    timeout-minutes: 10
    steps:
      - name: Audit
        continue-on-error: true
        run: npm audit --omit=dev
`,
    );
    assert.equal(runOne(dir, "no-audit-ignore").status, "fail");

    // continue-on-error AFTER run: npm audit
    writeFile(
      path.join(dir, ".github/workflows/ci.yml"),
      `on: push
permissions: {}
jobs:
  ci:
    timeout-minutes: 10
    steps:
      - name: Audit
        run: |
          npm audit --omit=dev
        continue-on-error: true
`,
    );
    assert.equal(runOne(dir, "no-audit-ignore").status, "fail");

    // Waiver on workflow line
    writeFile(
      path.join(dir, ".github/workflows/ci.yml"),
      `on: push
permissions: {}
jobs:
  ci:
    timeout-minutes: 10
    steps:
      - run: npm audit || true # wc-check-ignore no-audit-ignore: temporary upstream advisory tracked in #42
`,
    );
    assert.equal(runOne(dir, "no-audit-ignore").status, "pass");

    // package.json script suppression
    writeFile(path.join(dir, ".github/workflows/ci.yml"), VALID_WORKFLOW);
    writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({ scripts: { "sec:audit": "npm audit || true" } }, null, 2),
    );
    const pkgFail = runOne(dir, "no-audit-ignore");
    assert.equal(pkgFail.status, "fail");
    assert.equal(pkgFail.findings[0].file, "package.json");
    assert.ok(pkgFail.findings[0].line > 0);
  });

  it("no-legacy-peer-deps: checks .npmrc, package.json scripts, and CI workflows, honoring comments and waivers", () => {
    const dir = makeTempDir();
    assert.equal(runOne(dir, "no-legacy-peer-deps").status, "skip");

    writeFile(path.join(dir, ".npmrc"), "# legacy-peer-deps=true\n; legacy-peer-deps=true\nlegacy-peer-deps=false\n");
    writeFile(path.join(dir, "package.json"), JSON.stringify({ scripts: { install_ok: "npm ci" } }));
    writeFile(path.join(dir, ".github/workflows/ci.yml"), VALID_WORKFLOW);
    assert.equal(runOne(dir, "no-legacy-peer-deps").status, "pass");

    // .npmrc violation
    writeFile(path.join(dir, ".npmrc"), "legacy-peer-deps=true\n");
    assert.equal(runOne(dir, "no-legacy-peer-deps").status, "fail");
    // .npmrc waiver
    writeFile(path.join(dir, ".npmrc"), "# wc-check-ignore no-legacy-peer-deps: awaiting upstream React 19 peer bump\nlegacy-peer-deps=true\n");
    assert.equal(runOne(dir, "no-legacy-peer-deps").status, "pass");

    // package.json violation
    writeFile(path.join(dir, "package.json"), JSON.stringify({ scripts: { setup: "npm install --legacy-peer-deps" } }, null, 2));
    assert.equal(runOne(dir, "no-legacy-peer-deps").status, "fail");
    writeFile(path.join(dir, "package.json"), JSON.stringify({ scripts: { setup: "npm ci" } }, null, 2));

    // workflow run violation
    writeFile(
      path.join(dir, ".github/workflows/ci.yml"),
      `on: push\npermissions: {}\njobs:\n  ci:\n    timeout-minutes: 10\n    steps:\n      - run: npm ci --legacy-peer-deps\n`,
    );
    assert.equal(runOne(dir, "no-legacy-peer-deps").status, "fail");

    // workflow env violation
    writeFile(
      path.join(dir, ".github/workflows/ci.yml"),
      `on: push\npermissions: {}\nenv:\n  NPM_CONFIG_LEGACY_PEER_DEPS: "true"\njobs:\n  ci:\n    timeout-minutes: 10\n    steps:\n      - run: npm ci\n`,
    );
    assert.equal(runOne(dir, "no-legacy-peer-deps").status, "fail");
  });

  it("no-playwright-networkidle: catches waitForLoadState & waitUntil networkidle, ignores comments & non-Playwright tests", () => {
    const dir = makeTempDir();
    assert.equal(runOne(dir, "no-playwright-networkidle").status, "skip");

    // Non-Playwright test in tests/ must NOT trigger (skips because no Playwright files)
    writeFile(path.join(dir, "tests/unit.test.mjs"), 'const s = "waitForLoadState(\'networkidle\')";\n');
    assert.equal(runOne(dir, "no-playwright-networkidle").status, "skip");

    // Clean Playwright e2e file with comments mentioning networkidle
    writeFile(
      path.join(dir, "e2e/smoke.spec.ts"),
      [
        "// Do not use waitForLoadState('networkidle')",
        'await page.goto("/", { waitUntil: "load" }); // not networkidle',
        'await page.waitForLoadState("domcontentloaded");',
        'const label = "networkidle";',
      ].join("\n") + "\n",
    );
    assert.equal(runOne(dir, "no-playwright-networkidle").status, "pass");

    // Single-line waitForLoadState
    writeFile(path.join(dir, "e2e/bad1.spec.ts"), 'await page.waitForLoadState("networkidle");\n');
    assert.equal(runOne(dir, "no-playwright-networkidle").status, "fail");

    // Multi-line waitForLoadState
    fs.rmSync(path.join(dir, "e2e/bad1.spec.ts"));
    writeFile(path.join(dir, "e2e/bad2.spec.ts"), "await page.waitForLoadState(\n  'networkidle',\n);\n");
    assert.equal(runOne(dir, "no-playwright-networkidle").status, "fail");

    // waitUntil in tests/*.spec.ts
    fs.rmSync(path.join(dir, "e2e/bad2.spec.ts"));
    writeFile(path.join(dir, "tests/home.spec.ts"), 'await page.goto("/", { waitUntil: "networkidle" });\n');
    assert.equal(runOne(dir, "no-playwright-networkidle").status, "fail");

    // Playwright test in tests/*.test.ts importing @playwright/test
    fs.rmSync(path.join(dir, "tests/home.spec.ts"));
    writeFile(
      path.join(dir, "tests/pw.test.ts"),
      'import { test } from "@playwright/test";\nawait page.waitForLoadState("networkidle");\n',
    );
    assert.equal(runOne(dir, "no-playwright-networkidle").status, "fail");

    // Waiver works
    writeFile(
      path.join(dir, "tests/pw.test.ts"),
      'import { test } from "@playwright/test";\n// wc-check-ignore no-playwright-networkidle: static export page\nawait page.waitForLoadState("networkidle");\n',
    );
    assert.equal(runOne(dir, "no-playwright-networkidle").status, "pass");
  });
});

describe("wc-check.mjs — broadened guard-hook matrix", () => {
  it("skips when no push guard is configured (including fresh git init with pre-push.sample)", () => {
    const dir = makeTempDir();
    initGitRepo(dir);
    assert.equal(runOne(dir, "guard-hook").status, "skip");
  });

  it("passes with .githooks/pre-push, executable .git/hooks/pre-push, or wired .claude hook", () => {
    // 1. .githooks/pre-push alone
    {
      const dir = makeTempDir();
      writeFile(path.join(dir, ".githooks/pre-push"), "#!/usr/bin/env bash\nexit 0\n");
      assert.equal(runOne(dir, "guard-hook").status, "pass");
    }

    // 2. executable .git/hooks/pre-push alone
    {
      const dir = makeTempDir();
      initGitRepo(dir);
      writeFile(path.join(dir, ".git/hooks/pre-push"), "#!/usr/bin/env bash\nexit 0\n", 0o755);
      assert.equal(runOne(dir, "guard-hook").status, "pass");
    }

    // 3. .claude/settings.json + .claude/hooks/guard-push.sh alone
    {
      const dir = makeTempDir();
      writeFile(
        path.join(dir, ".claude/settings.json"),
        JSON.stringify({
          hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: ".claude/hooks/guard-push.sh" }] }] },
        }),
      );
      writeFile(path.join(dir, ".claude/hooks/guard-push.sh"), "#!/usr/bin/env bash\nexit 0\n");
      assert.equal(runOne(dir, "guard-hook").status, "pass");
    }

    // 4. .githooks/pre-push overrides unwired .claude/settings.json
    {
      const dir = makeTempDir();
      writeFile(path.join(dir, ".githooks/pre-push"), "#!/usr/bin/env bash\nexit 0\n");
      writeFile(path.join(dir, ".claude/settings.json"), JSON.stringify({ hooks: {} }));
      assert.equal(runOne(dir, "guard-hook").status, "pass");
    }

    // 5. Repo-root .githooks/pre-push passes for subdirectory site
    {
      const repo = makeTempDir();
      initGitRepo(repo);
      writeFile(path.join(repo, ".githooks/pre-push"), "#!/usr/bin/env bash\nexit 0\n");
      const sub = path.join(repo, "sites/demo");
      writeFile(path.join(sub, "package.json"), "{}");
      assert.equal(runOne(sub, "guard-hook").status, "pass");
    }
  });

  it("fails cleanly on broken or partial guard configs", () => {
    // Empty .githooks/pre-push
    {
      const dir = makeTempDir();
      writeFile(path.join(dir, ".githooks/pre-push"), "   \n");
      assert.equal(runOne(dir, "guard-hook").status, "fail");
    }

    // .githooks/ dir without pre-push
    {
      const dir = makeTempDir();
      fs.mkdirSync(path.join(dir, ".githooks"), { recursive: true });
      assert.equal(runOne(dir, "guard-hook").status, "fail");
    }

    // Non-executable .git/hooks/pre-push
    {
      const dir = makeTempDir();
      initGitRepo(dir);
      writeFile(path.join(dir, ".git/hooks/pre-push"), "#!/usr/bin/env bash\nexit 0\n", 0o644);
      assert.equal(runOne(dir, "guard-hook").status, "fail");
    }

    // Empty executable .git/hooks/pre-push
    {
      const dir = makeTempDir();
      initGitRepo(dir);
      writeFile(path.join(dir, ".git/hooks/pre-push"), "\n", 0o755);
      assert.equal(runOne(dir, "guard-hook").status, "fail");
    }

    // Invalid JSON .claude/settings.json
    {
      const dir = makeTempDir();
      writeFile(path.join(dir, ".claude/settings.json"), "{bad json");
      assert.equal(runOne(dir, "guard-hook").status, "fail");
    }

    // Unwired .claude/settings.json / missing guard-push.sh
    {
      const dir = makeTempDir();
      writeFile(path.join(dir, ".claude/settings.json"), JSON.stringify({ hooks: {} }));
      assert.equal(runOne(dir, "guard-hook").status, "fail");
    }

    // Orphan guard-push.sh without settings.json
    {
      const dir = makeTempDir();
      writeFile(path.join(dir, ".claude/hooks/guard-push.sh"), "#!/usr/bin/env bash\nexit 0\n");
      assert.equal(runOne(dir, "guard-hook").status, "fail");
    }
  });
});

describe("wc-check.mjs — --workflows-dir & parent workflow discovery", () => {
  it("supports CLI --workflows-dir <dir>, --workflows-dir=<dir>, API workflowsDir, and skips when explicit dir is empty", () => {
    const dir = makeTempDir();
    const appDir = path.join(dir, "app");
    const wfDir = path.join(dir, "custom-wf");
    const emptyWfDir = path.join(dir, "empty-wf");
    writeFile(path.join(appDir, "package.json"), JSON.stringify({ name: "app" }));
    writeFile(path.join(wfDir, "ci.yml"), VALID_WORKFLOW);
    fs.mkdirSync(emptyWfDir, { recursive: true });

    // CLI --workflows-dir <dir>
    const cli1 = runCli(["--root", appDir, "--workflows-dir", wfDir, "--only", "ci-npm-ci,workflow-permissions", "--json"]);
    assert.equal(cli1.status, 0, cli1.stderr);
    const rep1 = JSON.parse(cli1.stdout);
    assert.equal(rep1.ok, true);
    assert.equal(rep1.workflowsDir, "../custom-wf");

    // CLI --workflows-dir=<dir> with failing workflow
    writeFile(path.join(wfDir, "bad.yml"), "on: push\njobs:\n  x:\n    steps:\n      - run: npm install\n");
    const cli2 = runCli(["--root", appDir, `--workflows-dir=${wfDir}`, "--only", "ci-npm-ci", "--json"]);
    assert.equal(cli2.status, 1);

    // Explicit empty --workflows-dir skips without falling back to parent .github/workflows/
    writeFile(path.join(dir, ".github/workflows/parent.yml"), VALID_WORKFLOW);
    const emptyRep = runChecks(appDir, { only: ["ci-npm-ci"], workflowsDir: emptyWfDir });
    assert.equal(emptyRep.checks[0].status, "skip");
    assert.match(emptyRep.checks[0].reason, /no workflows in/);
  });

  it("auto-discovers parent .github/workflows/ inside git monorepo, prefers local, and respects git top-level boundary", () => {
    const outer = makeTempDir();
    // Plant an outer .github/workflows ABOVE the git repo to verify boundary enforcement!
    writeFile(path.join(outer, ".github/workflows/outer-bad.yml"), "on: pull_request_target\njobs:\n  x:\n    steps:\n      - run: npm install\n");

    const repo = path.join(outer, "repo");
    fs.mkdirSync(repo, { recursive: true });
    initGitRepo(repo);

    // 1. At repo root (no local workflows): MUST NOT climb above gitTop into outer!
    const rootRep = runChecks(repo, { only: ["no-pull-request-target"] });
    assert.equal(rootRep.checks[0].status, "skip");
    assert.equal(rootRep.workflowsDir, null);

    // 2. Subdirectory site discovers repo-root .github/workflows/
    writeFile(path.join(repo, ".github/workflows/ci.yml"), VALID_WORKFLOW);
    const sub = path.join(repo, "sites/my-app");
    writeFile(path.join(sub, "package.json"), JSON.stringify({ name: "my-app" }));

    const subRep = runChecks(sub, { only: ["ci-npm-ci", "workflow-permissions", "workflow-timeouts", "no-audit-ignore"] });
    assert.equal(subRep.ok, true);
    assert.equal(subRep.workflowsDir, "../../.github/workflows");
    assert.ok(subRep.checks.every((c) => c.status === "pass"));

    // 3. Local .github/workflows/ wins over parent .github/workflows/
    writeFile(path.join(sub, ".github/workflows/local.yml"), "on: pull_request_target\npermissions: {}\njobs:\n  x:\n    timeout-minutes: 5\n    steps:\n      - run: npm ci\n");
    const localRep = runChecks(sub, { only: ["no-pull-request-target"] });
    assert.equal(localRep.workflowsDir, ".github/workflows");
    assert.equal(localRep.checks[0].status, "fail");
  });

  it("passes live dogfood check on sites/reality-rift with parent workflow discovery", () => {
    const siteRoot = path.join(REPO_ROOT, "sites", "reality-rift");
    const report = runChecks(siteRoot);
    assert.equal(report.ok, true, JSON.stringify(report.checks.filter((c) => c.status === "fail"), null, 2));
    assert.equal(report.workflowsDir, "../../.github/workflows");
    for (const id of ["env-example-values", "no-audit-ignore", "no-legacy-peer-deps", "no-playwright-networkidle", "ci-npm-ci"]) {
      const c = report.checks.find((x) => x.id === id);
      assert.equal(c?.status, "pass", `expected ${id} to pass on sites/reality-rift, got ${c?.status}`);
    }
  });
});
