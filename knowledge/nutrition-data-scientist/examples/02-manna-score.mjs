// Example 02: the Manna score (docs/02 §5) with a worked arithmetic check.
//   nutrition  = {a:100,b:80,c:60,d:35,e:10}[nutriscore_grade]        weight 0.5
//   processing = {1:100,2:80,3:55,4:20}[nova_group]                    weight 0.2
//   chemicals  = {low:100,moderate:60,high:25,extreme:0}[max level]    weight 0.3
//   Missing part -> drop its weight and re-normalise. Fewer than 2 parts -> "Not enough data".
//   "unknown" chemical level has no points (dropped), and ranks ABOVE low when taking the max.
// The weights are a product choice, not science.
// Run:  node knowledge/nutrition-data-scientist/examples/02-manna-score.mjs

export const WEIGHTS = { nutrition: 0.5, processing: 0.2, chemicals: 0.3 };
const NUTRI = { a: 100, b: 80, c: 60, d: 35, e: 10 };
const NOVA = { 1: 100, 2: 80, 3: 55, 4: 20 };
const CHEM = { low: 100, moderate: 60, high: 25, extreme: 0 };
const ORDER = ["extreme", "high", "moderate", "unknown", "low"]; // most severe first

// Levels from Manna's rules applied to the OFF additives taxonomy (read live 2026-12-10, see docs/05):
// E250 en:high -> high; E150d en:no but ANSES additive of interest -> moderate; others not assessed -> unknown.
const RISK = { "en:e250": "high", "en:e150d": "moderate", "en:e300": "unknown", "en:e301": "unknown",
  "en:e326": "unknown", "en:e450": "high", "en:e322": "unknown", "en:e500": "unknown", "en:e503": "unknown" };

export function maxChemical(p) {
  const tags = p.additives_tags ?? [];
  if (tags.length === 0) return p.ingredients_text?.trim() ? "low" : "unknown";
  const levels = tags.map((t) => RISK[t] ?? RISK[t.replace(/[a-z]+$/, "")] ?? "unknown");
  return ORDER.find((l) => levels.includes(l));
}

export function mannaScore(p) {
  const parts = {};
  if (p.nutriscore_grade in NUTRI) parts.nutrition = NUTRI[p.nutriscore_grade];
  if (p.nova_group in NOVA) parts.processing = NOVA[p.nova_group];
  const chem = maxChemical(p);
  if (chem in CHEM) parts.chemicals = CHEM[chem];
  const keys = Object.keys(parts);
  if (keys.length < 2) return { score: null, parts, chem, reason: "Not enough data" };
  const w = keys.reduce((s, k) => s + WEIGHTS[k], 0);
  const raw = keys.reduce((s, k) => s + parts[k] * WEIGHTS[k], 0) / w;
  return { score: Math.round(raw), raw, parts, chem, weightUsed: w };
}

// Values below are the relevant fields from tests/fixtures/off (copied so the arithmetic is visible).
const products = {
  "Coca-Cola": { nutriscore_grade: "e", nova_group: 4, additives_tags: ["en:e150d"], ingredients_text: "x" },
  "Ham (E250)": { nutriscore_grade: "d", nova_group: 4, additives_tags: ["en:e250", "en:e300", "en:e301", "en:e326", "en:e450"], ingredients_text: "x" },
  "Nutella": { nutriscore_grade: "e", additives_tags: [], ingredients_text: "sugar, palm oil, ..." }, // no nova_group
  "Kinder Bueno": { nutriscore_grade: "e", nova_group: 4, additives_tags: ["en:e322", "en:e500", "en:e500ii", "en:e503", "en:e503ii"], ingredients_text: "x" },
  "Only a grade": { nutriscore_grade: "b" },
};

// Hand-worked expectations (see examples/README.md for the arithmetic).
const expected = { "Coca-Cola": 27, "Ham (E250)": 29, "Nutella": 44, "Kinder Bueno": 13, "Only a grade": null };

let failed = 0;
for (const [name, p] of Object.entries(products)) {
  const r = mannaScore(p);
  const ok = r.score === expected[name];
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name.padEnd(13)} parts=${JSON.stringify(r.parts).padEnd(50)} chem=${r.chem.padEnd(8)} ` +
    (r.score === null ? `-> ${r.reason}` : `-> ${r.raw.toFixed(3)} / weight ${r.weightUsed.toFixed(1)} -> ${r.score}`));
}
if (failed) process.exit(1);
console.log(`ok - ${Object.keys(products).length} products match the hand calculation`);
