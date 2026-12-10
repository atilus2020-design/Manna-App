import { describe, it, expect } from "vitest";
import type { AllergenId, AllergyVerdict, ChemicalRiskTable, OffProduct, RiskLevel, UserProfile } from "../src/types";
import riskTableJson from "../src/data/chemical-risk.json";
import { ALLERGENS, US_BIG_9 } from "../src/lib/allergens";
import {
  allergyVerdict, additiveFindings, maxRisk, mannaScore, nutrientRows, nutritionBasis, pickBestCategory,
  rankAlternatives, riskLabel, verdictText, riskCounts, SCORE_WEIGHTS, SCORE_POINTS,
} from "../src/lib/scoring";
import ham from "./fixtures/off/ham-e250-3095758914010.json";
import nutella from "./fixtures/off/nutella-3017624010701.json";
import coke from "./fixtures/off/coca-cola-5449000000996.json";
import monster from "./fixtures/off/monster-energy-5060337500401.json";
import kinder from "./fixtures/off/kinder-bueno-8000500037560.json";
import spreads from "./fixtures/off/search-hazelnut-spreads-ab.json";

const realTable = riskTableJson as unknown as ChemicalRiskTable;
const fx = (j: unknown) => (j as { product: OffProduct }).product;
const p = (o: Partial<OffProduct>): OffProduct => ({ code: "1", ...o });
const prof = (...allergens: AllergenId[]): UserProfile => ({ allergens });

const entry = (tag: string, level: RiskLevel) => ({ tag, name: tag.toUpperCase(), level, reason: "r" });
const table: ChemicalRiskTable = {
  generatedAt: "2026-01-01T00:00:00Z", source: "test",
  entries: {
    "en:e100": entry("en:e100", "low"),
    "en:e200": entry("en:e200", "moderate"),
    "en:e250": entry("en:e250", "high"),
    "en:e171": entry("en:e171", "extreme"),
    "en:e330": entry("en:e330", "unknown"),
    "en:e322": entry("en:e322", "low"),
  },
};

// ---------------------------------------------------------------------------
describe("ALLERGENS", () => {
  it("covers the EU 14 with the OFF tags from docs/02", () => {
    expect(ALLERGENS).toHaveLength(14);
    const tags = ALLERGENS.flatMap((a) => a.offTags).sort();
    expect(tags).toEqual([
      "en:celery", "en:crustaceans", "en:eggs", "en:fish", "en:gluten", "en:lupin", "en:milk", "en:molluscs",
      "en:mustard", "en:nuts", "en:peanuts", "en:sesame-seeds", "en:soybeans", "en:sulphur-dioxide-and-sulphites",
    ]);
  });
  it("covers the US Big 9 (incl. sesame)", () => {
    const ids = new Set(ALLERGENS.map((a) => a.id));
    expect(US_BIG_9).toHaveLength(9);
    for (const id of US_BIG_9) expect(ids.has(id)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe("allergyVerdict (docs/02 §2)", () => {
  it("empty profile → no_profile", () => {
    expect(allergyVerdict(p({ allergens_tags: ["en:milk"] }), prof()).kind).toBe("no_profile");
  });
  it("allergen in allergens_tags → contains", () => {
    expect(allergyVerdict(p({ allergens_tags: ["en:milk", "en:eggs"], ingredients_text: "x" }), prof("milk", "peanuts")))
      .toEqual({ kind: "contains", allergens: ["milk"] });
  });
  it("contains wins over may_contain", () => {
    const v = allergyVerdict(p({ allergens_tags: ["en:milk"], traces_tags: ["en:peanuts"] }), prof("milk", "peanuts"));
    expect(v).toEqual({ kind: "contains", allergens: ["milk"] });
  });
  it("allergen only in traces_tags → may_contain (must-pass #3)", () => {
    expect(allergyVerdict(p({ traces_tags: ["en:peanuts"], ingredients_text: "sugar" }), prof("peanuts")))
      .toEqual({ kind: "may_contain", allergens: ["peanuts"] });
  });
  it("traces → may_contain even when there is no ingredients text", () => {
    expect(allergyVerdict(p({ traces_tags: ["en:sesame-seeds"] }), prof("sesame")).kind).toBe("may_contain");
  });
  it("no allergens AND no ingredients → unknown, never none_listed (must-pass #2)", () => {
    expect(allergyVerdict(p({}), prof("milk")).kind).toBe("unknown");
    expect(allergyVerdict(p({ allergens_tags: [], ingredients_text: "   " }), prof("milk")).kind).toBe("unknown");
  });
  it("allergens listed (not the user's) without ingredients text → none_listed", () => {
    expect(allergyVerdict(p({ allergens_tags: ["en:gluten"] }), prof("milk")).kind).toBe("none_listed");
  });
  it("ingredients present, nothing matching → none_listed", () => {
    expect(allergyVerdict(p({ ingredients_text: "water, sugar" }), prof("milk")).kind).toBe("none_listed");
  });
  it("recorded fixtures: Nutella (nuts contains; milk contains via ingredients), Kinder Bueno", () => {
    expect(allergyVerdict(fx(nutella), prof("nuts"))).toEqual({ kind: "contains", allergens: ["nuts"] });
    // OFF tags milk only as a trace, but the ingredients list says "skimmed milk powder".
    expect(allergyVerdict(fx(nutella), prof("milk"))).toEqual({ kind: "contains", allergens: ["milk"] });
    expect(allergyVerdict(fx(kinder), prof("soybeans", "gluten")).kind).toBe("contains");
    expect(allergyVerdict(fx(coke), prof("peanuts")).kind).toBe("none_listed");
  });
});

// ---------------------------------------------------------------------------
describe("additiveFindings / maxRisk", () => {
  it("unknown tags become an 'unknown' finding; sorted most severe first", () => {
    const f = additiveFindings(p({ additives_tags: ["en:e100", "en:e9999", "en:e250", "en:e200", "en:e250"] }), table);
    expect(f.map((x) => x.tag)).toEqual(["en:e250", "en:e200", "en:e9999", "en:e100"]);
    expect(f[2].entry).toMatchObject({ level: "unknown", name: "E9999" });
  });
  it("OFF sub-tags fall back to the parent additive (en:e322i → en:e322)", () => {
    const f = additiveFindings(p({ additives_tags: ["en:e322i"] }), table);
    expect(f[0]).toMatchObject({ tag: "en:e322i", entry: { level: "low" } });
    expect(additiveFindings(p({ additives_tags: ["en:e250ii"] }), table)[0].entry.level).toBe("high");
  });
  it("maxRisk picks the most severe level", () => {
    expect(maxRisk(additiveFindings(p({ additives_tags: ["en:e100", "en:e171", "en:e250"] }), table))).toBe("extreme");
    expect(maxRisk(additiveFindings(p({ additives_tags: ["en:e100", "en:e200"] }), table))).toBe("moderate");
  });
  it("an unassessed additive outranks low (never shows as low/✅)", () => {
    expect(maxRisk(additiveFindings(p({ additives_tags: ["en:e100", "en:e330"] }), table))).toBe("unknown");
    expect(maxRisk(additiveFindings(p({ additives_tags: ["en:e100"] }), table))).toBe("low");
  });
  it("no additives: low only with an ingredients list, else unknown", () => {
    expect(maxRisk([], p({ ingredients_text: "hazelnuts" }))).toBe("low");
    expect(maxRisk([], p({}))).toBe("unknown");
    expect(maxRisk([])).toBe("unknown");
  });
  it("riskCounts counts per level", () => {
    const c = riskCounts(additiveFindings(p({ additives_tags: ["en:e100", "en:e322", "en:e250"] }), table));
    expect(c).toEqual({ extreme: 0, high: 1, moderate: 0, low: 2, unknown: 0 });
  });
  it("real snapshot: E250 ham is High with a source link; E951 Low with IARC context (must-pass #4)", () => {
    const f = additiveFindings(fx(ham), realTable);
    expect(f[0].tag).toBe("en:e250");
    expect(f[0].entry.level).toBe("high");
    expect(f[0].entry.sourceUrl).toBeTruthy();
    expect(maxRisk(f, fx(ham))).toBe("high");
    const a = additiveFindings(p({ additives_tags: ["en:e951"] }), realTable)[0];
    expect(a.entry.level).toBe("low");
    expect(a.entry.context).toMatch(/IARC/);
  });
});

// ---------------------------------------------------------------------------
describe("mannaScore (docs/02 §5)", () => {
  it("weights are the documented product defaults and sum to 1", () => {
    expect(SCORE_WEIGHTS).toEqual({ nutrition: 0.5, processing: 0.2, chemicals: 0.3 });
    expect(SCORE_WEIGHTS.nutrition + SCORE_WEIGHTS.processing + SCORE_WEIGHTS.chemicals).toBeCloseTo(1);
  });
  it("all three parts known", () => {
    // b=80, nova 4=20, high=25 → 0.5*80 + 0.2*20 + 0.3*25 = 51.5 → 52
    const s = mannaScore(p({ nutriscore_grade: "b", nova_group: 4, additives_tags: ["en:e250"] }), table);
    expect(s).toEqual({ score: 52, parts: { nutrition: 80, processing: 20, chemicals: 25 }, maxRisk: "high" });
  });
  it("no additives + ingredients text counts as chemicals 100", () => {
    const s = mannaScore(p({ nutriscore_grade: "a", nova_group: 1, ingredients_text: "oats" }), table);
    expect(s.score).toBe(100);
    expect(s.parts.chemicals).toBe(100);
  });
  it("extreme maps to 0", () => {
    expect(mannaScore(p({ nutriscore_grade: "a", nova_group: 1, additives_tags: ["en:e171"] }), table).parts.chemicals).toBe(0);
  });
  it("missing parts drop their weight and re-normalise", () => {
    // nutrition c=60 (0.5) + chemicals moderate=60 (0.3), no NOVA → 60
    const s1 = mannaScore(p({ nutriscore_grade: "c", additives_tags: ["en:e200"] }), table);
    expect(s1.score).toBe(60);
    expect(s1.parts.processing).toBeUndefined();
    // nutrition e=10 (0.5) + processing 1=100 (0.2), chemicals unknown → (5 + 20) / 0.7 = 35.7 → 36
    const s2 = mannaScore(p({ nutriscore_grade: "e", nova_group: 1, additives_tags: ["en:e330"] }), table);
    expect(s2.score).toBe(36);
    expect(s2.maxRisk).toBe("unknown");
    expect(s2.parts.chemicals).toBeUndefined();
  });
  it("fewer than 2 known parts → not_enough_data", () => {
    expect(mannaScore(p({ nutriscore_grade: "a" }), table)).toMatchObject({ score: null, reason: "not_enough_data" });
    expect(mannaScore(p({ nutriscore_grade: "unknown", nova_group: 3 }), table)).toMatchObject({ score: null, reason: "not_enough_data" });
    expect(mannaScore(p({ nutriscore_grade: "not-applicable", ingredients_text: "water" }), table).reason).toBe("not_enough_data");
    expect(SCORE_POINTS.minParts).toBe(2);
  });
  it("accepts upper-case grades and string NOVA groups", () => {
    const s = mannaScore(p({ nutriscore_grade: "A", nova_group: "2" as unknown as number }), table);
    expect(s.parts).toMatchObject({ nutrition: 100, processing: 80 });
  });
});

// ---------------------------------------------------------------------------
describe("nutrientRows / nutritionBasis (docs/02 §3)", () => {
  const a = p({ code: "a", nutriments: { "energy-kcal_100g": 500, fat_100g: 30, "saturated-fat_100g": 10, sugars_100g: 50, salt_100g: 0.1, fiber_100g: 3, proteins_100g: 6 } });
  const b = p({ code: "b", nutriments: { "energy-kcal_100g": 400, fat_100g: "20", "saturated-fat_100g": 10, sugars_100g: 30, salt_100g: 0.5, fiber_100g: 8, proteins_100g: 6 } });
  const c = p({ code: "c", nutriments: { "energy-kj_100g": 1046, sugars_100g: 30 } });
  const rows = nutrientRows([a, b, c]);
  const row = (k: string) => rows.find((r) => r.key === k)!;

  it("returns the seven rows in order", () => {
    expect(rows.map((r) => r.key)).toEqual(["energy-kcal", "fat", "saturated-fat", "sugars", "salt", "fiber", "proteins"]);
  });
  it("lower is better for energy, fat, sugars, salt", () => {
    expect(row("fat").values).toEqual([30, 20, null]);
    expect(row("fat").better).toEqual([1]);
    expect(row("salt").better).toEqual([0]);
    expect(row("sugars").better).toEqual([1, 2]); // ties are all marked
  });
  it("higher is better for fibre and protein; all-equal rows mark nothing", () => {
    expect(row("fiber").better).toEqual([1]);
    expect(row("fiber").lowerIsBetter).toBe(false);
    expect(row("proteins").better).toEqual([]);
    expect(row("saturated-fat").better).toEqual([]);
  });
  it("falls back to kJ / 4.184 for energy", () => {
    expect(row("energy-kcal").values).toEqual([500, 400, 250]);
    expect(row("energy-kcal").better).toEqual([2]);
  });
  it("fewer than two values → no 'better' mark", () => {
    expect(nutrientRows([a]).every((r) => r.better.length === 0)).toBe(true);
  });
  it("basis: drinks are per 100 ml", () => {
    expect(nutritionBasis(fx(coke))).toBe("100ml");
    expect(nutritionBasis(fx(monster))).toBe("100ml");
    expect(nutritionBasis(fx(ham))).toBe("100g");
    expect(nutritionBasis(p({ categories_tags: ["en:beverages"] }))).toBe("100ml");
    expect(nutritionBasis({ ...p({}), nutrition_data_per: "100ml" } as OffProduct)).toBe("100ml");
  });
});

// ---------------------------------------------------------------------------
describe("pickBestCategory", () => {
  it("returns the last en: tag, skipping other languages and country tags", () => {
    expect(pickBestCategory(["en:spreads", "en:chocolate-spreads", "en:cocoa-and-hazelnuts-spreads", "de:Other"])).toBe("en:cocoa-and-hazelnuts-spreads");
    expect(pickBestCategory(["en:beverages", "en:france"])).toBe("en:beverages");
    expect(pickBestCategory(fx(coke).categories_tags)).toBe("en:caffeinated-colas");
    expect(pickBestCategory([])).toBeUndefined();
    expect(pickBestCategory(undefined)).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
describe("rankAlternatives (docs/02 §6)", () => {
  const current = p({ code: "cur", nutriscore_grade: "d", ingredients_text: "x" });
  const mk = (code: string, o: Partial<OffProduct>) => p({ code, ingredients_text: "x", ...o });

  it("drops the product itself, allergen hits, and not-better Nutri-Scores; ranks by score then scans", () => {
    const cands = [
      current,
      mk("milk", { nutriscore_grade: "a", nova_group: 1, allergens_tags: ["en:milk"] }),
      mk("traces", { nutriscore_grade: "a", nova_group: 1, traces_tags: ["en:milk"] }),
      mk("same", { nutriscore_grade: "d", nova_group: 1 }),
      mk("worse", { nutriscore_grade: "e", nova_group: 1 }),
      mk("nograde", { nova_group: 1 }),
      mk("b-popular", { nutriscore_grade: "b", nova_group: 4, unique_scans_n: 900 }),
      mk("b-quiet", { nutriscore_grade: "b", nova_group: 4, unique_scans_n: 5 }),
      mk("a-best", { nutriscore_grade: "a", nova_group: 1, unique_scans_n: 1 }),
      mk("a-best", { nutriscore_grade: "a", nova_group: 1 }), // duplicate code
    ];
    const r = rankAlternatives(current, cands, prof("milk"), table);
    expect(r.map((x) => x.product.code)).toEqual(["a-best", "b-popular", "b-quiet"]);
    expect(r[0].score.score).toBe(100);
  });
  it("with an allergen profile, drops products whose allergen data is unknown", () => {
    const r = rankAlternatives(current, [p({ code: "nodata", nutriscore_grade: "a" })], prof("milk"), table);
    expect(r).toEqual([]);
  });
  it("current grade unknown → any grade allowed", () => {
    const r = rankAlternatives(p({ code: "cur" }), [mk("x", { nova_group: 2 }), mk("y", { nutriscore_grade: "e", nova_group: 2 })], prof(), table);
    expect(r.map((x) => x.product.code).sort()).toEqual(["x", "y"]);
  });
  it("recorded search fixture: Nutella → A/B hazelnut spreads without the user's allergen", () => {
    const cands = (spreads as unknown as { products: OffProduct[] }).products;
    const r = rankAlternatives(fx(nutella), cands, prof("milk"), realTable);
    expect(r.length).toBeGreaterThan(0);
    for (const x of r) {
      expect(["a", "b"]).toContain(x.product.nutriscore_grade);
      expect(x.product.allergens_tags).not.toContain("en:milk");
    }
  });
});

// ---------------------------------------------------------------------------
describe("plain-language strings", () => {
  const verdicts: AllergyVerdict[] = [
    { kind: "contains", allergens: ["milk", "nuts"] }, { kind: "may_contain", allergens: ["sesame"] },
    { kind: "unknown" }, { kind: "none_listed" }, { kind: "no_profile" },
  ];
  it("never uses the word 'safe'", () => {
    for (const v of verdicts) expect(verdictText(v)).not.toMatch(/\bsafe\b/i);
    for (const l of ["extreme", "high", "moderate", "low", "unknown"] as RiskLevel[]) expect(riskLabel(l)).not.toMatch(/safe/i);
  });
  it("uses the documented wording", () => {
    expect(verdictText({ kind: "none_listed" })).toBe("None of your allergens are listed — always check the label.");
    expect(verdictText({ kind: "unknown" })).toBe("Not enough data. Read the label.");
    expect(verdictText(verdicts[0])).toBe("Contains your allergens: milk, tree nuts.");
    expect(verdictText(verdicts[1])).toMatch(/May contain your allergens: sesame/);
  });
  it("risk labels are words", () => {
    expect(["extreme", "high", "moderate", "low", "unknown"].map((l) => riskLabel(l as RiskLevel)))
      .toEqual(["Extremely high", "High", "Moderate", "Low", "Not assessed"]);
  });
});
