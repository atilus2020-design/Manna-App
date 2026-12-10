import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import pkg from "./package.json" with { type: "json" };
import { VitePWA } from "vite-plugin-pwa";

// PWA config owned by mobile-pwa-expert. Source of truth: docs/03-pwa-installability.md §4–§5.
const OFF_API_HOST = /^https:\/\/world\.openfoodfacts\.org$/;
const OFF_IMAGE_HOST = /^https:\/\/(?:images|static)\.openfoodfacts\.org$/;

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    preact(),
    VitePWA({
      registerType: "prompt", // we show our own "Update available" toast (src/lib/pwa.ts)
      includeManifestIcons: false, // icons are already matched by globPatterns (avoids duplicate precache entries)
      injectRegister: false, // registration happens in src/lib/pwa.ts via virtual:pwa-register
      manifest: {
        name: "Manna — Food Scanner",
        short_name: "Manna",
        id: "/",
        start_url: "/?source=pwa",
        scope: "/",
        display: "standalone",
        orientation: "portrait",
        background_color: "#ffffff",
        theme_color: "#24613F",
        description: "Scan food barcodes for ingredients, nutrition, allergens and additive risk.",
        lang: "en",
        categories: ["food", "health", "lifestyle"],
        prefer_related_applications: false,
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
        shortcuts: [
          { name: "Scan", short_name: "Scan", url: "/scan", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
          { name: "Compare", short_name: "Compare", url: "/compare", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
        ],
        // screenshots (docs/03 §4) are added once real captures exist in /public/screens.
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,ico,json}"],
        // The admin Agent Console chunk (src/console/ConsoleApp.tsx) is never precached; /console is NetworkOnly below.
        globIgnores: ["icons/icon.svg", "assets/ConsoleApp-*"],
        cleanupOutdatedCaches: true,
        navigateFallback: "/index.html",
        // Netlify Functions and the Agent Console must never be served from the SW.
        navigateFallbackDenylist: [/^\/api\//, /^\/console/],
        runtimeCaching: [
          {
            // Our Netlify Functions: always network, never cached.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/api/"),
            handler: "NetworkOnly",
          },
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/console"),
            handler: "NetworkOnly",
          },
          {
            // Lazy zxing-wasm decoder (iOS / no native BarcodeDetector): cache after first use.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.endsWith(".wasm"),
            handler: "CacheFirst",
            options: {
              cacheName: "decoder-wasm",
              expiration: { maxEntries: 2 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: ({ url }) =>
              OFF_API_HOST.test(url.origin) && /^\/api\/v[0-9.]+\/product\//.test(url.pathname),
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "off-products",
              expiration: { maxEntries: 300, maxAgeSeconds: 7 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: ({ url }) => OFF_IMAGE_HOST.test(url.origin),
            handler: "CacheFirst",
            options: {
              cacheName: "off-images",
              expiration: { maxEntries: 200, maxAgeSeconds: 30 * 24 * 60 * 60, purgeOnQuotaError: true },
              // Images load with crossorigin="anonymous"; never cache opaque or error responses.
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: ({ url }) =>
              OFF_API_HOST.test(url.origin) &&
              (url.pathname.startsWith("/cgi/search.pl") || /^\/api\/v[0-9.]+\/search/.test(url.pathname)),
            handler: "NetworkFirst",
            options: {
              cacheName: "off-search",
              networkTimeoutSeconds: 4,
              expiration: { maxEntries: 50, maxAgeSeconds: 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  test: {
    environment: "jsdom",
    setupFiles: ["tests/setup.ts"],
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
  },
} as any);
