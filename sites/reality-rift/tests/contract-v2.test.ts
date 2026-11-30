import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SiteContent } from "../core/contract/schema-v2";
import { invalidV2, minimalV2 } from "../core/fixtures/v2";

const live = () => SiteContent.parse(JSON.parse(readFileSync("data/content-v2.json", "utf8")));

describe("content contract v2", () => {
  it("accepts the live data", () => {
    const data = JSON.parse(readFileSync("data/content-v2.json", "utf8"));
    expect(SiteContent.safeParse(data).success).toBe(true);
  });

  it("accepts the minimal fixture", () => {
    expect(SiteContent.safeParse(minimalV2).success).toBe(true);
  });

  for (const [name, value] of Object.entries(invalidV2)) {
    it(`rejects invalid fixture: ${name}`, () => {
      expect(SiteContent.safeParse(value).success).toBe(false);
    });
  }

  it("every page has at least one section", () => {
    const data = live();
    for (const p of data.pages) {
      expect(p.sections.length).toBeGreaterThan(0);
    }
  });

  it("has exactly one feature page, the night page travel", () => {
    const data = live();
    const features = data.pages.filter((p) => p.feature);
    expect(features.map((p) => p.slug)).toEqual(["travel"]);
    expect(features[0].world).toBe("night");
  });

  it("puts a TOKYO row on the travel board", () => {
    const data = live();
    const travel = data.pages.find((p) => p.slug === "travel");
    expect(travel).toBeDefined();
    const rows = (travel?.sections ?? [])
      .filter((s) => s.kind === "board")
      .flatMap((s) => s.items);
    expect(rows.some((row) => row.title === "TOKYO")).toBe(true);
  });
});
