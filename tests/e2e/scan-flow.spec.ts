import { test, expect, seedProfile, CODES } from "./fixtures";

const lookup = async (page: import("@playwright/test").Page, code: string) => {
  await page.goto("/scan");
  await page.getByLabel("Or type the barcode").fill(code);
  await page.getByRole("button", { name: "Look up" }).click();
};

test.describe("first run", () => {
  test("setup sheet: pick peanuts + tree nuts, save, then Nutella says Contains", async ({ page }) => {
    await page.goto("/");
    const sheet = page.getByRole("dialog", { name: "Welcome to Manna" });
    await expect(sheet).toBeVisible();
    await sheet.getByRole("checkbox", { name: /Peanuts/ }).check();
    await sheet.getByRole("checkbox", { name: /Tree nuts/ }).check();
    await sheet.getByRole("button", { name: "Save and start scanning" }).click();
    await expect(sheet).toBeHidden();
    await page.getByLabel("Or type the barcode").fill(CODES.nutella);
    await page.getByRole("button", { name: "Look up" }).click();
    const alert = page.getByRole("alert").filter({ hasText: "Contains" });
    await expect(alert).toContainText(/tree nuts/i);
    await expect(page.getByRole("heading", { level: 1, name: /Nutella/i })).toBeFocused();
  });

  test("skip path: no profile gives 'Set up your allergies' instead of a verdict", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("dialog").getByRole("button", { name: "Skip for now" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await page.getByLabel("Or type the barcode").fill(CODES.nutella);
    await page.getByRole("button", { name: "Look up" }).click();
    await expect(page.getByText("Set up your allergies to see a verdict")).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("setup sheet does not reappear after skip + reload", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Skip for now" }).click();
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Scan" })).toBeVisible();
    await expect(page.getByRole("dialog")).toBeHidden();
  });
});

test.describe("verdicts", () => {
  test("Nutella with peanuts+nuts profile: Contains, role=alert, focus on h1", async ({ page }) => {
    await seedProfile(page, { allergens: ["peanuts", "nuts"] });
    await lookup(page, CODES.nutella);
    const alert = page.getByRole("alert").filter({ hasText: /Contains/ });
    await expect(alert).toBeVisible();
    await expect(page.locator("[data-verdict]")).toHaveAttribute("data-verdict", "contains");
    await expect(page.locator("h1")).toBeFocused();
  });

  test("allergen only in traces gives 'May contain' (not Contains, not none)", async ({ page }) => {
    await seedProfile(page, { allergens: ["peanuts"] });
    await lookup(page, CODES.traces);
    await expect(page.locator("[data-verdict]")).toHaveAttribute("data-verdict", "may_contain");
    await expect(page.locator("[data-verdict]")).toContainText("May contain peanuts");
  });

  test("no allergens + no ingredients is Unknown, never the 'none listed' tick", async ({ page }) => {
    await seedProfile(page, { allergens: ["peanuts"] });
    await lookup(page, CODES.unknown);
    await expect(page.locator("[data-verdict]")).toHaveAttribute("data-verdict", "unknown");
    await expect(page.locator("[data-verdict]")).toContainText("Not enough data");
    await expect(page.getByText("None of your allergens are listed")).toHaveCount(0);
  });

  test("clean product gives 'None of your allergens are listed'", async ({ page }) => {
    await seedProfile(page, { allergens: ["peanuts"] });
    await lookup(page, CODES.cola);
    await expect(page.locator("[data-verdict]")).toHaveAttribute("data-verdict", "none_listed");
    await expect(page.locator("[data-verdict]")).toContainText("None of your allergens are listed");
  });

  test("ham with E250: High, and the detail sheet has a source link", async ({ page }) => {
    await seedProfile(page, { allergens: [] });
    await page.goto(`/product/${CODES.ham}`);
    const row = page.getByRole("button", { name: /E250/ });
    await expect(row).toContainText("High");
    await row.click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toContainText("High");
    await expect(sheet.getByRole("link", { name: /Read the evaluation/ }).first()).toHaveAttribute("href", /^https:\/\//);
  });

  test("result pages never use the word 'safe' (content rule)", async ({ page }) => {
    await seedProfile(page, { allergens: ["peanuts", "nuts"] });
    for (const code of [CODES.nutella, CODES.ham, CODES.cola, CODES.unknown, CODES.traces, CODES.notFound]) {
      await page.goto(`/product/${code}`);
      await expect(page.locator("h1")).not.toHaveText("Looking up product");
      const txt = await page.locator("#app, body").first().innerText();
      expect(txt, `product ${code}`).not.toMatch(/\bsafe(ly|ty)?\b/i);
    }
  });

  test("'Always check the package label.' is not shown twice in a row under the verdict banner", async ({ page }) => {
    await seedProfile(page, { allergens: ["peanuts", "nuts"] });
    await page.goto(`/product/${CODES.nutella}`);
    const banner = page.locator("[data-verdict]");
    await expect(banner).toBeVisible();
    // Verdict detail already ends with the sentence; the standalone line right after the banner repeats it.
    const inBanner = await banner.getByText("Always check the package label.").count();
    const standaloneAfter = await banner.locator("xpath=following-sibling::p[1][normalize-space()='Always check the package label.']").count();
    expect(inBanner + standaloneAfter, "sentence appears once next to the verdict").toBeLessThanOrEqual(1);
  });
});

test.describe("lookup states", () => {
  test("not-found barcode (OFF 404 + JSON) shows the not-found state and manual entry", async ({ page }) => {
    await seedProfile(page);
    await lookup(page, CODES.notFound);
    await expect(page.getByRole("heading", { level: 1, name: "We couldn't find this product" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Add it to Open Food Facts/ })).toBeVisible();
    await expect(page.getByLabel("Or type the barcode")).toBeVisible();
  });

  test("not-found is cached: second visit makes no second OFF request", async ({ page, net }) => {
    await seedProfile(page);
    await page.goto(`/product/${CODES.notFound}`);
    await expect(page.getByRole("heading", { level: 1, name: "We couldn't find this product" })).toBeVisible();
    const before = net.offProductRequests.filter((c) => c === CODES.notFound).length;
    expect(before).toBe(1);
    await page.getByRole("link", { name: "Scan" }).click();
    await page.getByLabel("Or type the barcode").fill(CODES.notFound);
    await page.getByRole("button", { name: "Look up" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "We couldn't find this product" })).toBeVisible();
    expect(net.offProductRequests.filter((c) => c === CODES.notFound).length).toBe(1);
  });

  test("invalid barcode shows an inline error and does not navigate or fetch", async ({ page, net }) => {
    await seedProfile(page);
    await lookup(page, CODES.invalid);
    await expect(page.getByRole("alert")).toContainText("That barcode doesn't look right");
    await expect(page).toHaveURL(/\/scan$/);
    expect(net.offProductRequests).toEqual([]);
    await expect(page.getByLabel("Or type the barcode")).toHaveAttribute("aria-invalid", "true");
  });

  test("deep link to an invalid code shows the invalid state, no request", async ({ page, net }) => {
    await seedProfile(page);
    await page.goto(`/product/${CODES.invalid}`);
    await expect(page.getByText("That barcode doesn't look right").first()).toBeVisible();
    expect(net.offProductRequests).toEqual([]);
  });
});

test.describe("history and compare", () => {
  test("history lists scanned items", async ({ page }) => {
    await seedProfile(page, { allergens: ["peanuts"] });
    await lookup(page, CODES.nutella);
    await expect(page.locator("h1")).toContainText(/Nutella/i);
    await page.goto("/history");
    await expect(page.getByRole("heading", { level: 1, name: "History" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Nutella/i })).toBeVisible();
  });

  test("compare two products renders a real table with Lowest markers", async ({ page }) => {
    await seedProfile(page, { allergens: [] });
    for (const code of [CODES.nutella, CODES.cola]) {
      await page.goto(`/product/${code}`);
      await page.getByRole("button", { name: /^Add .* to compare$/ }).click();
    }
    await page.goto("/compare");
    const table = page.getByRole("table");
    await expect(table).toBeVisible();
    await expect(table.locator("caption")).not.toBeEmpty();
    await expect(table.locator("th[scope=col]")).toHaveCount(2);
    await expect(table.locator("th[scope=row]").first()).toBeVisible();
    await expect(table.getByText("Lowest").first()).toBeVisible();
  });
});

test.describe("offline", () => {
  test("banner appears offline; a previously opened product re-opens from the device cache without OFF", async ({ page, context, net }) => {
    await seedProfile(page, { allergens: ["peanuts"] });
    await page.goto(`/product/${CODES.nutella}`);
    await expect(page.locator("h1")).toContainText(/Nutella/i);
    const requests = net.offProductRequests.length;
    await context.setOffline(true);
    await expect(page.getByText("You're offline. Saved products still work.")).toBeVisible();
    await page.getByRole("link", { name: "Scan" }).click();
    await page.getByLabel("Or type the barcode").fill(CODES.nutella);
    await page.getByRole("button", { name: "Look up" }).click();
    await expect(page.locator("h1")).toContainText(/Nutella/i);
    await expect(page.locator("[data-verdict]")).toBeVisible();
    expect(net.offProductRequests.length).toBe(requests);
    await context.setOffline(false);
    await expect(page.getByText("Back online")).toBeVisible();
  });

  test("offline and not cached: friendly offline state, never a verdict", async ({ page, context }) => {
    await seedProfile(page, { allergens: ["peanuts"] });
    await page.goto("/scan");
    await context.setOffline(true);
    // page.route fulfils requests even when the context is offline, so make OFF unreachable explicitly.
    await context.route("**/api/v3/product/**", (r) => r.abort("internetdisconnected"));
    await page.getByLabel("Or type the barcode").fill(CODES.cola);
    await page.getByRole("button", { name: "Look up" }).click();
    await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("[data-verdict]")).toHaveCount(0);
  });
});

test.describe("recipe", () => {
  test("200 renders the recipe as plain text (no HTML injection)", async ({ page, context }) => {
    await seedProfile(page, { allergens: ["peanuts"] });
    await page.goto(`/product/${CODES.nutella}/recipe`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/healthier homemade/i);
    await expect(page.getByText("Suggested by AI. Review before cooking.")).toBeVisible();
    await expect(page.getByText("<script>window.__xss=1</script>", { exact: false })).toBeVisible();
    await expect(page.locator("main b, #app b")).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
    void context;
  });

  test("503 falls back to swap cards", async ({ page, context }) => {
    await mockNetwork503(context);
    await seedProfile(page, { allergens: [] });
    await page.goto(`/product/${CODES.nutella}/recipe`);
    await expect(page.getByRole("heading", { level: 1, name: "Simple swaps you can try" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 3 }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  });
});

import { mockNetwork } from "./fixtures";
async function mockNetwork503(context: import("@playwright/test").BrowserContext) {
  // Re-register with 503; routes registered later take precedence over the fixture's default.
  await context.route("**/api/recipe", (r) => r.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
  void mockNetwork;
}
