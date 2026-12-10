// Temporary config used to run the knowledge examples outside tests/.
// Run from the directory holding this file (with node_modules symlinked to the repo's):
//   npx playwright test -c playwright.examples.config.ts --trace off
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: ["01-route-mock/*.spec.ts", "02-axe-light-dark/*.spec.ts"],
  reporter: [["list"]],
  retries: 0, // a pass on retry is "flaky", which Manna treats as a bug
  timeout: 30_000,
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 390, height: 844 },
    trace: "off",
    serviceWorkers: "block",
  },
  // No webServer: every page is served by page/context.route from a fake origin.
});
