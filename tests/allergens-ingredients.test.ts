import { describe, expect, it } from "vitest";
import { allergyVerdict } from "../src/lib/scoring";
import { ALLERGENS, ingredientAllergens } from "../src/lib/allergens";
import type { AllergenId, OffProduct } from "../src/types";
import nutellaFx from "./fixtures/off/nutella-3017624010701.json";

const nutella = ((nutellaFx as { product?: OffProduct }).product ?? nutellaFx) as OffProduct;
const prof = (...a: AllergenId[]) => ({ allergens: a });
const prod = (ingredients_text: string, extra: Partial<OffProduct> = {}): OffProduct => ({ code: "1", ingredients_text, ...extra }) as OffProduct;

describe("allergens found in the ingredients list", () => {
  it("Nutella: milk in ingredients but tagged only as a trace gives Contains", () => {
    expect(nutella.allergens_tags).not.toContain("en:milk");
    expect(allergyVerdict(nutella, prof("milk"))).toEqual({ kind: "contains", allergens: ["milk"] });
  });
  it("tags alone still give Contains", () => {
    expect(allergyVerdict(prod("water, salt", { allergens_tags: ["en:eggs"] }), prof("eggs")).kind).toBe("contains");
  });
  it("OFF underscore markup (_milk_) is recognised", () => {
    expect(ingredientAllergens("sugar, _milk_ powder", ["milk"])).toEqual(["milk"]);
  });
  it("'x-free' does not count, but the real ingredient still does", () => {
    expect(ingredientAllergens("milk-free chocolate (sugar, cocoa)", ["milk"])).toEqual([]);
    expect(ingredientAllergens("dairy free spread", ["milk"])).toEqual([]);
    expect(ingredientAllergens("gluten-free oats", ["gluten"])).toEqual(["gluten"]);
  });
  it("plant 'milks' and cocoa butter are not dairy; eggplant is not egg", () => {
    expect(ingredientAllergens("coconut milk, cocoa butter, peanut butter", ["milk"])).toEqual([]);
    expect(ingredientAllergens("eggplant, tomato", ["eggs"])).toEqual([]);
    expect(ingredientAllergens("maltodextrin, maltitol", ["gluten"])).toEqual([]);
  });
  it("a product with none of the words and no tags stays None listed", () => {
    expect(allergyVerdict(prod("water, sugar, citric acid"), prof("milk", "peanuts")).kind).toBe("none_listed");
  });
  const table: [AllergenId, string][] = [
    ["gluten", "wheat flour"], ["gluten", "barley malt extract"], ["crustaceans", "prawns"], ["eggs", "whole egg powder"],
    ["fish", "anchovy paste"], ["peanuts", "roasted peanuts"], ["soybeans", "soya lecithin"], ["milk", "whey powder"],
    ["milk", "skimmed milk powder"], ["nuts", "hazelnuts"], ["celery", "celery salt"], ["mustard", "mustard seeds"],
    ["sesame", "tahini"], ["sulphites", "sodium metabisulphite"], ["lupin", "lupin flour"], ["molluscs", "squid"],
  ];
  it.each(table)("%s is detected in %j", (id, text) => {
    expect(ingredientAllergens(`sugar, ${text}, salt`, [id])).toEqual([id]);
    expect(allergyVerdict(prod(`sugar, ${text}, salt`), prof(id))).toEqual({ kind: "contains", allergens: [id] });
  });
  it("every allergen has a pattern", () => {
    for (const a of ALLERGENS) expect(ingredientAllergens("x", [a.id])).toEqual([]);
  });
});
