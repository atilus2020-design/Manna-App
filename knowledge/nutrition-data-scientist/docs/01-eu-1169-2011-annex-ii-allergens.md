# EU Regulation (EU) No 1169/2011 (FIC): Annex II allergens, Article 21, Article 36
Source: https://eur-lex.europa.eu/eli/reg/2011/1169/oj/eng
Retrieved: 2026-12-10

(Read through the FireCrawl scraper. This URL is the **original Official Journal text** (OJ L 304, 22.11.2011). Annex II can be amended by delegated acts (Art. 21(2)); later amendments were not read here. Before quoting the list in UI copy, check the consolidated version on EUR-Lex.)

## Annex II: "Substances or products causing allergies or intolerances" (14 items)
| # | Annex II wording (shortened) | Listed exceptions | OFF allergen tag (verified live, see api-integration-expert docs/04) |
|---|---|---|---|
| 1 | Cereals containing gluten: wheat, rye, barley, oats, spelt, kamut or their hybridised strains, and products thereof | wheat-based glucose syrups incl. dextrose; wheat-based maltodextrins; barley glucose syrups; cereals for alcoholic distillates | `en:gluten` |
| 2 | Crustaceans | - | `en:crustaceans` |
| 3 | Eggs | - | `en:eggs` |
| 4 | Fish | fish gelatine as vitamin/carotenoid carrier; fish gelatine or isinglass as fining agent in beer and wine | `en:fish` |
| 5 | Peanuts | - | `en:peanuts` |
| 6 | Soybeans | fully refined soybean oil and fat; natural mixed tocopherols (E306) and natural D-alpha tocopherol forms; soy phytosterols/esters; plant stanol ester from soy | `en:soybeans` |
| 7 | Milk and products thereof **(including lactose)** | whey for alcoholic distillates; lactitol | `en:milk` |
| 8 | Nuts: almonds, hazelnuts, walnuts, cashews, pecan nuts, Brazil nuts, pistachio nuts, macadamia/Queensland nuts | nuts for alcoholic distillates | `en:nuts` |
| 9 | Celery | - | `en:celery` |
| 10 | Mustard | - | `en:mustard` |
| 11 | Sesame seeds | - | `en:sesame-seeds` |
| 12 | Sulphur dioxide and sulphites **at more than 10 mg/kg or 10 mg/litre** as total SO2, for the product as ready for consumption or reconstituted | (threshold, not an exception) | `en:sulphur-dioxide-and-sulphites` |
| 13 | Lupin | - | `en:lupin` |
| 14 | Molluscs | - | `en:molluscs` |

Several exceptions carry a footnote: they apply "in so far as the process that they have undergone is not likely to increase the level of allergenicity assessed by the Authority".

Notes for Manna:
- "Nuts" in EU law means these 8 tree nuts; peanuts are separate (#5). Label the profile item "Tree nuts", not "Nuts".
- Sulphites are the only item with a concentration threshold. OFF tags do not carry the concentration, so a tag is "listed", not "above 10 mg/kg".
- Gluten covers oats and barley, which the US list does not (US lists wheat only; see doc 02).

## Article 21: how mandatory allergens appear on labels
- Listed in the ingredients list with a clear reference to the Annex II name, and **emphasised by typeset** (font, style or background colour).
- With no ingredients list: the word "contains" followed by the Annex II name.
- Not required where the name of the food clearly refers to the allergen.
- Art. 21(2): the Commission re-examines and updates Annex II by delegated acts.

Why it matters: OFF derives `allergens_tags` mostly from the (emphasised) ingredient list. When the ingredient text is missing or poorly parsed, `allergens_tags` can be empty or incomplete.

## Article 36(3)(a): "may contain" is voluntary
Information "on the possible and unintentional presence in food of substances or products causing allergies or intolerances" is **voluntary food information**. It must not mislead, be ambiguous or confusing, and should be based on relevant scientific data; the Commission is to adopt implementing acts on it. So: absence of a "may contain" statement does **not** mean absence of cross-contact. OFF maps such statements to `traces_tags`.

## Verdict wording consequences (opinion)
- "Contains" = allergen in `allergens_tags` (mandatory declaration).
- "May contain" = in `traces_tags` (voluntary statement).
- "None of your allergens are listed" - never "allergen-free" or "safe": precautionary statements are optional and OFF data can be incomplete.
