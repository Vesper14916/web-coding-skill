import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SiteContent } from "../core/contract/schema";
import { invalid, minimal } from "../core/fixtures";

describe("content contract", () => {
  it("accepts the live data", () => {
    const data = JSON.parse(readFileSync("data/content.json", "utf8"));
    expect(SiteContent.safeParse(data).success).toBe(true);
  });

  it("accepts the minimal fixture", () => {
    expect(SiteContent.safeParse(minimal).success).toBe(true);
  });

  for (const [name, value] of Object.entries(invalid)) {
    it(`rejects invalid fixture: ${name}`, () => {
      expect(SiteContent.safeParse(value).success).toBe(false);
    });
  }

  it("every live section has at least one fold", () => {
    const data = SiteContent.parse(JSON.parse(readFileSync("data/content.json", "utf8")));
    for (const s of data.sections) {
      expect(data.folds.some((f) => f.section === s.id)).toBe(true);
    }
  });
});
