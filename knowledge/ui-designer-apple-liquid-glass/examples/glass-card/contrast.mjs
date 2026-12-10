// WCAG 2.2 contrast check for glass-card.css (light and dark).
// Usage: node contrast.mjs [path/to/glass-card.css]
// Formula: WCAG 2.2 glossary — contrast ratio and relative luminance (sRGB, 0.04045 threshold).
// Translucent colours are alpha-composited over a WORST-CASE backdrop (pure black and pure
// white), ignoring any help from blur, because iOS Safari can't report Reduce Transparency.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const cssPath = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), "glass-card.css");
const css = readFileSync(cssPath, "utf8");

// --- parse custom properties: first :root block = light, :root inside dark media = dark ---
function props(block) {
  const out = {};
  for (const m of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}
const lightBlock = css.match(/^:root\s*{([^}]*)}/m)[1];
const darkBlock = css.match(/prefers-color-scheme:\s*dark\)\s*{\s*:root\s*{([^}]*)}/)[1];
const light = props(lightBlock);
const dark = { ...light, ...props(darkBlock) };

// --- colour parsing ---
function parse(c) {
  c = c.trim();
  let m = c.match(/^#([0-9a-f]{6})$/i);
  if (m) return { r: parseInt(m[1].slice(0, 2), 16), g: parseInt(m[1].slice(2, 4), 16), b: parseInt(m[1].slice(4), 16), a: 1 };
  m = c.match(/^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*(?:\/\s*([\d.]+))?\s*\)$/);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  throw new Error(`Unsupported colour: ${c}`);
}
const over = (fg, bg) => ({ r: fg.a * fg.r + (1 - fg.a) * bg.r, g: fg.a * fg.g + (1 - fg.a) * bg.g, b: fg.a * fg.b + (1 - fg.a) * bg.b, a: 1 });
const lin = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ({ r, g, b }) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const ratio = (a, b) => { const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x); return (l1 + 0.05) / (l2 + 0.05); };

const BLACK = parse("#000000"), WHITE = parse("#ffffff");

// Lowest fill alpha (2 dp) that keeps `text` >= min over BOTH worst-case backdrops.
function minAlpha(fill, text, min) {
  for (let a = 0; a <= 1.0001; a += 0.01) {
    const f = { ...fill, a };
    if ([BLACK, WHITE].every((bd) => ratio(text, over(f, bd)) >= min)) return a.toFixed(2);
  }
  return "none";
}

// [label, fg var, bg var, threshold, expect]  expect = "pass" | "fail" (documented failure)
const checks = [
  ["Body text on SOLID fallback", "--glass-text", "--glass-fill-solid", 4.5, "pass"],
  ["Secondary text on SOLID fallback", "--glass-text-secondary", "--glass-fill-solid", 4.5, "pass"],
  ["Body text on GLASS (worst backdrop)", "--glass-text", "--glass-fill", 4.5, "pass"],
  ["Secondary text on GLASS (worst backdrop)", "--glass-text-secondary", "--glass-fill", 4.5, "pass"],
  ["Focus ring vs solid card (1.4.11)", "--focus-ring", "--glass-fill-solid", 3, "pass"],
  ["Focus ring vs page bg (1.4.11)", "--focus-ring", "--page-bg", 3, "pass"],
  ["Primary button label on accent", "--on-accent", "--accent", 4.5, "pass"],
  ["White text on scan chip (60% dim, worst backdrop)", "#ffffff", "--scan-dim", 4.5, "pass"],
  ["White text on HIG 35% dim (worst backdrop)", "#ffffff", "--scan-dim-apple-35", 4.5, "fail"],
];

let unexpected = 0;
for (const [scheme, vars] of [["light", light], ["dark", dark]]) {
  console.log(`\n== ${scheme} ==`);
  for (const [label, fgVar, bgVar, min, expect] of checks) {
    const fg = parse(fgVar.startsWith("--") ? vars[fgVar] : fgVar);
    const bg = parse(vars[bgVar]);
    const backdrops = bg.a < 1 ? [["black", BLACK], ["white", WHITE]] : [["-", null]];
    const results = backdrops.map(([n, bd]) => [n, ratio(fg, bd ? over(bg, bd) : bg)]);
    const worst = Math.min(...results.map((r) => r[1]));
    const ok = worst >= min; // WCAG: never round before comparing
    const tag = ok ? "PASS" : "FAIL";
    if ((expect === "pass") !== ok) unexpected++;
    const detail = results.map(([n, r]) => (n === "-" ? r.toFixed(2) : `${n} ${r.toFixed(2)}`)).join(", ");
    const hint = bg.a < 1 && !ok ? `  (min alpha for ${min}:1 = ${minAlpha(bg, fg, min)})` : "";
    console.log(`${tag}  ${worst.toFixed(2)}:1 >= ${min}  ${label}  [${detail}]${expect === "fail" ? "  (expected FAIL, documented)" : ""}${hint}`);
  }
}
console.log(unexpected ? `\n${unexpected} unexpected result(s)` : "\nAll results as expected.");
process.exit(unexpected ? 1 : 0);
