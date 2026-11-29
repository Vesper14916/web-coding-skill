import { defineConfig, devices } from "@playwright/test";

// Headless only. In cloud containers whose preinstalled Chromium does not match this
// Playwright release, set E2E_BROWSER_PATH to the preinstalled binary. CI installs the
// matching browser itself.
const executablePath = process.env.E2E_BROWSER_PATH || undefined;
const launchOptions = {
  executablePath,
  // Software WebGL, so the shader path is exercised without a GPU.
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
};

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // One worker in CI: two pages of software WebGL starve a small runner.
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://127.0.0.1:3217",
    trace: "on-first-retry",
    locale: "en-GB",
    timezoneId: "UTC",
  },
  webServer: {
    command: "npx next start -p 3217 -H 127.0.0.1",
    url: "http://127.0.0.1:3217",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, launchOptions } },
    { name: "phone", use: { ...devices["Pixel 7"], viewport: { width: 375, height: 812 }, launchOptions } },
  ],
});
