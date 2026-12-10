// axe-core on every view and key state, light and dark. Gate: zero serious/critical violations.
import { test, expect, seedProfile, CODES, axe, fmt } from "../e2e/fixtures";
import type { Page } from "@playwright/test";

const ready = (page: Page) => expect(page.locator("h1")).not.toHaveText(/Looking up product|^$/);

interface State { name: string; profile?: string[] | null; run: (page: Page) => Promise<void> }
const states: State[] = [
  { name: "scan (camera prompt)", profile: [], run: async (p) => { await p.goto("/scan"); await expect(p.getByRole("button", { name: "Turn on camera" })).toBeVisible(); } },
  { name: "scan with recent scans", profile: ["peanuts"], run: async (p) => { await p.goto(`/product/${CODES.nutella}`); await ready(p); await p.goto("/scan"); await expect(p.getByText("Recent scans")).toBeVisible(); } },
  { name: "scan with invalid barcode error", profile: [], run: async (p) => { await p.goto("/scan"); await p.getByLabel("Or type the barcode").fill(CODES.invalid); await p.getByRole("button", { name: "Look up" }).click(); await expect(p.getByRole("alert")).toBeVisible(); } },
  { name: "settings", profile: ["peanuts", "nuts"], run: async (p) => { await p.goto("/settings"); await expect(p.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible(); } },
  { name: "settings: how score works sheet", profile: [], run: async (p) => { await p.goto("/settings"); await p.getByRole("button", { name: "How the Manna score works" }).click(); await expect(p.getByRole("dialog")).toBeVisible(); } },
  { name: "setup sheet open (from no-profile verdict)", profile: null, run: async (p) => { await p.goto(`/product/${CODES.nutella}`); await p.getByRole("button", { name: "Set up allergies" }).click(); await expect(p.getByRole("dialog", { name: "Welcome to Manna" })).toBeVisible(); } },
  { name: "result: contains", profile: ["peanuts", "nuts"], run: async (p) => { await p.goto(`/product/${CODES.nutella}`); await expect(p.getByRole("alert").filter({ hasText: "Contains" })).toBeVisible(); } },
  { name: "result: may contain", profile: ["peanuts"], run: async (p) => { await p.goto(`/product/${CODES.traces}`); await expect(p.locator("[data-verdict=may_contain]")).toBeVisible(); } },
  { name: "result: none listed", profile: ["peanuts"], run: async (p) => { await p.goto(`/product/${CODES.cola}`); await expect(p.locator("[data-verdict=none_listed]")).toBeVisible(); } },
  { name: "result: unknown", profile: ["peanuts"], run: async (p) => { await p.goto(`/product/${CODES.unknown}`); await expect(p.locator("[data-verdict=unknown]")).toBeVisible(); } },
  { name: "result: no profile", profile: null, run: async (p) => { await p.goto(`/product/${CODES.ham}`); await ready(p); await expect(p.getByText("Set up your allergies to see a verdict")).toBeVisible(); } },
  { name: "result: ham additives (E250 High)", profile: [], run: async (p) => { await p.goto(`/product/${CODES.ham}`); await expect(p.getByRole("button", { name: /E250/ })).toBeVisible(); } },
  { name: "result: additive detail sheet", profile: [], run: async (p) => { await p.goto(`/product/${CODES.ham}`); await p.getByRole("button", { name: /E250/ }).click(); await expect(p.getByRole("dialog")).toBeVisible(); } },
  { name: "result: more actions sheet", profile: [], run: async (p) => { await p.goto(`/product/${CODES.cola}`); await ready(p); await p.getByRole("button", { name: "More actions" }).click(); await expect(p.getByRole("dialog")).toBeVisible(); } },
  { name: "result: not found", profile: [], run: async (p) => { await p.goto(`/product/${CODES.notFound}`); await expect(p.getByRole("heading", { level: 1, name: "We couldn't find this product" })).toBeVisible(); } },
  { name: "result: invalid barcode", profile: [], run: async (p) => { await p.goto(`/product/${CODES.invalid}`); await expect(p.getByText("That barcode doesn't look right").first()).toBeVisible(); } },
  { name: "history (empty)", profile: [], run: async (p) => { await p.goto("/history"); await expect(p.getByText("No scans yet")).toBeVisible(); } },
  { name: "history (with items)", profile: ["peanuts"], run: async (p) => { for (const c of [CODES.nutella, CODES.cola, CODES.unknown]) { await p.goto(`/product/${c}`); await ready(p); } await p.goto("/history"); await expect(p.getByRole("link", { name: /Nutella/i })).toBeVisible(); } },
  { name: "compare (empty)", profile: [], run: async (p) => { await p.goto("/compare"); await expect(p.getByText("Compare up to 4 products")).toBeVisible(); } },
  { name: "compare (2 products)", profile: ["peanuts"], run: async (p) => { for (const c of [CODES.nutella, CODES.cola]) { await p.goto(`/product/${c}`); await p.getByRole("button", { name: /^Add .* to compare$/ }).click(); } await p.goto("/compare"); await expect(p.getByText("Lowest").first()).toBeVisible(); } },
  { name: "compare: add product picker", profile: [], run: async (p) => { await p.goto("/compare"); await p.getByRole("button", { name: "Add product" }).first().click(); await expect(p.getByRole("dialog")).toBeVisible(); } },
  { name: "recipe (200)", profile: ["peanuts"], run: async (p) => { await p.goto(`/product/${CODES.nutella}/recipe`); await expect(p.getByText("Suggested by AI. Review before cooking.")).toBeVisible(); } },
  { name: "recipe (503 swap cards)", profile: [], run: async (p) => { await p.context().route("**/api/recipe", (r) => r.fulfill({ status: 503, body: "{}" })); await p.goto(`/product/${CODES.nutella}/recipe`); await expect(p.getByRole("heading", { level: 1, name: "Simple swaps you can try" })).toBeVisible(); } },
  { name: "unknown route", profile: [], run: async (p) => { await p.goto("/nope"); await expect(p.locator("h1")).toBeVisible(); } },
];

for (const scheme of ["light", "dark"] as const) {
  test.describe(`axe ${scheme}`, () => {
    test.use({ colorScheme: scheme });
    for (const s of states) {
      test(`${s.name}`, async ({ page }) => {
        if (s.profile) await seedProfile(page, { allergens: s.profile });
        else await seedProfile(page, {});
        await page.emulateMedia({ colorScheme: scheme });
        await s.run(page);
        await page.waitForTimeout(400); // let enter animations settle (axe contrast is sampled live)
        const v = await axe(page);
        expect(fmt(v), `${s.name} (${scheme})`).toEqual([]);
      });
    }
  });
}
