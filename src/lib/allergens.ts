// Allergen list for the profile picker and the allergy checker (docs/02 §2).
// Covers the EU 14 (Regulation (EU) No 1169/2011, Annex II) and the US "Big 9"
// (FALCPA + sesame under the FASTER Act 2021). US "wheat" is covered by Gluten (OFF tags
// wheat as en:gluten); US "crustacean shellfish" by Crustaceans; US "tree nuts" by Tree nuts.
// Owner: nutrition-data-scientist.
import type { AllergenDef, AllergenId } from "../types";

export const ALLERGENS: AllergenDef[] = [
  { id: "gluten", label: "Gluten (wheat, rye, barley, oats)", offTags: ["en:gluten"] },
  { id: "crustaceans", label: "Crustaceans (shrimp, crab, lobster)", offTags: ["en:crustaceans"] },
  { id: "eggs", label: "Eggs", offTags: ["en:eggs"] },
  { id: "fish", label: "Fish", offTags: ["en:fish"] },
  { id: "peanuts", label: "Peanuts", offTags: ["en:peanuts"] },
  { id: "soybeans", label: "Soy", offTags: ["en:soybeans"] },
  { id: "milk", label: "Milk", offTags: ["en:milk"] },
  { id: "nuts", label: "Tree nuts (almonds, hazelnuts, walnuts…)", offTags: ["en:nuts"] },
  { id: "celery", label: "Celery", offTags: ["en:celery"] },
  { id: "mustard", label: "Mustard", offTags: ["en:mustard"] },
  { id: "sesame", label: "Sesame", offTags: ["en:sesame-seeds"] },
  { id: "sulphites", label: "Sulphites", offTags: ["en:sulphur-dioxide-and-sulphites"] },
  { id: "lupin", label: "Lupin", offTags: ["en:lupin"] },
  { id: "molluscs", label: "Molluscs (mussels, squid, snails)", offTags: ["en:molluscs"] },
];

/** Short names for verdict sentences ("Contains: milk, peanuts"). */
export const ALLERGEN_SHORT_NAMES: Record<AllergenId, string> = {
  gluten: "gluten", crustaceans: "crustaceans", eggs: "eggs", fish: "fish", peanuts: "peanuts",
  soybeans: "soy", milk: "milk", nuts: "tree nuts", celery: "celery", mustard: "mustard",
  sesame: "sesame", sulphites: "sulphites", lupin: "lupin", molluscs: "molluscs",
};

/** The US Big 9 expressed as Manna allergen ids (wheat maps to gluten). */
export const US_BIG_9: AllergenId[] = ["milk", "eggs", "fish", "crustaceans", "nuts", "peanuts", "gluten", "soybeans", "sesame"];

export const ALLERGEN_BY_ID: Record<AllergenId, AllergenDef> = Object.fromEntries(
  ALLERGENS.map((a) => [a.id, a]),
) as Record<AllergenId, AllergenDef>;

/**
 * Ingredient-text patterns (English). OFF allergen tags are crowd-sourced and can miss an
 * allergen that is plainly in the ingredients list (e.g. "skimmed milk powder" tagged only as a
 * trace). If a selected allergen matches here, the verdict is "Contains" even without the tag.
 * Errs toward "Contains": a false alarm is safer than a missed allergen.
 */
export const INGREDIENT_PATTERNS: Record<AllergenId, RegExp> = {
  gluten: /\b(?:wheat|flour|bread|breadcrumbs?|panko|pasta|noodles?|couscous|bulgur|semolina|spelt|kamut|einkorn|emmer|durum|triticale|barley|rye|oats?|oatmeal|malt(?!o|i)\w*|seitan|farro|freekeh|bran)\b/i,
  crustaceans: /\b(?:shrimps?|prawns?|crabs?|lobsters?|crayfish|crawfish|scampi|langoustines?|krill|crustaceans?)\b/i,
  eggs: /\b(?:eggs?(?!plant)|egg (?:white|yolk|powder)|albumin|ovalbumin|lysozyme|mayonnaise|meringue|yolks?)\b/i,
  fish: /\b(?:fish|anchov(?:y|ies)|tuna|salmon|cod|sardines?|mackerel|trout|haddock|hake|pollock|halibut|herring|plaice|pilchards?|sprats?|swordfish|tilapia|worcestershire)\b/i,
  peanuts: /\b(?:peanuts?|groundnuts?|arachis|satay)\b/i,
  soybeans: /\b(?:soy|soya|soybeans?|tofu|edamame|miso|tempeh|natto|tamari|shoyu)\b/i,
  milk: /\b(?:(?<!coconut |almond |oat |soy |soya |rice |cashew )milk|(?<!cocoa |peanut |shea |nut |almond |cashew )butter|buttermilk|cream|cheese|whey|casein(?:ates?)?|caseinate|yog(?:h)?urt|ghee|lactose|mozzarella|parmesan|ricotta|paneer|kefir|custard|quark|mascarpone|feta|halloumi|curds?|dairy|cr[eè]me)\b/i,
  nuts: /\b(?:almonds?|hazelnuts?|walnuts?|cashews?|pecans?|pistachios?|macadamias?|brazil nuts?|tree nuts?|praline|marzipan|nougat|frangipane|gianduja)\b/i,
  celery: /\b(?:celery|celeriac)\b/i,
  mustard: /\bmustard\b/i,
  sesame: /\b(?:sesame|tahini|tahina|halva|halvah)\b/i,
  sulphites: /\b(?:sulph?ites?|sulfites?|sulph?ur dioxide|sulfur dioxide|metabisulph?ite|metabisulfite|e ?22[0-8])\b/i,
  lupin: /\b(?:lupins?|lupines?|lupini)\b/i,
  molluscs: /\b(?:mussels?|clams?|oysters?|squid|octopus|scallops?|snails?|calamari|cuttlefish|whelks?|abalone|cockles?|escargots?|molluscs?)\b/i,
};

/** Remove single-word "x-free" / "x free" (e.g. "gluten-free oats" keeps "oats"). Deliberately narrow:
 * broader negation handling could wrongly clear a real allergen. */
function stripNegations(text: string): string {
  return text.replace(/\b\w+[- ]free\b/gi, " ");
}

/** Selected allergens whose words appear in the ingredients text. */
export function ingredientAllergens(ingredientsText: string | undefined, wanted: AllergenId[]): AllergenId[] {
  if (!ingredientsText) return [];
  const text = stripNegations(ingredientsText.replace(/_/g, " "));
  return wanted.filter((id) => INGREDIENT_PATTERNS[id].test(text));
}
