// Temporary Vitest config for these examples only (not the repo's config).
// Run from a copy of this folder that can resolve the repo's node_modules:
//   npx vitest run --config vitest.config.mts
import { defineConfig } from "vitest/config";
import preact from "@preact/preset-vite";

export default defineConfig({
  plugins: [preact()],
  test: {
    environment: "jsdom",
    include: ["**/*.test.tsx", "**/*.test.ts"],
    exclude: ["**/node_modules/**"],
  },
});
