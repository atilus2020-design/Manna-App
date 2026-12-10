// Shared contracts for every Manna workstream. Change only via the orchestrator.
// Owners: api-integration-expert (OFF*), nutrition-data-scientist (scoring types).

/** Subset of an Open Food Facts product that Manna requests via `fields=`. Every field is optional. */
export interface OffProduct {
  code: string;
  product_name?: string;
  brands?: string;
  quantity?: string;
  image_front_small_url?: string;
  ingredients_text?: string;
  ingredients_analysis_tags?: string[];
  allergens_tags?: string[];
  traces_tags?: string[];
  additives_tags?: string[];
  nova_group?: number;
  nutriscore_grade?: string; // "a".."e" | "unknown" | "not-applicable"
  nutrition_data_per?: string; // "100g" | "serving"; drinks may still be per 100 ml
  nutrient_levels?: Partial<Record<NutrientKey, "low" | "moderate" | "high">>;
  nutriments?: Record<string, number | string | undefined>;
  categories_tags?: string[];
  labels_tags?: string[];
  unique_scans_n?: number;
}

export type NutrientKey = "fat" | "saturated-fat" | "sugars" | "salt";

/** The `fields=` list for product lookups (keep in sync with OffProduct). */
export const OFF_PRODUCT_FIELDS = [
  "code", "product_name", "brands", "quantity", "image_front_small_url",
  "ingredients_text", "ingredients_analysis_tags", "allergens_tags", "traces_tags",
  "additives_tags", "nova_group", "nutriscore_grade", "nutrient_levels", "nutriments",
  "categories_tags", "labels_tags", "unique_scans_n", "nutrition_data_per",
] as const;

export type ProductResult =
  | { status: "found"; product: OffProduct; fetchedAt: number; fromCache: boolean }
  | { status: "not_found"; code: string; fetchedAt: number; fromCache: boolean }
  | { status: "error"; code: string; reason: "network" | "rate_limited" | "server" | "invalid_barcode"; message: string };

// ---- Allergies ----------------------------------------------------------
export type AllergenId =
  | "gluten" | "crustaceans" | "eggs" | "fish" | "peanuts" | "soybeans" | "milk"
  | "nuts" | "celery" | "mustard" | "sesame" | "sulphites" | "lupin" | "molluscs";

export interface AllergenDef { id: AllergenId; label: string; offTags: string[] }

export type AllergyVerdict =
  | { kind: "contains"; allergens: AllergenId[] }
  | { kind: "may_contain"; allergens: AllergenId[] }
  | { kind: "unknown" }
  | { kind: "none_listed" }
  | { kind: "no_profile" };

// ---- Chemical / additive risk ------------------------------------------
export type RiskLevel = "extreme" | "high" | "moderate" | "low" | "unknown";

export interface Citation { regulator: string; document: string; date: string; url: string }

/** One row of src/data/chemical-risk.json (generated) merged with overrides. */
export interface ChemicalRiskEntry {
  tag: string;            // "en:e250"
  name: string;           // "E250 - Sodium nitrite"
  level: RiskLevel;
  reason: string;         // plain-language, no medical claims
  classes?: string[];     // "en:preservative"
  sourceUrl?: string;     // EFSA evaluation URL
  citation?: Citation;    // required when level === "extreme"
  context?: string;       // e.g. IARC hazard note — shown as context, not risk
  contextUrl?: string;    // primary source for `context`
}

export interface ChemicalRiskTable { generatedAt: string; source: string; entries: Record<string, ChemicalRiskEntry> }

export interface AdditiveFinding { tag: string; entry: ChemicalRiskEntry }

// ---- Scores --------------------------------------------------------------
export interface MannaScore {
  score: number | null;     // 0..100, null when not enough data
  parts: { nutrition?: number; processing?: number; chemicals?: number };
  maxRisk: RiskLevel;
  reason?: "not_enough_data";
}

export interface UserProfile { allergens: AllergenId[]; vegan?: boolean; vegetarian?: boolean }
