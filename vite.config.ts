import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

// PWA plugin is added by mobile-pwa-expert (see docs/03).
export default defineConfig({
  plugins: [preact()],
  test: {
    environment: "jsdom",
    setupFiles: ["tests/setup.ts"],
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
  },
} as any);
