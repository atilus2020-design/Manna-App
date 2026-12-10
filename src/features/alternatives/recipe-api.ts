// Our own Netlify Function (not Open Food Facts). Any non-200 or network error → null (swap cards).
import { ALLERGEN_BY_ID } from "../../lib/allergens";
import type { AllergenId } from "../../types";
import swapData from "../../data/swap-cards.json";
import type { OffProduct } from "../../types";

export interface Recipe {
  title: string;
  servings: number;
  ingredients: { item: string; amount: string }[];
  steps: string[];
  swaps: { from: string; to: string; why: string }[];
  allergenNotes: string;
  disclaimer: string;
}
export type RecipeOutcome = { kind: "recipe"; recipe: Recipe } | { kind: "rate_limited" } | { kind: "failed" };

const str = (v: unknown) => (typeof v === "string" ? v : "");
const arr = <T,>(v: unknown, f: (x: any) => T): T[] => (Array.isArray(v) ? v.map(f) : []);

/** Defensive parse: everything becomes a plain string; the UI renders text only. */
export function parseRecipe(raw: any): Recipe | null {
  if (!raw || typeof raw !== "object") return null;
  const r: Recipe = {
    title: str(raw.title),
    servings: Number.isFinite(raw.servings) ? Number(raw.servings) : 0,
    ingredients: arr(raw.ingredients, (i) => ({ item: str(i?.item), amount: str(i?.amount) })),
    steps: arr(raw.steps, str),
    swaps: arr(raw.swaps, (s) => ({ from: str(s?.from), to: str(s?.to), why: str(s?.why) })),
    allergenNotes: str(raw.allergenNotes),
    disclaimer: str(raw.disclaimer),
  };
  return r.title && r.steps.length ? r : null;
}

/** POST /api/recipe { code, allergens } — the server fetches the product itself. */
export function knownAllergens(list: readonly unknown[]): AllergenId[] {
  return list.filter((a): a is AllergenId => typeof a === "string" && Object.prototype.hasOwnProperty.call(ALLERGEN_BY_ID, a));
}

export async function fetchRecipe(code: string, allergens: AllergenId[], signal?: AbortSignal): Promise<RecipeOutcome> {
  try {
    const res = await fetch("/api/recipe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, allergens: knownAllergens(allergens) }),
      signal,
    });
    if (res.status === 429) return { kind: "rate_limited" };
    if (res.status !== 200) return { kind: "failed" };
    const body = await res.json();
    const recipe = parseRecipe(body?.recipe);
    return recipe ? { kind: "recipe", recipe } : { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}

interface SwapCard { id: string; appliesTo: string[]; title: string; tip: string }

/** Offline fallback: cards matching the product's category tags or "high-<nutrient>" levels, then "any". */
export function matchingSwapCards(product: OffProduct, max = 4): SwapCard[] {
  const cards = (swapData as { cards: SwapCard[] }).cards;
  const cats = new Set(product.categories_tags ?? []);
  const flags = new Set(Object.entries(product.nutrient_levels ?? {}).filter(([, v]) => v === "high").map(([k]) => `high-${k}`));
  const specific = cards.filter((c) => c.appliesTo.some((a) => cats.has(a) || flags.has(a)));
  const generic = cards.filter((c) => c.appliesTo.includes("any") && !specific.includes(c));
  return [...specific, ...generic].slice(0, max);
}
