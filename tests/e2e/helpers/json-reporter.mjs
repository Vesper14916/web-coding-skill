import fs from "node:fs";

/**
 * Minimal zero-dependency custom node:test reporter that writes structured
 * NDJSON events to the file path specified in process.env.WCS_E2E_REPORT_FILE.
 * Keeping structured output off stdout guarantees `run-e2e.mjs --json` emits
 * strictly one pure JSON object with zero stdout contamination.
 */
export default async function* jsonFileReporter(source) {
  const reportFile = process.env.WCS_E2E_REPORT_FILE;
  const fd = reportFile ? fs.openSync(reportFile, "a") : null;

  try {
    for await (const event of source) {
      if (
        event.type === "test:pass" ||
        event.type === "test:fail"
      ) {
        const d = event.data ?? {};
        // Node emits a synthetic file-level test:pass with name === file when
        // --test-name-pattern filters out every test in that file. Skip those
        // while keeping file-level test:fail events (e.g., module load crashes).
        if (event.type === "test:pass" && d.file && d.name === d.file) {
          continue;
        }
        const rec = {
          type: event.type,
          name: d.name ?? "",
          file: d.file ?? "",
          nesting: d.nesting ?? 0,
          skip: Boolean(d.skip),
          todo: Boolean(d.todo),
          durationMs: Number(d.details?.duration_ms ?? 0),
          error:
            event.type === "test:fail"
              ? formatError(d.details?.error)
              : null,
        };
        if (fd !== null) {
          fs.writeSync(fd, JSON.stringify(rec) + "\n");
        }
      }
      // Yield nothing to stdout so child stdout stays completely clean in --json mode
    }
  } finally {
    if (fd !== null) {
      fs.closeSync(fd);
    }
  }
}

function formatError(err) {
  if (!err) return "Test failed";
  const cause = err.cause ?? err;
  const parts = [];
  if (cause.message) parts.push(String(cause.message));
  else if (err.message) parts.push(String(err.message));
  if (cause.expected !== undefined && cause.actual !== undefined) {
    parts.push(`expected=${safeStringify(cause.expected)} actual=${safeStringify(cause.actual)}`);
  }
  return parts.join(" | ") || String(err);
}

function safeStringify(val) {
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}
