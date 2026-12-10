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
