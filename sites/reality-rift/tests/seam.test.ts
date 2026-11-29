import { describe, expect, it } from "vitest";
import { clampFraction, clipPolygon, gravityPull, seamOffset, type SeamState } from "../core/rift/seam";

const still: SeamState = { base: 500, time: 0, amp: 0, pointerAlong: 0, pull: 0, wellWidth: 100 };

describe("seam geometry", () => {
  it("is straight with no wobble and no pull", () => {
    expect(seamOffset(123, still)).toBe(0);
  });

  it("bulges toward the cursor and fades away from it", () => {
    const s = { ...still, pointerAlong: 300, pull: 40 };
    expect(seamOffset(300, s)).toBeCloseTo(40, 5);
    expect(Math.abs(seamOffset(900, s))).toBeLessThan(0.01);
  });

  it("pulls only within reach, toward the cursor, capped", () => {
    expect(gravityPull(900, 500, 200, 60)).toBe(0);
    expect(gravityPull(560, 500, 200, 60)).toBeGreaterThan(0);
    expect(gravityPull(440, 500, 200, 60)).toBeLessThan(0);
    expect(Math.abs(gravityPull(501, 500, 200, 60))).toBeLessThan(1);
  });

  it("clamps the fraction so both sides stay reachable", () => {
    expect(clampFraction(-1)).toBe(0.015);
    expect(clampFraction(2)).toBe(0.985);
  });

  it("builds a closed polygon on the night side for a vertical rift", () => {
    const poly = clipPolygon("vertical", still, { width: 1000, height: 800 }, { left: 0, top: -200, width: 1000, height: 3000 });
    expect(poly.startsWith("polygon(500.0px 0.0px")).toBe(true);
    expect(poly.endsWith("1000.0px 3000.0px, 1000.0px 0.0px)")).toBe(true);
  });

  it("moves a horizontal seam through the layer as the page scrolls", () => {
    const poly = clipPolygon("horizontal", still, { width: 400, height: 800 }, { left: 0, top: -1000, width: 400, height: 5000 });
    // Seam at viewport y 500 is at layer y 1500 after 1000 px of scroll.
    expect(poly.startsWith("polygon(0.0px 1500.0px")).toBe(true);
    expect(poly.endsWith("400.0px 5000.0px, 0.0px 5000.0px)")).toBe(true);
  });
});
