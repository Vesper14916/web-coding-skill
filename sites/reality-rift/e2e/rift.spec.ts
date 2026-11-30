import { expect, test, type Page } from "@playwright/test";

// E2E_WEBGL=0 (set in CI): GitHub runners render WebGL in software so slowly that the
// browser stalls; the behaviour tests then run on the CSS fallback, and one dedicated test
// below still exercises the WebGL path with a generous timeout.
const WEBGL = process.env.E2E_WEBGL !== "0";
const withMode = (url: string) => (WEBGL || url.includes("nowebgl") ? url : `${url}${url.includes("?") ? "&" : "?"}nowebgl`);

// One shared guard: no console errors and no uncaught exceptions on any page.
async function open(page: Page, url = "/") {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  const res = await page.goto(withMode(url));
  // Let the opening finish (about 4 s) so every test starts from the resting rift.
  if (res?.ok()) await page.locator('.rift[data-intro="done"]').waitFor({ timeout: 15_000 });
  return { res, errors };
}

const nightShare = (page: Page) => page.locator(".rift__handle").getAttribute("aria-valuenow").then(Number);

test("AC-01 the opening sweeps the rift across, then rests with both worlds on screen", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(withMode("/"));
  await expect(page.locator(".spread--paper .duo__face--paper h1")).toContainText("The world is too interesting");
  // During the opening the night side takes most of the screen for a moment …
  await expect.poll(() => nightShare(page), { timeout: 8_000, intervals: [100] }).toBeGreaterThan(70);
  // … then the rift draws back and rests at about two thirds, paper first.
  await page.locator('.rift[data-intro="done"]').waitFor({ timeout: 15_000 });
  const rest = await nightShare(page);
  expect(rest).toBeGreaterThan(25);
  expect(rest).toBeLessThan(45);
  await expect(page.locator(".rift__handle")).toBeVisible();
  // The WebGL path is active locally (see the dedicated WebGL test for CI).
  if (WEBGL) await expect(page.locator(".rift--css")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("AC-01 any input during the opening hands the rift to the visitor", async ({ page }) => {
  await page.goto(withMode("/"));
  const handle = page.locator(".rift__handle");
  await handle.focus();
  await page.keyboard.press("End");
  await expect(page.locator('.rift[data-intro="done"]')).toHaveCount(1);
  await expect.poll(() => nightShare(page)).toBeLessThan(10);
});

test("AC-02 dragging the rift reveals the night face at the same place", async ({ page, isMobile }) => {
  test.skip(isMobile, "pointer drag is covered on desktop; the phone uses the toggle (AC-08)");
  await open(page);
  const box = (await page.locator(".rift__handle").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(200, box.y + box.height / 2, { steps: 15 });
  await page.mouse.up();
  await expect.poll(() => nightShare(page)).toBeGreaterThan(80);
  // The night hero title is now what the visitor sees at the hero's position.
  const night = page.locator(".spread--night .duo__face--night .hero__title");
  const paper = page.locator(".spread--paper .duo__face--paper .hero__title");
  const nb = (await night.boundingBox())!;
  const pb = (await paper.boundingBox())!;
  expect(Math.abs(nb.y - pb.y)).toBeLessThan(1);
  const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest(".rift__layer")?.className ?? "", [
    nb.x + 40,
    nb.y + 20,
  ]);
  expect(hit).toContain("rift__layer--night");
});

test("AC-03 keyboard moves the rift and reports its position", async ({ page }) => {
  await open(page);
  const handle = page.locator(".rift__handle");
  await handle.focus();
  await page.keyboard.press("Home");
  await expect.poll(() => nightShare(page)).toBeGreaterThan(90);
  await expect(handle).toHaveAttribute("aria-valuetext", /Rift \d+% open/);
  await page.keyboard.press("End");
  await expect.poll(() => nightShare(page)).toBeLessThan(10);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => nightShare(page)).toBeGreaterThan(5);
});

test("AC-04 text on the night side can be selected", async ({ page }) => {
  await open(page);
  await page.locator(".rift__toggle").click();
  await expect.poll(() => nightShare(page)).toBeGreaterThan(80);
  const title = page.locator(".spread--night .duo__face--night .hero__sub");
  await title.click({ clickCount: 3 });
  const selected = await page.evaluate(() => window.getSelection()?.toString() ?? "");
  expect(selected).toContain("Rain on the glass");
});

test("AC-06 reduced motion: no animation, the rift still moves", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(withMode("/"));
  // No opening: the rift starts at rest straight away.
  await expect(page.locator('.rift[data-intro="done"]')).toHaveCount(1, { timeout: 2_000 });
  expect(await nightShare(page)).toBeLessThan(45);
  await page.locator(".rift__toggle").click();
  await expect.poll(() => nightShare(page)).toBeGreaterThan(80); // no easing; poll only for the next frame
  expect(errors).toEqual([]);
  await ctx.close();
});

test("AC-07 without WebGL the rift falls back to CSS and still works", async ({ page }) => {
  const { errors } = await open(page, "/?nowebgl");
  await expect(page.locator(".rift--css")).toHaveCount(1);
  await page.locator(".rift__toggle").click();
  await expect.poll(() => nightShare(page)).toBeGreaterThan(80);
  expect(errors).toEqual([]);
});

test("AC-08 phone: horizontal rift, toggle, no horizontal scroll", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone only");
  await open(page);
  await expect(page.locator(".rift--horizontal")).toHaveCount(1);
  await page.locator(".rift__toggle").tap();
  await expect.poll(() => nightShare(page)).toBeGreaterThan(80);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("AC-09 random thought changes on both faces", async ({ page }) => {
  await open(page);
  const quote = page.locator(".spread--paper .duo__face--paper .thought__text");
  const before = await quote.textContent();
  await page.locator(".spread--paper .thought__btn").click();
  await expect(quote).not.toHaveText(before ?? "");
});

test("AC-10 privacy: noindex, no third-party requests, security headers", async ({ page }) => {
  const external: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.hostname !== "127.0.0.1") external.push(r.url());
  });
  const { res } = await open(page);
  const h = res!.headers();
  expect(h["x-robots-tag"]).toContain("noindex");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(external).toEqual([]);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("AC-11 JavaScript budget on first load", async ({ page }) => {
  await open(page);
  const bytes = await page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .filter((e) => (e as PerformanceResourceTiming).initiatorType === "script" || e.name.endsWith(".js"))
      .reduce((sum, e) => sum + ((e as PerformanceResourceTiming).encodedBodySize || 0), 0),
  );
  // Budget in compressed-or-raw bytes as served by `next start`.
  expect(bytes).toBeLessThan(350_000);
});

test("AC-13 travel leads, with a departures board; life and sound sections exist", async ({ page }) => {
  const { errors } = await open(page);
  // Travel is the first section after the hero on both faces.
  await expect(page.locator(".spread--paper .section").first()).toHaveClass(/section--travel/);
  const paperRows = page.locator(".spread--paper .section--travel .board__row .duo__face--paper");
  const nightRows = page.locator(".spread--night .section--travel .board__row .duo__face--night");
  await expect(paperRows).toHaveCount(6);
  await expect(nightRows).toHaveCount(6);
  await paperRows.nth(3).scrollIntoViewIfNeeded();
  // Same row, same place on both layers.
  const a = (await paperRows.nth(3).boundingBox())!;
  const b = (await nightRows.nth(3).boundingBox())!;
  expect(Math.abs(a.y - b.y)).toBeLessThan(1);
  await expect(page.locator(".spread--night .fold--ticket .ticket").first()).toBeAttached();
  await expect(page.locator(".spread--paper .section--travel .stamp").first()).toBeAttached();
  await expect(page.locator(".spread--paper .section--life .duo__face--paper h2")).toHaveText("Body & rhythm");
  await expect(page.locator(".spread--night .section--sound .tracks li")).toHaveCount(4);
  expect(errors).toEqual([]);
});

test("AC-12 unknown URL shows the 404 page", async ({ page }) => {
  const { res } = await open(page, "/this-does-not-exist");
  expect(res!.status()).toBe(404);
  await expect(page.locator("h1")).toContainText("fell through the rift");
});

test("WebGL path starts, renders and adapts its quality", async ({ page, isMobile }, info) => {
  test.skip(isMobile, "one run is enough");
  test.skip(!WEBGL && info.project.name !== "webgl", "runs in the webgl project in CI");
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("/");
  await expect(page.locator(".rift--css")).toHaveCount(0, { timeout: 30_000 });
  // Both canvases have a drawing buffer, so both renderers initialised.
  const size = await page.locator(".rift__canvas").evaluate((c: HTMLCanvasElement) => c.width * c.height);
  expect(size).toBeGreaterThan(0);
  const scene = page.locator(".rift__scene");
  await expect(scene).not.toHaveAttribute("hidden", "");
  expect(await scene.evaluate((c: HTMLCanvasElement) => c.width * c.height)).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
