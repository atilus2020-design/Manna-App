// Loads glass-card.css in Chromium and reports the computed background/backdrop-filter
// in light, dark, and prefers-contrast: more.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const css = readFileSync(new URL("./glass-card.css", import.meta.url), "utf8");
const html = `<style>${css}</style><div class="glass-card">Tab bar</div>`;
const browser = await chromium.launch();
for (const opts of [{ colorScheme: "light" }, { colorScheme: "dark" }, { colorScheme: "light", contrast: "more" }]) {
  const page = await browser.newPage(opts);
  await page.setContent(html);
  const s = await page.locator(".glass-card").evaluate((el) => { const c = getComputedStyle(el); return { bg: c.backgroundColor, bf: c.backdropFilter }; });
  console.log(JSON.stringify(opts), "->", s.bg, "|", s.bf);
  await page.close();
}
await browser.close();
