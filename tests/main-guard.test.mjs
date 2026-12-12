import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

const TEMPLATE_PATH = path.join(REPO_ROOT, "skills", "web-coding", "assets", "templates", "main-guard.yml.tmpl");
const WORKFLOW_PATH = path.join(REPO_ROOT, ".github", "workflows", "main-guard.yml");

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

function extractScriptBlock(yamlText, label) {
  const lines = yamlText.split(/\r?\n/);
  const idx = lines.findIndex((l) => /^\s*script:\s*\|\s*$/.test(l));
  assert.notEqual(idx, -1, `${label}: missing 'script: |' block`);
  const scriptIndent = lines[idx].match(/^(\s*)/)[1].length;
  const bodyLines = [];
  let contentIndent = null;
  for (let i = idx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === "") {
      bodyLines.push("");
      continue;
    }
    const indent = line.match(/^(\s*)/)[1].length;
    if (indent <= scriptIndent) break;
    if (contentIndent === null) contentIndent = indent;
    bodyLines.push(line.slice(Math.min(contentIndent, indent)));
  }
  while (bodyLines.length > 0 && bodyLines[bodyLines.length - 1] === "") {
    bodyLines.pop();
  }
  assert.ok(bodyLines.length > 0, `${label}: empty 'script: |' block`);
  return bodyLines.join("\n") + "\n";
}

const templateText = fs.readFileSync(TEMPLATE_PATH, "utf8");
const workflowText = fs.readFileSync(WORKFLOW_PATH, "utf8");
const templateScript = extractScriptBlock(templateText, "main-guard.yml.tmpl");
const workflowScript = extractScriptBlock(workflowText, ".github/workflows/main-guard.yml");

const compiledTemplate = new AsyncFunction("github", "context", "core", "process", "setTimeout", templateScript);
const compiledWorkflow = new AsyncFunction("github", "context", "core", "process", "setTimeout", workflowScript);

async function runGuard(
  {
    ref = "refs/heads/main",
    sha = "abcdef1234567890abcdef1234567890abcdef12",
    before = "1111111111111111111111111111111111111111",
    forced = false,
    env = {},
    parents = [{ sha: "1111111111111111111111111111111111111111" }],
    listPulls = async () => ({ data: [] }),
    compare = async () => ({ data: { files: [] } }),
    fn = compiledWorkflow,
  } = {},
) {
  const calls = {
    getCommit: [],
    listPulls: [],
    compare: [],
    delays: [],
  };
  const coreLog = {
    failed: [],
    info: [],
    notice: [],
    warning: [],
  };
  const core = {
    setFailed: (msg) => coreLog.failed.push(String(msg)),
    info: (msg) => coreLog.info.push(String(msg)),
    notice: (msg) => coreLog.notice.push(String(msg)),
    warning: (msg) => coreLog.warning.push(String(msg)),
  };
  const github = {
    rest: {
      repos: {
        getCommit: async (params) => {
          calls.getCommit.push(params);
          return { data: { parents } };
        },
        listPullRequestsAssociatedWithCommit: async (params) => {
          calls.listPulls.push(params);
          return listPulls(params, calls.listPulls.length);
        },
        compareCommitsWithBasehead: async (params) => {
          calls.compare.push(params);
          return compare(params);
        },
      },
    },
  };
  const context = {
    repo: { owner: "acme", repo: "web" },
    sha,
    ref,
    payload: { before, forced },
  };
  const mockProcess = { env: { ...env } };
  const mockSetTimeout = (cb, ms) => {
    calls.delays.push(ms);
    cb();
    return 0;
  };

  await fn(github, context, core, mockProcess, mockSetTimeout);
  return { calls, coreLog };
}

describe("main-guard.yml & main-guard.yml.tmpl parity and structure", () => {
  it("keeps script: | byte-for-byte identical and enforces pinned Node 24 SHA and hardening", () => {
    assert.equal(workflowScript, templateScript);

    for (const [label, text] of [
      ["main-guard.yml.tmpl", templateText],
      [".github/workflows/main-guard.yml", workflowText],
    ]) {
      assert.match(
        text,
        /uses:\s+actions\/github-script@3a2844b7e9c422d3c10d287c895573f7108da1b3\s+#\s+v9\.0\.0/,
        `${label}: must pin actions/github-script@v9.0.0 40-char SHA`,
      );
      assert.match(text, /^permissions:\s*\{\}\s*$/m, `${label}: must declare top-level permissions: {}`);
      assert.match(text, /contents:\s*read/, `${label}: job must request contents: read`);
      assert.match(text, /pull-requests:\s*read/, `${label}: job must request pull-requests: read`);
      assert.match(text, /timeout-minutes:\s*5\b/, `${label}: job must set timeout-minutes: 5`);
      assert.match(text, /^defaults:\n\s+run:\n\s+shell:\s*bash/m, `${label}: must set defaults.run.shell: bash`);
      assert.match(
        text,
        /-\s+name:\s+Pushed commit came from a merged pull request\s*$/m,
        `${label}: must preserve verbatim step name`,
      );
      assert.doesNotMatch(text, /cancel-in-progress:\s*true/, `${label}: must never cancel main-guard runs`);
    }
  });
});

describe("main-guard runtime behavior", () => {
  it("rejects forced pushes immediately with zero API calls (even with ALLOW_DATA_PUSH=1 and root commit)", async () => {
    const { calls, coreLog } = await runGuard({
      forced: true,
      parents: [],
      env: { ALLOW_DATA_PUSH: "1" },
    });
    assert.equal(coreLog.failed.length, 1);
    assert.match(coreLog.failed[0], /Force push to main/);
    assert.equal(calls.getCommit.length, 0);
    assert.equal(calls.listPulls.length, 0);
    assert.equal(calls.compare.length, 0);
  });

  it("rejects empty or missing context.ref", async () => {
    const { calls, coreLog } = await runGuard({ ref: "" });
    assert.equal(coreLog.failed.length, 1);
    assert.match(coreLog.failed[0], /Cannot determine target branch/);
    assert.equal(calls.getCommit.length, 0);
  });

  it("allows initial root commit (parents: []) with notice and without querying PRs", async () => {
    const { calls, coreLog } = await runGuard({ parents: [] });
    assert.equal(coreLog.failed.length, 0);
    assert.equal(coreLog.notice.length, 1);
    assert.match(coreLog.notice[0], /first commit; exempt/);
    assert.equal(calls.getCommit.length, 1);
    assert.equal(calls.listPulls.length, 0);
  });

  it("allows push with a merged PR targeting main (per_page: 100, page: 1)", async () => {
    const { calls, coreLog } = await runGuard({
      fn: compiledTemplate,
      listPulls: async () => ({
        data: [{ number: 42, merged_at: "2026-12-12T00:00:00Z", base: { ref: "main" } }],
      }),
    });
    assert.equal(coreLog.failed.length, 0);
    assert.equal(coreLog.info.length, 1);
    assert.match(coreLog.info[0], /#42 targeting main/);
    assert.equal(calls.listPulls.length, 1);
    assert.deepEqual(calls.listPulls[0], {
      owner: "acme",
      repo: "web",
      commit_sha: "abcdef1234567890abcdef1234567890abcdef12",
      per_page: 100,
      page: 1,
    });
    assert.deepEqual(calls.delays, []);
  });

  it("allows push on refs/heads/master when merged PR targets master", async () => {
    const { coreLog } = await runGuard({
      ref: "refs/heads/master",
      listPulls: async () => ({
        data: [{ number: 7, merged_at: "2026-12-12T00:00:00Z", base: { ref: "master" } }],
      }),
    });
    assert.equal(coreLog.failed.length, 0);
    assert.equal(coreLog.info.length, 1);
    assert.match(coreLog.info[0], /#7 targeting master/);
  });

  it("rejects push when PR was merged into a different base branch (develop vs main)", async () => {
    const { calls, coreLog } = await runGuard({
      ref: "refs/heads/main",
      listPulls: async () => ({
        data: [{ number: 19, merged_at: "2026-12-12T00:00:00Z", base: { ref: "develop" } }],
      }),
    });
    assert.equal(coreLog.failed.length, 1);
    assert.match(coreLog.failed[0], /#19/);
    assert.match(coreLog.failed[0], /develop/);
    assert.match(coreLog.failed[0], /without a merged pull request targeting main/);
    assert.equal(calls.listPulls.length, 3);
    assert.deepEqual(calls.delays, [5000, 10000]);
  });

  it("paginates > 100 associated PRs and finds merged PR on page 2 on attempt 1", async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => ({
      number: i + 1,
      merged_at: i % 2 === 0 ? null : "2026-12-10T00:00:00Z",
      base: { ref: i % 2 === 0 ? "main" : "staging" },
    }));
    const page2 = [{ number: 101, merged_at: "2026-12-12T01:00:00Z", base: { ref: "main" } }];

    const { calls, coreLog } = await runGuard({
      listPulls: async ({ page }) => ({ data: page === 1 ? page1 : page2 }),
    });
    assert.equal(coreLog.failed.length, 0);
    assert.equal(coreLog.info.length, 1);
    assert.match(coreLog.info[0], /#101 targeting main/);
    assert.equal(calls.listPulls.length, 2);
    assert.equal(calls.listPulls[0].per_page, 100);
    assert.equal(calls.listPulls[0].page, 1);
    assert.equal(calls.listPulls[1].per_page, 100);
    assert.equal(calls.listPulls[1].page, 2);
    assert.deepEqual(calls.delays, []);
  });

  it("terminates cleanly at exact 100-item page boundary when page 2 is empty", async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => ({
      number: i + 1,
      merged_at: null,
      base: { ref: "main" },
    }));
    const { calls, coreLog } = await runGuard({
      listPulls: async ({ page }) => ({ data: page === 1 ? page1 : [] }),
    });
    assert.equal(coreLog.failed.length, 1);
    assert.equal(calls.listPulls.length, 6); // 2 pages x 3 attempts
    assert.deepEqual(calls.delays, [5000, 10000]);
  });

  it("retries with progressive backoff [5000, 10000] for GitHub association lag", async () => {
    let attempt = 0;
    const { calls, coreLog } = await runGuard({
      listPulls: async () => {
        attempt++;
        if (attempt < 3) return { data: [] };
        return { data: [{ number: 88, merged_at: "2026-12-12T00:00:00Z", base: { ref: "main" } }] };
      },
    });
    assert.equal(coreLog.failed.length, 0);
    assert.match(coreLog.info[0], /#88 targeting main/);
    assert.deepEqual(calls.delays, [5000, 10000]);
  });

  it("retries transient 5xx and 429 API errors with warning and succeeds on next attempt", async () => {
    for (const status of [502, 429]) {
      let attempt = 0;
      const { calls, coreLog } = await runGuard({
        listPulls: async () => {
          attempt++;
          if (attempt === 1) {
            const err = new Error(`HTTP ${status}`);
            err.status = status;
            throw err;
          }
          return { data: [{ number: 55, merged_at: "2026-12-12T00:00:00Z", base: { ref: "main" } }] };
        },
      });
      assert.equal(coreLog.failed.length, 0);
      assert.equal(coreLog.warning.length, 1);
      assert.match(coreLog.warning[0], new RegExp(String(status)));
      assert.deepEqual(calls.delays, [5000]);
    }
  });

  it("rethrows non-transient 403 API error immediately without sleeping", async () => {
    let delaysSeen = null;
    await assert.rejects(
      async () => {
        const err = new Error("Forbidden");
        err.status = 403;
        await runGuard({
          listPulls: async () => {
            throw err;
          },
        });
      },
      (e) => e.status === 403,
    );

    // Also verify delays array stayed empty
    const delays = [];
    const mockSetTimeout = (cb, ms) => {
      delays.push(ms);
      cb();
      return 0;
    };
    const core = { setFailed() {}, info() {}, notice() {}, warning() {} };
    const github = {
      rest: {
        repos: {
          getCommit: async () => ({ data: { parents: [{ sha: "1" }] } }),
          listPullRequestsAssociatedWithCommit: async () => {
            const err = new Error("Forbidden");
            err.status = 403;
            throw err;
          },
          compareCommitsWithBasehead: async () => ({ data: { files: [] } }),
        },
      },
    };
    await assert.rejects(
      compiledWorkflow(
        github,
        { repo: { owner: "a", repo: "b" }, sha: "abcdef1234567", ref: "refs/heads/main", payload: { before: "111", forced: false } },
        core,
        { env: {} },
        mockSetTimeout,
      ),
      (e) => e.status === 403,
    );
    delaysSeen = delays;
    assert.deepEqual(delaysSeen, []);
  });

  it("rejects direct push with only unmerged PRs and names them", async () => {
    const { coreLog } = await runGuard({
      listPulls: async () => ({
        data: [
          { number: 12, merged_at: null, base: { ref: "main" } },
          { number: 15, merged_at: null, base: { ref: "main" } },
        ],
      }),
    });
    assert.equal(coreLog.failed.length, 1);
    assert.match(coreLog.failed[0], /unmerged: #12, #15/);
  });

  it("rejects direct push with zero PRs when ALLOW_DATA_PUSH is unset or '0'", async () => {
    for (const env of [{}, { ALLOW_DATA_PUSH: "0" }]) {
      const { calls, coreLog } = await runGuard({ env });
      assert.equal(coreLog.failed.length, 1);
      assert.match(coreLog.failed[0], /without a merged pull request targeting main/);
      assert.equal(calls.compare.length, 0);
    }
  });

  it("ALLOW_DATA_PUSH=1 allows data/-only push including renames within data/", async () => {
    const { calls, coreLog } = await runGuard({
      env: { ALLOW_DATA_PUSH: "1" },
      compare: async () => ({
        data: {
          files: [
            { filename: "data/entries/2026.json" },
            { filename: "data/b.json", previous_filename: "data/a.json" },
          ],
        },
      }),
    });
    assert.equal(coreLog.failed.length, 0);
    assert.equal(coreLog.notice.length, 1);
    assert.match(coreLog.notice[0], /data-only push \(2 file\(s\) under data\/\)/);
    assert.equal(calls.compare.length, 1);
    assert.equal(calls.compare[0].per_page, 300);
  });

  it("ALLOW_DATA_PUSH=1 rejects mixed push touching files outside data/", async () => {
    const { coreLog } = await runGuard({
      env: { ALLOW_DATA_PUSH: "1" },
      compare: async () => ({
        data: {
          files: [{ filename: "data/a.json" }, { filename: "src/index.ts" }],
        },
      }),
    });
    assert.equal(coreLog.failed.length, 1);
    assert.match(coreLog.failed[0], /changes files outside data\/ \(src\/index\.ts\)/);
  });

  it("ALLOW_DATA_PUSH=1 rejects rename crossing data/ boundary and path traversal", async () => {
    const r1 = await runGuard({
      env: { ALLOW_DATA_PUSH: "1" },
      compare: async () => ({
        data: {
          files: [{ filename: "data/secret.ts", previous_filename: "src/secret.ts" }],
        },
      }),
    });
    assert.equal(r1.coreLog.failed.length, 1);
    assert.match(r1.coreLog.failed[0], /src\/secret\.ts/);

    const r2 = await runGuard({
      env: { ALLOW_DATA_PUSH: "1" },
      compare: async () => ({
        data: {
          files: [{ filename: "data/../src/secret.ts" }],
        },
      }),
    });
    assert.equal(r2.coreLog.failed.length, 1);
    assert.match(r2.coreLog.failed[0], /data\/\.\.\/src\/secret\.ts/);
  });

  it("ALLOW_DATA_PUSH=1 fails closed on zero before SHA, empty before, empty files, and >= 300 file compare cap", async () => {
    const rZero = await runGuard({
      before: "0000000000000000000000000000000000000000",
      env: { ALLOW_DATA_PUSH: "1" },
    });
    assert.equal(rZero.coreLog.failed.length, 1);
    assert.match(rZero.coreLog.failed[0], /no previous commit to compare with/);
    assert.equal(rZero.calls.compare.length, 0);

    const rEmptyBefore = await runGuard({
      before: "",
      env: { ALLOW_DATA_PUSH: "1" },
    });
    assert.equal(rEmptyBefore.coreLog.failed.length, 1);
    assert.match(rEmptyBefore.coreLog.failed[0], /no previous commit to compare with/);
    assert.equal(rEmptyBefore.calls.compare.length, 0);

    const rEmptyFiles = await runGuard({
      env: { ALLOW_DATA_PUSH: "1" },
      compare: async () => ({ data: { files: [] } }),
    });
    assert.equal(rEmptyFiles.coreLog.failed.length, 1);
    assert.match(rEmptyFiles.coreLog.failed[0], /compare returned no changed files/);

    const files300 = Array.from({ length: 300 }, (_, i) => ({ filename: `data/file-${i}.json` }));
    const rCap = await runGuard({
      env: { ALLOW_DATA_PUSH: "1" },
      compare: async () => ({ data: { files: files300 } }),
    });
    assert.equal(rCap.coreLog.failed.length, 1);
    assert.match(rCap.coreLog.failed[0], /300 or more files/);
  });
});
