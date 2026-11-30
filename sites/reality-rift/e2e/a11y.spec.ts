import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// G-P1B-07: automated accessibility scan, on the paper side and with the rift torn open.
for (const state of ["paper", "night"] as const) {
  test(`axe: no serious or critical violations (${state} side)`, async ({ page }) => {
    await page.goto(process.env.E2E_WEBGL === "0" ? "/?nowebgl" : "/");
    await page.locator('.rift[data-intro="done"]').waitFor({ timeout: 15_000 });
    if (state === "night") {
      await page.locator(".rift__toggle").click();
      await page.waitForTimeout(1200);
    }
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const bad = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(
      bad.map((v) => `${v.id}: ${v.nodes.length} × ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`),
    ).toEqual([]);
  });
}
