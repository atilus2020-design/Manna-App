// Welcome screen shown on launch, before the scanner (docs/design/flows.md §3a).
import { test, expect, seedProfile, CODES, axe, fmt } from "./fixtures";

test.use({ showIntro: true });

test.describe("welcome screen", () => {
  test("shows on launch; Continue goes to the scanner; not shown again on reload", async ({ page }) => {
    await seedProfile(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Manna" })).toBeVisible();
    await expect(page.getByText("Exodus 16:4")).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0); // no tab bar yet
    await expect(page.getByRole("button", { name: "Turn on camera" })).toHaveCount(0); // camera waits
    await expect(page.getByRole("heading", { level: 1, name: "Manna" })).toBeFocused();
    const cont = page.getByRole("button", { name: "Continue" });
    await page.keyboard.press("Tab");
    await expect(cont).toBeFocused();
    await cont.click();
    await expect(page.getByRole("heading", { level: 1, name: "Scan" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Scan" })).toBeVisible();
  });

  test("tapping anywhere continues", async ({ page }) => {
    await seedProfile(page);
    await page.goto("/scan");
    await page.getByText("Know what's in your food.").click();
    await expect(page.getByRole("heading", { level: 1, name: "Scan" })).toBeVisible();
  });

  test("first launch: welcome comes before the allergy set-up sheet", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("dialog", { name: "Welcome to Manna" })).toHaveCount(0);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("dialog", { name: "Welcome to Manna" })).toBeVisible();
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`no serious accessibility violations (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await seedProfile(page);
      await page.goto("/");
      await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
      const v = await axe(page);
      expect(v, fmt(v).join("\n")).toEqual([]);
    });
  }

  test("deep links skip it", async ({ page }) => {
    await seedProfile(page);
    await page.goto(`/product/${CODES.nutella}`);
    await expect(page.getByRole("button", { name: "Continue" })).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: /Nutella/i })).toBeVisible();
  });
});
