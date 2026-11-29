import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { SiteContent } from "@/core/contract/schema";

/**
 * Data access layer for site content (persistence L1: JSON in git).
 * Pages call `getSiteContent()` from Server Components; nothing else reads `data/`.
 * The file is parsed once per process with the contract and frozen.
 */
let cache: SiteContent | null = null;

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

export function getSiteContent(): SiteContent {
  if (cache) return cache;
  const file = path.join(process.cwd(), "data", "content.json");
  const parsed = SiteContent.parse(JSON.parse(readFileSync(file, "utf8")));
  cache = deepFreeze(parsed);
  return cache;
}
