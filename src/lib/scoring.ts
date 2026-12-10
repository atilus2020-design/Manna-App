// Pure scoring rules for Manna (docs/02). No I/O, no DOM: easy to test and reuse.
// Owner: nutrition-data-scientist. Wording rule: never say "safe"; point people to the label.
import type {
  AdditiveFinding, AllergenId, AllergyVerdict, ChemicalRiskEntry, ChemicalRiskTable,
  MannaScore, OffProduct, RiskLevel, UserProfile,
} from "../types";
import { ALLERGENS, ALLERGEN_SHORT_NAMES, ingredientAllergens } from "./allergens";

// ---------------------------------------------------------------------------
// Config. These weights and points are PRODUCT CHOICES, not science (docs/02 §5).
// Keep them here so the team can tune them, and say so in "How is this calculated?".
// ---------------------------------------------------------------------------
export const SCORE_WEIGHTS = { nutrition: 0.5, processing: 0.2, chemicals: 0.3 } as const;

export const SCORE_POINTS = {
  nutrition: { a: 100, b: 80, c: 60, d: 35, e: 10 } as Record<string, number>,
  processing: { 1: 100, 2: 80, 3: 55, 4: 20 } as Record<number, number>,
  /** "unknown" has no points: the chemicals part is then dropped and the rest re-normalised. */
  chemicals: { low: 100, moderate: 60, high: 25, extreme: 0 } as Partial<Record<RiskLevel, number>>,
  /** Fewer known parts than this → "Not enough data". */
  minParts: 2,
} as const;

/**
 * Severity order, most severe first. "unknown" sits above "low" on purpose: an additive that was
 * never assessed must not let a product look better than one whose additives were all assessed low.
 */
export const RISK_ORDER: RiskLevel[] = ["extreme", "high", "moderate", "unknown", "low"];
const severity = (l: RiskLevel) => RISK_ORDER.length - RISK_ORDER.indexOf(l);

const has = (s?: string) => typeof s === "string" && s.trim().length > 0;

// ---------------------------------------------------------------------------
// Allergy checker (docs/02 §2). First matching rule wins.
// ---------------------------------------------------------------------------
export function allergyVerdict(product: OffProduct, profile: UserProfile): AllergyVerdict {
  const wanted = ALLERGENS.filter((a) => profile.allergens.includes(a.id));
  if (wanted.length === 0) return { kind: "no_profile" };

  const allergenTags = new Set((product.allergens_tags ?? []).map((t) => t.toLowerCase()));
  const traceTags = new Set((product.traces_tags ?? []).map((t) => t.toLowerCase()));
  const hits = (tags: Set<string>): AllergenId[] =>
    wanted.filter((a) => a.offTags.some((t) => tags.has(t))).map((a) => a.id);

  // Tags OR the ingredients list: crowd-sourced tags can miss an allergen that is plainly listed.
  const fromText = ingredientAllergens(product.ingredients_text, wanted.map((a) => a.id));
  const contains = wanted.map((a) => a.id).filter((id) => hits(allergenTags).includes(id) || fromText.includes(id));
  if (contains.length) return { kind: "contains", allergens: contains };
  const may = hits(traceTags);
  if (may.length) return { kind: "may_contain", allergens: may };
  if (allergenTags.size === 0 && !has(product.ingredients_text)) return { kind: "unknown" };
  return { kind: "none_listed" };
}

// ---------------------------------------------------------------------------
// Chemical-risk checker (docs/02 §4).
// ---------------------------------------------------------------------------
const UNKNOWN_REASON = "Not assessed in our data source. This does not mean it is risk-free or harmful.";

function unknownEntry(tag: string): ChemicalRiskEntry {
  const code = tag.replace(/^[a-z]{2}:/, "");
  return { tag, name: /^e\d/.test(code) ? code.toUpperCase() : code.replace(/-/g, " "), level: "unknown", reason: UNKNOWN_REASON };
}

/** Table lookup; OFF sub-tags such as en:e322i / en:e500ii fall back to their parent (en:e322). */
function lookup(tag: string, table: ChemicalRiskTable): ChemicalRiskEntry | undefined {
  const direct = table.entries[tag];
  if (direct) return direct;
  let t = tag;
  while (/^en:e\d+[a-z]+$/.test(t)) {
    t = t.slice(0, -1);
    if (table.entries[t]) return table.entries[t];
  }
  return undefined;
}

/** One finding per distinct additive tag, most severe first (see RISK_ORDER), then by tag. */
export function additiveFindings(product: OffProduct, table: ChemicalRiskTable): AdditiveFinding[] {
  const tags = [...new Set((product.additives_tags ?? []).map((t) => t.toLowerCase()))];
  return tags
    .map((tag) => ({ tag, entry: lookup(tag, table) ?? unknownEntry(tag) }))
    .sort((a, b) => severity(b.entry.level) - severity(a.entry.level) || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));
}

/**
 * Product-level chemical risk = the most severe finding (RISK_ORDER).
 * No additives listed: "low" only when the product has an ingredients list (so "no additives" is
 * an observation), otherwise "unknown" (we simply do not know). Without `product`, empty → "unknown".
 */
export function maxRisk(findings: AdditiveFinding[], product?: OffProduct): RiskLevel {
  if (findings.length === 0) return product && has(product.ingredients_text) ? "low" : "unknown";
  return findings.reduce<RiskLevel>(
    (worst, f) => (severity(f.entry.level) > severity(worst) ? f.entry.level : worst),
    "low",
  );
}

/** Count of findings per level, for the "2 high, 1 moderate" summary line. */
export function riskCounts(findings: AdditiveFinding[]): Record<RiskLevel, number> {
  const c: Record<RiskLevel, number> = { extreme: 0, high: 0, moderate: 0, low: 0, unknown: 0 };
  for (const f of findings) c[f.entry.level]++;
  return c;
}

// ---------------------------------------------------------------------------
// Manna score (docs/02 §5).
// ---------------------------------------------------------------------------
export function mannaScore(product: OffProduct, table: ChemicalRiskTable): MannaScore {
  const risk = maxRisk(additiveFindings(product, table), product);
  const parts: MannaScore["parts"] = {};

  const grade = (product.nutriscore_grade ?? "").toLowerCase();
  if (grade in SCORE_POINTS.nutrition) parts.nutrition = SCORE_POINTS.nutrition[grade];
  const nova = Number(product.nova_group);
  if (nova in SCORE_POINTS.processing) parts.processing = SCORE_POINTS.processing[nova];
  const chem = SCORE_POINTS.chemicals[risk];
  if (chem !== undefined) parts.chemicals = chem;

  const known = (Object.keys(parts) as (keyof typeof SCORE_WEIGHTS)[]).filter((k) => parts[k] !== undefined);
  if (known.length < SCORE_POINTS.minParts) return { score: null, parts, maxRisk: risk, reason: "not_enough_data" };

  const totalWeight = known.reduce((s, k) => s + SCORE_WEIGHTS[k], 0);
  const score = known.reduce((s, k) => s + (parts[k] as number) * SCORE_WEIGHTS[k], 0) / totalWeight;
  return { score: Math.round(score), parts, maxRisk: risk };
}

// ---------------------------------------------------------------------------
// Compare table (docs/02 §3).
// ---------------------------------------------------------------------------
export type CompareNutrient = "energy-kcal" | "fat" | "saturated-fat" | "sugars" | "salt" | "fiber" | "proteins";

export interface NutrientRow {
  key: CompareNutrient;
  label: string;
  unit: "kcal" | "g";
  /** One value per product (same order as input), per 100 g or 100 ml; null when missing. */
  values: (number | null)[];
  /** Indexes of the better value(s). Empty when fewer than 2 values are known or all are equal. */
  better: number[];
  lowerIsBetter: boolean;
}

export const COMPARE_NUTRIENTS: { key: CompareNutrient; label: string; unit: "kcal" | "g"; lowerIsBetter: boolean }[] = [
  { key: "energy-kcal", label: "Energy", unit: "kcal", lowerIsBetter: true },
  { key: "fat", label: "Fat", unit: "g", lowerIsBetter: true },
  { key: "saturated-fat", label: "Saturated fat", unit: "g", lowerIsBetter: true },
  { key: "sugars", label: "Sugars", unit: "g", lowerIsBetter: true },
  { key: "salt", label: "Salt", unit: "g", lowerIsBetter: true },
  { key: "fiber", label: "Fibre", unit: "g", lowerIsBetter: false },
  { key: "proteins", label: "Protein", unit: "g", lowerIsBetter: false },
];

const DRINK_CATEGORIES = new Set(["en:beverages", "en:drinks", "en:waters", "en:plant-based-beverages", "en:dairy-drinks"]);

/**
 * "100ml" for drinks, else "100g". OFF stores drink values in the *_100g fields but they are per
 * 100 ml. Uses `nutrition_data_per` when present (not yet in OffProduct, see report), then the
 * categories, then a liquid quantity ("330 ml", "1.5 L").
 */
export function nutritionBasis(product: OffProduct): "100g" | "100ml" {
  const per = product.nutrition_data_per;
  if (per === "100ml") return "100ml";
  if ((product.categories_tags ?? []).some((t) => DRINK_CATEGORIES.has(t))) return "100ml";
  if (/\d\s*(ml|cl|dl|l)\b/i.test(product.quantity ?? "") && !/\d\s*(g|kg)\b/i.test(product.quantity ?? "")) return "100ml";
  return "100g";
}

function num(v: unknown): number | null {
  if (v === undefined || v === null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function nutrientValue(p: OffProduct, key: CompareNutrient): number | null {
  const n = p.nutriments ?? {};
  const v = num(n[`${key}_100g`]);
  if (v !== null || key !== "energy-kcal") return v;
  const kj = num(n["energy-kj_100g"]) ?? num(n["energy_100g"]); // energy_100g is kJ in OFF
  return kj === null ? null : Math.round(kj / 4.184);
}

export function nutrientRows(products: OffProduct[]): NutrientRow[] {
  return COMPARE_NUTRIENTS.map(({ key, label, unit, lowerIsBetter }) => {
    const values = products.map((p) => nutrientValue(p, key));
    const known = values.filter((v): v is number => v !== null);
    let better: number[] = [];
    if (known.length >= 2 && Math.min(...known) !== Math.max(...known)) {
      const best = lowerIsBetter ? Math.min(...known) : Math.max(...known);
      better = values.flatMap((v, i) => (v === best ? [i] : []));
    }
    return { key, label, unit, values, better, lowerIsBetter };
  });
}

// ---------------------------------------------------------------------------
// Alternatives (docs/02 §6).
// ---------------------------------------------------------------------------
const COUNTRY_SLUGS = new Set([
  "world", "france", "united-states", "united-kingdom", "germany", "spain", "italy", "belgium",
  "switzerland", "canada", "netherlands", "portugal", "austria", "ireland", "australia", "mexico",
]);

/** Most specific category: the last `en:` tag that is not a country tag. */
export function pickBestCategory(categories_tags?: string[]): string | undefined {
  const tags = (categories_tags ?? []).filter((t) => t.startsWith("en:") && !COUNTRY_SLUGS.has(t.slice(3)));
  return tags[tags.length - 1];
}

const GRADES = ["a", "b", "c", "d", "e"];
const gradeRank = (g?: string) => GRADES.indexOf((g ?? "").toLowerCase()); // -1 when unknown

export interface RankedAlternative { product: OffProduct; score: MannaScore }

/**
 * Filter and rank alternative products.
 * - drops the current product (same code);
 * - with an allergen profile, keeps only products whose verdict is "none_listed" (drops contains,
 *   may contain AND unknown: we never suggest a product we cannot check for the user's allergens);
 * - when the current Nutri-Score is known, requires a known and strictly better grade;
 * - ranks by Manna score (higher first, "not enough data" last), then by `unique_scans_n`.
 */
export function rankAlternatives(
  current: OffProduct, candidates: OffProduct[], profile: UserProfile, table: ChemicalRiskTable,
): RankedAlternative[] {
  const currentGrade = gradeRank(current.nutriscore_grade);
  const seen = new Set<string>([current.code]);
  const out: RankedAlternative[] = [];
  for (const c of candidates) {
    if (!c || seen.has(c.code)) continue;
    seen.add(c.code);
    const v = allergyVerdict(c, profile);
    if (v.kind !== "none_listed" && v.kind !== "no_profile") continue;
    if (currentGrade >= 0) {
      const g = gradeRank(c.nutriscore_grade);
      if (g < 0 || g >= currentGrade) continue;
    }
    out.push({ product: c, score: mannaScore(c, table) });
  }
  return out.sort((a, b) =>
    (b.score.score ?? -1) - (a.score.score ?? -1) || (b.product.unique_scans_n ?? 0) - (a.product.unique_scans_n ?? 0));
}

// ---------------------------------------------------------------------------
// Plain-language strings. Never "safe"; always point to the label.
// ---------------------------------------------------------------------------
export function riskLabel(level: RiskLevel): string {
  switch (level) {
    case "extreme": return "Extremely high";
    case "high": return "High";
    case "moderate": return "Moderate";
    case "low": return "Low";
    default: return "Not assessed";
  }
}

const list = (ids: AllergenId[]) => ids.map((id) => ALLERGEN_SHORT_NAMES[id]).join(", ");

export function verdictText(verdict: AllergyVerdict): string {
  switch (verdict.kind) {
    case "contains": return `Contains your allergens: ${list(verdict.allergens)}.`;
    case "may_contain": return `May contain your allergens: ${list(verdict.allergens)} (traces warning). Check the label.`;
    case "unknown": return "Not enough data. Read the label.";
    case "none_listed": return "None of your allergens are listed — always check the label.";
    case "no_profile": return "Choose your allergens to check this product. Always check the label.";
  }
}
