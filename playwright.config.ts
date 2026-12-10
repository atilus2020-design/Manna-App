import { defineConfig, devices } from "@playwright/test";

// QA-owned. Run with:  npx playwright test --trace off
// The app is served from a production build (service worker + real bundles).
const PORT = 4173;

export default defineConfig({
  testDir: "./tests",
  testMatch: ["e2e/**/*.spec.ts", "a11y/**/*.spec.ts"],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [["list"]],
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "off",
    screenshot: "off",
    video: "off",
    serviceWorkers: "block", // network mocks must see every request; SW is covered by tests/pwa.test.ts + Lighthouse
  },
  webServer: {
    command: `npx vite build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
  projects: [
    {
      name: "mobile-390",
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: false, hasTouch: true },
      testIgnore: /reflow|camera/,
    },
    {
      name: "reflow-320",
      use: { ...devices["Desktop Chrome"], viewport: { width: 320, height: 640 } },
      testMatch: /reflow\.spec\.ts/,
    },
    {
      name: "camera",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 390, height: 844 },
        launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
      },
      testMatch: /camera\.spec\.ts/,
    },
  ],
});
