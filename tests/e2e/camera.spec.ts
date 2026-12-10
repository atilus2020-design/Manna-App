// Smoke: "Turn on camera" starts the (fake) camera without error. Decoding a real barcode image is out of scope here.
import { test, expect, seedProfile } from "./fixtures";

test("Turn on camera starts the scanner with a fake stream", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await seedProfile(page, { allergens: [] });
  await page.goto("/scan");
  await page.getByRole("button", { name: "Turn on camera" }).click();
  await expect(page.getByText("Point the camera at a barcode").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Camera is off for Manna" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "No camera found" })).toHaveCount(0);
  const playing = await page.evaluate(() => { const v = document.querySelector("video"); return !!v && !!v.srcObject; });
  expect(playing).toBe(true);
  expect(errors).toEqual([]);
  // manual entry stays available while the camera is live
  await expect(page.getByLabel("Or type the barcode")).toBeVisible();
});
