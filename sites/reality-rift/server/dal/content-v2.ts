import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { SiteContent, type Page, type World } from "@/core/contract/schema-v2";
import { PhotoList, type Photo } from "@/core/contract/photos";

/**
 * Data access layer for the v2 content (persistence L1: JSON in git).
 * Pages call these from Server Components; nothing else reads `data/`.
 * Each file is parsed once per process with its contract and frozen.
 */
let siteCache: SiteContent | null = null;
let photosCache: readonly Photo[] | null = null;

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(path.join(process.cwd(), "data", file), "utf8"));
}

export function getSiteV2(): SiteContent {
  if (siteCache) return siteCache;
  siteCache = deepFreeze(SiteContent.parse(readJson("content-v2.json")));
  return siteCache;
}

/** One page of a world by slug, or undefined when there is none. */
export function getPage(world: World, slug: string): Page | undefined {
  return getSiteV2().pages.find((p) => p.world === world && p.slug === slug);
}

export function getPhotos(): readonly Photo[] {
  if (photosCache) return photosCache;
  photosCache = deepFreeze(PhotoList.parse(readJson("photos.json")).photos);
  return photosCache;
}
