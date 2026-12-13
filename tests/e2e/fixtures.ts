// Shared e2e helpers: network mocks (no live hosts, ever), profile seeding, axe runner.
import { test as base, expect, type Page, type BrowserContext, type Route } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const FIX = join(process.cwd(), "tests/fixtures/off");
const load = (f: string) => JSON.parse(readFileSync(join(FIX, f), "utf8"));

export const CODES = {
  nutella: "3017624010701",
  ham: "3095758914010",
  kinder: "8000500037560",
  cola: "5449000000996",
  monster: "5060337500401",
  notFound: "0000000000000",
  invalid: "1234567890123",
  unknown: "4006381333931", // valid EAN-13, synthetic: no allergens, no ingredients
  traces: "4012345678901", // valid EAN-13, synthetic: peanut only in traces
} as const;

const FILES: Record<string, string> = {
  [CODES.nutella]: "nutella-3017624010701.json",
  [CODES.ham]: "ham-e250-3095758914010.json",
  [CODES.kinder]: "kinder-bueno-8000500037560.json",
  [CODES.cola]: "coca-cola-5449000000996.json",
  [CODES.monster]: "monster-energy-5060337500401.json",
};

function synth(code: string, name: string, extra: Record<string, unknown>) {
  return { code, status: "success", result: { id: "product_found", name: "Product found" }, product: { code, product_name: name, brands: "Test Brand", ...extra } };
}
const SYNTH: Record<string, unknown> = {
  [CODES.unknown]: synth(CODES.unknown, "Mystery Snack", { allergens_tags: [], traces_tags: [] }),
  [CODES.traces]: synth(CODES.traces, "Trace Bar", { ingredients_text: "Oats, honey", allergens_tags: [], traces_tags: ["en:peanuts"] }),
};

export interface Net { offProductRequests: string[]; recipeCalls: number; blocked: string[] }

/** Route everything: OFF -> fixtures, /api/recipe -> mocked, any other foreign host -> blocked and recorded. */
export async function mockNetwork(context: BrowserContext, opts: { recipe?: "ok" | "503" } = {}): Promise<Net> {
  const net: Net = { offProductRequests: [], recipeCalls: 0, blocked: [] };
  await context.route("**/*", async (route: Route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
      if (url.pathname === "/api/recipe") {
        net.recipeCalls++;
        if (opts.recipe === "503") return route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"unavailable"}' });
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ recipe: RECIPE }) });
      }
      return route.continue();
    }
    if (/^world\.openfoodfacts\.(org|net)$/.test(url.hostname)) {
      if (url.pathname.startsWith("/api/v3/product/")) {
        const code = decodeURIComponent(url.pathname.split("/").pop()!);
        net.offProductRequests.push(code);
        const cors = { "access-control-allow-origin": "*" };
        if (FILES[code]) return route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(load(FILES[code])) });
        if (SYNTH[code]) return route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(SYNTH[code]) });
        // Real OFF answers not-found with HTTP 404 + JSON body (see fixture).
        return route.fulfill({ status: 404, contentType: "application/json", headers: cors, body: JSON.stringify(load("not-found-0000000000000.json")) });
      }
      if (url.pathname.startsWith("/api/v2/search")) {
        const f = /ham/i.test(decodeURIComponent(url.search)) ? "search-hams-e250.json" : "search-hazelnut-spreads-ab.json";
        return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(load(f)) });
      }
    }
    net.blocked.push(url.href);
    return route.fulfill({ status: 204, body: "" }); // images etc.: never leave the machine
  });
  return net;
}

export const RECIPE = {
  title: "Homemade hazelnut spread",
  servings: 8,
  ingredients: [{ item: "roasted hazelnuts", amount: "200 g" }, { item: "cocoa powder", amount: "3 tbsp" }],
  steps: ["Blend the nuts until smooth.", "Stir in cocoa <script>window.__xss=1</script> and <b>sweetener</b>."],
  swaps: [{ from: "palm oil", to: "sunflower oil", why: "Less saturated fat." }],
  allergenNotes: "Contains tree nuts by design.",
  disclaimer: "Check labels.",
};

export interface Seed { allergens?: string[]; setupDone?: boolean; vegan?: boolean }
export async function seedProfile(page: Page, seed: Seed = {}) {
  await page.addInitScript((s) => {
    if (sessionStorage.getItem("__seeded")) return; // seed once per tab, so reloads keep state
    sessionStorage.setItem("__seeded", "1");
    if (s.setupDone !== false) localStorage.setItem("manna.setupDone.v1", JSON.stringify(true));
    if (s.allergens) localStorage.setItem("manna.profile.v1", JSON.stringify({ allergens: s.allergens, vegan: !!s.vegan, vegetarian: false }));
  }, seed);
}

export const test = base.extend<{ net: Net; _guard: void; showIntro: boolean; _intro: void }>({
  // The launch welcome screen (src/features/intro) is skipped by default so flows start on the scanner.
  // Set `test.use({ showIntro: true })` to exercise it.
  showIntro: [false, { option: true }],
  _intro: [async ({ context, showIntro }, use) => {
    if (!showIntro) await context.addInitScript(() => sessionStorage.setItem("manna.introSeen", "1"));
    await use();
  }, { auto: true }],
  net: async ({ context }, use) => {
    const net = await mockNetwork(context);
    await use(net);
    expect(net.blocked.filter((u) => !/\.(png|jpe?g|webp)(\?|$)/.test(u)), "no unexpected foreign requests").toEqual([]);
  },
  // Auto-fixture: every test gets the mocks, so no test can reach a live host by forgetting to ask for them.
  _guard: [async ({ net }, use) => { void net; await use(); }, { auto: true }],
});
export { expect };

export async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  return r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
}
export const fmt = (vs: Awaited<ReturnType<typeof axe>>) => vs.map((v) => `${v.impact} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
