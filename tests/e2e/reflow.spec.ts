// WCAG 1.4.10: no horizontal page scroll at 320 CSS px (data tables may scroll inside their own region).
import { test, expect, seedProfile, CODES } from "./fixtures";

const pages: [string, string[]][] = [
  ["/scan", []], ["/settings", ["peanuts", "nuts"]], ["/history", []], ["/compare", []],
  [`/product/${CODES.nutella}`, ["peanuts", "nuts"]], [`/product/${CODES.ham}`, []], [`/product/${CODES.notFound}`, []],
  [`/product/${CODES.nutella}/recipe`, ["peanuts"]],
];
for (const [path, allergens] of pages) {
  test(`no horizontal page scroll at 320px: ${path}`, async ({ page }) => {
    await seedProfile(page, { allergens });
    await page.goto(path);
    await expect(page.locator("h1")).not.toHaveText(/Looking up product/);
    await page.waitForTimeout(500);
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    expect(m.sw, `scrollWidth ${m.sw} vs ${m.cw}`).toBeLessThanOrEqual(m.cw);
  });
}

test("compare table at 320px scrolls inside its own region, not the page", async ({ page }) => {
  await seedProfile(page, { allergens: [] });
  for (const c of [CODES.nutella, CODES.cola, CODES.kinder]) {
    await page.goto(`/product/${c}`);
    await page.getByRole("button", { name: /^Add .* to compare$/ }).click();
  }
  await page.goto("/compare");
  await expect(page.getByRole("table")).toBeVisible();
  await page.waitForTimeout(500);
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(m.sw).toBeLessThanOrEqual(m.cw);
});
