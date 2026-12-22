import { defineConfig, devices } from "@playwright/test";

const CI = !!process.env.CI;
const viewport = { width: 1532, height: 748 }; // each device brings its own size, so this comes after it
const chromium = { name: "chromium", use: { ...devices["Desktop Chrome"], viewport, launchOptions: CI ? {} : { executablePath: "/usr/bin/chromium" } } };

// All three browsers run in CI. On a laptop the installed Chromium is enough.
export default defineConfig({
  testDir: "browser",
  fullyParallel: true,
  workers: CI ? 2 : 3,
  forbidOnly: CI,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: CI ? "github" : "line",
  use: { baseURL: "http://127.0.0.1:4391", contextOptions: { reducedMotion: "reduce" }, trace: CI ? "retain-on-failure" : "off" },
  projects: CI ? [chromium, { name: "firefox", use: { ...devices["Desktop Firefox"], viewport } }, { name: "webkit", use: { ...devices["Desktop Safari"], viewport } }] : [chromium],
  webServer: { command: "node browser/serve.mjs 4391", url: "http://127.0.0.1:4391/gh-watch/", reuseExistingServer: !CI },
});
