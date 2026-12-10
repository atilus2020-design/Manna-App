// Example 01: map OFF allergens_tags / traces_tags to a verdict for the user's profile.
// Rules (docs/02 §2), first match wins:
//   Contains          - a profile allergen is in allergens_tags (mandatory declaration, EU FIC Art. 21 / FALCPA)
//   May contain       - a profile allergen is in traces_tags (voluntary precautionary statement, EU FIC Art. 36(3)(a))
//   Unknown           - allergens_tags empty AND ingredients_text empty: not enough data
//   None listed       - otherwise. Worded "none of your allergens are listed", never "safe".
// Run:  node knowledge/nutrition-data-scientist/examples/01-allergen-verdict.mjs
// Uses Manna's recorded OFF fixtures (tests/fixtures/off) plus one synthetic empty product.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/** EU Annex II (14) and US Big 9 -> OFF allergen tag (all 14 tags verified in the OFF taxonomy 2026-12-10). */
export const PROFILE_TO_OFF = {
  gluten: "en:gluten",            // EU #1 cereals containing gluten; covers US "wheat"
  crustaceans: "en:crustaceans",  // EU #2; US "Crustacean shellfish"
  eggs: "en:eggs", fish: "en:fish", peanuts: "en:peanuts", soybeans: "en:soybeans",
  milk: "en:milk",                // EU #7 includes lactose
  nuts: "en:nuts",                // EU #8 = 8 named tree nuts; US "tree nuts"
  celery: "en:celery", mustard: "en:mustard",
  sesame: "en:sesame-seeds",      // EU #11; US 9th allergen since 1 Jan 2023 (FASTER Act)
  sulphites: "en:sulphur-dioxide-and-sulphites", // EU #12, only above 10 mg/kg or 10 mg/L as SO2
  lupin: "en:lupin", molluscs: "en:molluscs",
};

const nonEmpty = (s) => typeof s === "string" && s.trim() !== "";

export function allergyVerdict(product, profile) {
  if (profile.length === 0) return { verdict: "No allergens selected" };
  const lower = (xs) => new Set((xs ?? []).map((t) => String(t).toLowerCase()));
  const contains = lower(product.allergens_tags);
  const traces = lower(product.traces_tags);
  const hits = (set) => profile.filter((id) => set.has(PROFILE_TO_OFF[id]));

  const c = hits(contains);
  if (c.length) return { verdict: "Contains", allergens: c };
  const m = hits(traces);
  if (m.length) return { verdict: "May contain", allergens: m };
  if (contains.size === 0 && !nonEmpty(product.ingredients_text)) return { verdict: "Unknown", note: "Not enough data. Read the label." };
  return { verdict: "None listed", note: "None of your allergens are listed. Always check the package label." };
}

// ---- Demo -----------------------------------------------------------------------
const here = dirname(fileURLToPath(import.meta.url));
const dir = process.env.OFF_FIXTURES ?? join(here, "../../../tests/fixtures/off");
const load = (f) => JSON.parse(readFileSync(join(dir, f), "utf8")).product;

const nutella = load("nutella-3017624010701.json");
const kinder = load("kinder-bueno-8000500037560.json");
const cola = load("coca-cola-5449000000996.json");
const empty = { product_name: "Synthetic: no ingredients, no tags" };

const cases = [
  ["Nutella", nutella, ["nuts"], "Contains"],
  ["Nutella", nutella, ["milk"], "May contain"],          // see data-quality note below
  ["Nutella", nutella, ["peanuts"], "None listed"],
  ["Kinder Bueno", kinder, ["gluten", "sesame"], "Contains"],
  ["Coca-Cola", cola, ["milk", "nuts", "gluten"], "None listed"],
  ["Synthetic empty", empty, ["milk"], "Unknown"],
];

let failed = 0;
for (const [name, p, profile, expected] of cases) {
  const v = allergyVerdict(p, profile);
  const ok = v.verdict === expected;
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name.padEnd(15)} profile=${JSON.stringify(profile).padEnd(28)} -> ${v.verdict}${v.allergens ? " " + JSON.stringify(v.allergens) : ""}`);
}

// Data-quality check: Nutella's ingredients_text says "skimmed milk powder" but OFF lists milk only in traces_tags.
const milkInText = /\bmilk\b/i.test(nutella.ingredients_text ?? "");
const milkTagged = (nutella.allergens_tags ?? []).includes("en:milk");
console.log(`note Nutella: ingredients_text mentions milk=${milkInText}, allergens_tags has en:milk=${milkTagged}`);
console.log("     -> tags under-report here; UI must keep 'check the label' and never upgrade May contain to safe.");

if (failed) process.exit(1);
console.log(`ok - ${cases.length} cases`);
