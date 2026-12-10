// Example 02: axe scan in light AND dark on a small page with deliberate violations,
// showing they are detected (one only appears in dark mode) and then fixed.
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

function pageHtml(fixed: boolean) {
  // BROKEN: (1) dark-mode secondary text #5c5c60 on #1c1c1e (low contrast, dark only)
  //         (2) button shows "Look up" but aria-label says "Search"  -> WCAG 2.5.3
  const darkSecondary = fixed ? "#b9c4be" : "#5c5c60";
  const button = fixed ? `<button type="submit">Look up</button>` : `<button type="submit" aria-label="Search">Look up</button>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Manual entry</title>
<style>
  :root { color-scheme: light dark; --bg:#ffffff; --text:#15201a; --secondary:#4d5a53; }
  @media (prefers-color-scheme: dark) { :root { --bg:#1c1c1e; --text:#f2f5f3; --secondary:${darkSecondary}; } }
  body { background: var(--bg); color: var(--text); font: 17px/1.4 system-ui, sans-serif; }
  .hint { color: var(--secondary); font-size: 15px; }
  button { min-height: 44px; min-width: 44px; }
</style></head>
<body><main>
  <h1>Scan a barcode</h1>
  <form>
    <label for="code">Or type the barcode</label>
    <input id="code" inputmode="numeric" autocomplete="off">
    ${button}
    <p class="hint">Barcodes have 8, 12, 13 or 14 digits.</p>
  </form>
</main></body></html>`;
}

async function open(page: Page, fixed: boolean) {
  await page.route("https://manna.test/**", (r) => r.fulfill({ contentType: "text/html", body: pageHtml(fixed) }));
  await page.goto(`https://manna.test/${fixed ? "fixed" : "broken"}`);
}

/** Serious/critical rule ids only — Manna's release gate. */
async function blocking(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => v.id)
    .sort();
}

test("broken page: label mismatch in both schemes, contrast only in dark", async ({ page }) => {
  await open(page, false);

  await page.emulateMedia({ colorScheme: "light" });
  expect(await blocking(page)).toEqual(["label-content-name-mismatch"]);

  await page.emulateMedia({ colorScheme: "dark" });
  expect(await blocking(page)).toEqual(["color-contrast", "label-content-name-mismatch"]);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`fixed page has no serious/critical violations (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await open(page, true);
    expect(await blocking(page)).toEqual([]);
    // getByRole now finds the button by the same words a speech user would say:
    await expect(page.getByRole("button", { name: "Look up", exact: true })).toBeVisible();
  });
}
