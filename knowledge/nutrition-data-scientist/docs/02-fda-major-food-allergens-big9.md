# US FDA: the 9 major food allergens (FALCPA 2004 + FASTER Act 2021)
Source: https://www.fda.gov/food/nutrition-food-labeling-and-critical-foods/food-allergies
Retrieved: 2026-12-10

(Read through the FireCrawl scraper.)

## The list
- **FALCPA (2004)** named eight major food allergens: milk, eggs, fish, Crustacean shellfish, tree nuts, peanuts, wheat, soybeans.
- **FASTER Act**, signed **April 23, 2021**, added **sesame** as the 9th. Effective **January 1, 2023**. Products already in interstate commerce before that date did not need relabelling, so some products "may not carry allergen labeling for sesame right away".
- At FALCPA's passage the eight accounted for "90 percent of food allergies and serious allergic reactions in the U.S."
- "More than 160 foods have been identified to cause food allergies."
- The FDA "has not established a threshold level for any allergens".

## Labelling rules (FALCPA as described by FDA)
- The food source of every major allergen must be declared at least once, either in parentheses after the ingredient ("lecithin (soy)", "flour (wheat)", "whey (milk)") or in a "Contains" statement next to the ingredients list ("Contains wheat, milk, and soy").
- The specific **tree nut** (almonds, pecans, walnuts), **fish species** (bass, flounder, cod) and **Crustacean shellfish** (crab, lobster, shrimp) must be named.
- **Advisory statements** ("may contain [allergen]", "produced in a facility that also uses [allergen]") "are not required by law"; they may address unavoidable cross-contact only where GMPs are followed, and "must be truthful and not misleading".

## Scope gaps (who FALCPA does NOT cover)
Meat, poultry and egg products (USDA), alcoholic beverages under TTB rules, raw agricultural commodities, **highly refined oils**, drugs, cosmetics, and most non-prepackaged retail/food-service foods. Manna must not imply US allergen labelling applies to, e.g., a USDA-regulated ham.

## Recent FDA documents named on the page
- Jan 6, 2025: Final Guidance "Questions and Answers Regarding Food Allergens ... (Edition 5)".
- Jan 6, 2025: Final Guidance on evaluating the public health importance of non-major allergens.
- Feb 18-20, 2026: virtual public meeting on food allergen thresholds.

## Mapping Big 9 to Manna / OFF tags
| US major allergen | EU Annex II item | OFF tag | Note |
|---|---|---|---|
| Milk | 7 Milk | `en:milk` | |
| Eggs | 3 Eggs | `en:eggs` | |
| Fish | 4 Fish | `en:fish` | |
| Crustacean shellfish | 2 Crustaceans | `en:crustaceans` | US does not list molluscs; EU does (#14) |
| Tree nuts | 8 Nuts | `en:nuts` | EU Annex II names exactly 8 nuts; the FDA page does not list which tree nuts count. The Jan 2025 Edition 5 guidance covers tree-nut labelling but was not read here: read it before claiming the two lists match |
| Peanuts | 5 Peanuts | `en:peanuts` | |
| Wheat | 1 Cereals containing gluten | `en:gluten` | Imperfect: EU/OFF `en:gluten` also covers rye, barley, oats; a wheat-allergic user is covered, a coeliac user is too |
| Soybeans | 6 Soybeans | `en:soybeans` | |
| Sesame | 11 Sesame seeds | `en:sesame-seeds` | |

EU-only items (no US major-allergen status): celery, mustard, sulphites (>10 mg/kg), lupin, molluscs.
