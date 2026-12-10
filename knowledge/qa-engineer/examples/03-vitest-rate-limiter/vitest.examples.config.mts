// Temporary Vitest config for this example only (the repo config includes tests/** only).
// Run from this directory with node_modules symlinked to the repo's:
//   npx vitest run --config vitest.examples.config.mts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    root: import.meta.dirname,
    include: ["*.test.ts"],
    environment: "node", // no DOM needed; the repo default is jsdom
    unstubGlobals: true,
  },
});
