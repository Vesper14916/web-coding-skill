import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "./e2e-env.mjs";

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

/**
 * Extract the inline JavaScript `script: |` block under `actions/github-script`
 * from a GitHub Actions workflow or template YAML file.
 */
export function extractMainGuardScript(workflowPath) {
  const resolved = path.isAbsolute(workflowPath)
    ? workflowPath
    : path.join(REPO_ROOT, workflowPath);

  assert.ok(
    fs.existsSync(resolved),
    `Expected main-guard workflow file to exist: ${resolved}`,
  );

  const lines = fs.readFileSync(resolved, "utf8").replace(/\r\n/g, "\n").split("\n");
  let scriptLineIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s+script:\s*\|\s*$/.test(lines[i])) {
      scriptLineIdx = i;
      break;
    }
  }
  assert.ok(
    scriptLineIdx !== -1,
    `Could not locate 'script: |' block in ${workflowPath}`,
  );

  const bodyLines = [];
  let baseIndent = null;
  for (let i = scriptLineIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === "") {
      bodyLines.push("");
      continue;
    }
    const indentMatch = /^(\s+)/.exec(line);
    if (!indentMatch) break;
    if (baseIndent === null) {
      baseIndent = indentMatch[1].length;
    }
    if (indentMatch[1].length < baseIndent) break;
    bodyLines.push(line.slice(baseIndent));
  }

  while (bodyLines.length > 0 && bodyLines[bodyLines.length - 1] === "") {
    bodyLines.pop();
  }

  const script = bodyLines.join("\n");
  assert.ok(
    script.trim().length > 0,
    `Extracted empty 'script: |' block from ${workflowPath}`,
  );
  return script;
}

/**
 * Execute the extracted main-guard JS script in an isolated AsyncFunction sandbox
 * with mocked github, context, core, process, and instant setTimeout.
 */
export async function runMainGuardScript(workflowPath, opts = {}) {
  const script = extractMainGuardScript(workflowPath);

  const {
    context: ctxOverrides = {},
    env = {},
    commit = { parents: [{ sha: "1111111111111111111111111111111111111111" }] },
    prs = [],
    prPages = null,
    prAttempts = null,
    compareFiles = [],
    getCommitError = null,
  } = opts;

  const context = {
    repo: { owner: "Vesper14916", repo: "web-coding-skill" },
    sha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    ref: "refs/heads/main",
    payload: {
      before: "1111111111111111111111111111111111111111",
      forced: false,
      ...(ctxOverrides.payload ?? {}),
    },
    ...ctxOverrides,
  };
  if (ctxOverrides.payload) {
    context.payload = {
      before: "1111111111111111111111111111111111111111",
      forced: false,
      ...ctxOverrides.payload,
    };
  }

  const failedMessages = [];
  const notices = [];
  const infos = [];
  const warnings = [];
  const calls = {
    getCommit: [],
    listPullRequestsAssociatedWithCommit: [],
    compareCommitsWithBasehead: [],
    paginate: [],
    timeouts: [],
  };

  const core = {
    setFailed(msg) {
      failedMessages.push(String(msg));
    },
    notice(msg) {
      notices.push(String(msg));
    },
    info(msg) {
      infos.push(String(msg));
    },
    warning(msg) {
      warnings.push(String(msg));
    },
  };

  let attemptIdx = 0;

  async function listPullRequestsAssociatedWithCommit(params = {}) {
    calls.listPullRequestsAssociatedWithCommit.push({ ...params });
    const page = Number(params.page ?? 1);
    const perPage = Number(params.per_page ?? 30);

    // Track logical retry attempts when page === 1
    if (page === 1) {
      attemptIdx++;
    }
    const currentAttempt = Math.max(1, attemptIdx);

    if (prPages) {
      const pageData = prPages[page] ?? prPages[String(page)] ?? [];
      return { data: pageData };
    }

    let sourcePrs;
    if (Array.isArray(prAttempts)) {
      const idx = Math.min(currentAttempt - 1, prAttempts.length - 1);
      sourcePrs = prAttempts[idx] ?? [];
    } else if (typeof prs === "function") {
      sourcePrs = await prs(currentAttempt, params);
    } else {
      sourcePrs = prs;
    }

    const start = (page - 1) * perPage;
    return { data: sourcePrs.slice(start, start + perPage) };
  }

  const github = {
    rest: {
      repos: {
        async getCommit(params = {}) {
          calls.getCommit.push({ ...params });
          if (getCommitError) throw getCommitError;
          return { data: commit };
        },
        listPullRequestsAssociatedWithCommit,
        async compareCommitsWithBasehead(params = {}) {
          calls.compareCommitsWithBasehead.push({ ...params });
          return { data: { files: compareFiles } };
        },
      },
    },
    async paginate(methodOrRoute, params = {}) {
      calls.paginate.push({
        method: typeof methodOrRoute === "string" ? methodOrRoute : methodOrRoute?.name || "fn",
        params: { ...params },
      });
      const fn =
        typeof methodOrRoute === "function"
          ? methodOrRoute
          : listPullRequestsAssociatedWithCommit;
      const perPage = Number(params.per_page ?? 30);
      const all = [];
      let page = 1;
      while (page <= 50) {
        const res = await fn({ ...params, page, per_page: perPage });
        const chunk = Array.isArray(res) ? res : (res?.data ?? []);
        all.push(...chunk);
        if (chunk.length < perPage) break;
        page++;
      }
      return all;
    },
  };

  const mockProcess = {
    ...process,
    env: { ...env },
  };

  const instantSetTimeout = (fn, ms = 0) => {
    calls.timeouts.push(ms);
    if (typeof fn === "function") fn();
    return 0;
  };

  const fn = new AsyncFunction(
    "github",
    "context",
    "core",
    "process",
    "setTimeout",
    script,
  );
  await fn(github, context, core, mockProcess, instantSetTimeout);

  return {
    failed: failedMessages.length > 0,
    failedMessages,
    notices,
    infos,
    warnings,
    calls,
  };
}
