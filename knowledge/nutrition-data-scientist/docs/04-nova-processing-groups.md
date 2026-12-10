# NOVA food-processing groups, as computed by Open Food Facts
Source: https://world.openfoodfacts.org/nova
Retrieved: 2026-12-10

(Read through the FireCrawl scraper. The underlying papers it cites - Monteiro et al., "The UN Decade of Nutrition, the NOVA food classification and the trouble with ultra-processing", Public Health Nutrition 2018, and "NOVA. The star shines bright", World Nutrition 7(1-3), 2016 - were not re-read here.)

## Groups
| `nova_group` | Name | OFF's definition (abridged) |
|---|---|---|
| 1 | Unprocessed or minimally processed foods | Edible parts of plants/animals, fungi, algae, water; minimally altered by drying, grinding, pasteurisation, freezing, non-alcoholic fermentation, etc. |
| 2 | Processed culinary ingredients | Oils, butter, sugar, salt; derived from group 1 by pressing, refining, milling; not meant to be eaten alone |
| 3 | Processed foods | Group 1 foods with group 2 substances added (canned fish, cheeses, fresh bread); usually 2-3 ingredients |
| 4 | Ultra-processed food and drink products | Formulations mostly from food-derived substances and additives, little intact group 1 food (soft drinks, packaged snacks, reconstituted meats, ready meals) |

## How OFF assigns the group (its published heuristic)
1. Start at group 1.
2. Group 2 if the category is a culinary ingredient (fats, salts, vinegars, sugars, honeys, maple syrups).
3. Group 3 markers (not applied to group 2 foods): ingredients preservative, salt, sugar, vegetable oil, butter, honey, maple syrup.
4. Group 4 markers (ingredients or categories "only found in group 4"):
   - additive classes: colour, colour stabiliser, flavour enhancer, sweetener, carbonating/firming/bulking/anti-bulking/de-foaming/anti-caking/glazing agent, emulsifier, sequestrant, humectant;
   - ingredients: flavour, casein, lactose, whey, hydrogenated oil, hydrolysed proteins, maltodextrin, invert sugar, high-fructose corn syrup;
   - categories: sodas, ice creams, chocolates, candies, meals, sugary snacks, salty snacks, baby milks, sausages.

OFF says this is "still experimental work as multilingual taxonomisation of ingredients is still an ongoing work". It needs **ingredients** (and categories) to compute NOVA.

## Gotchas for Manna
- `nova_group` is often **absent** (Manna's Nutella fixture has none). Absent = unknown, never group 1.
- NOVA is about **processing**, not nutrient content or additive safety. Keep "ultra-processed" as context, separate from the chemical-risk level (docs/02 §4).
- Group 4 can be triggered by a single marker (e.g. an emulsifier), so it is a blunt signal: say "contains markers of ultra-processing", not "dangerous".
- The page mentions a NutriNet-Santé cohort association between ultra-processed food and cancer risk (BMJ 2018). That is an observational association; do not turn it into a product-level health claim.
