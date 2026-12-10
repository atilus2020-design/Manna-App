# 02 — Use case and scoring model

> **A note on "beach day".** The brief asked how to score a "beach day" from the API fields. That phrase looks left over from a weather-app template: the Open Food Facts API has no weather, UV or tide fields, so it cannot be scored here. This document answers what was meant for Manna: **how to turn OFF fields into the scores the app shows** (allergen match, nutrition, chemical risk, and an overall "Manna score"), with sources. If a beach or weather feature really is wanted, it needs a weather API and its own research document.

## 1. Who it is for and what they do

| Persona | Job to be done | Feature |
|---|---|---|
| A parent of a child with a peanut allergy, in a shop aisle | "Is this safe for my kid? Answer in 2 seconds." | **Barcode scanner + Allergy checker** |
| A person improving their diet | "Which of these two cereals is better?" | **Nutrition compare** |
| An ingredient-conscious shopper | "What are these E-numbers, and should I worry?" | **Chemical-risk checker** |
| Anyone above | "What should I buy instead?" | **Alternatives**, or a **healthier homemade recipe** when no alternative exists |

Product rules:
- No sign-up, no account. Preferences (allergens, diet) stay in `localStorage`/IndexedDB on the device.
- Works one-handed and fast. Re-scans and saved products work offline.
- **Never claim certainty.** The data is crowd-sourced. Every verdict screen carries "Always check the package label" and an OFF attribution link.

## 2. Allergy checker

**Inputs.**
- `allergens_tags`: the product *contains* these, derived from the ingredients.
- `traces_tags`: "may contain" warnings.
- `ingredients_text`, and `ingredients_analysis_tags` for vegan and vegetarian.
- The user's profile, chosen from a list built from the **EU 14 allergens** (Regulation (EU) No 1169/2011, Annex II) and the **US "Big 9"** (FALCPA plus sesame under the FASTER Act 2021). Each entry maps to OFF tags (`en:gluten`, `en:milk`, `en:eggs`, `en:nuts`, `en:peanuts`, `en:sesame-seeds`, `en:soybeans`, `en:fish`, `en:crustaceans`, `en:molluscs`, `en:celery`, `en:mustard`, `en:sulphur-dioxide-and-sulphites`, `en:lupin`).

**Verdict (first rule that matches wins).**

| Verdict | Rule | UI |
|---|---|---|
| ⛔ **Contains** | Any user allergen in `allergens_tags` | Red, icon plus text, haptic buzz |
| ⚠️ **May contain** | Any user allergen in `traces_tags` | Amber |
| ❓ **Unknown** | `allergens_tags` empty **and** `ingredients_text` empty | Grey: "Not enough data. Read the label." |
| ✅ **No listed allergens** | Otherwise | Green, worded "none of *your* allergens are listed", never "safe" |

Colour is never the only signal; every verdict has text and an icon (see [06](06-testing-and-accessibility.md)).

## 3. Nutrition score and compare

Use OFF's computed values rather than inventing new ones:
- **`nutriscore_grade`** (a–e). This is the official Nutri-Score, computed by OFF from nutrients and category. Source: [Santé publique France, Nutri-Score](https://www.santepubliquefrance.fr/en/nutri-score).
- **`nova_group`** (1–4). This is the NOVA processing classification: 4 means ultra-processed. Source: Monteiro et al., "The UN Decade of Nutrition, the NOVA food classification and the trouble with ultra-processing", *Public Health Nutrition* 2018.
- **`nutrient_levels`** (`low`/`moderate`/`high` for fat, saturated fat, sugars and salt). OFF computes these per 100 g using the UK FSA front-of-pack thresholds. Source: UK Department of Health / FSA, *Guide to creating a front of pack nutrition label* (2016). These match the app's low/moderate/high vocabulary.
- Raw **`nutriments.*_100g`** values for the compare table.

**Compare view.** Up to 4 products in columns, one row per nutrient, all per 100 g (or per 100 ml for drinks). The better value in each row is marked with text ("lower") as well as colour. Fetch the products from cache, or batch them via `/api/v2/search?code=A,B,C`.

## 4. Chemical-risk checker (low → extremely high)

**Goal.** For each additive or chemical found in a product, show a risk level and a plain-language reason with a source link.

**Inputs.**
- `additives_tags` on the product (for example `en:e250`).
- A **bundled risk table** `src/data/chemical-risk.json`, generated at build time from the OFF additives taxonomy (`/api/v2/taxonomy?tagtype=additives`, or the full taxonomy download), plus a small, hand-curated override file with a citation for every entry.

**Levels and rules (the highest matching rule wins).**

| Level | Rule (source of truth) | Example |
|---|---|---|
| **Extremely high** | Banned or authorisation revoked as a food additive by the EU or US FDA (curated override list, one citation per entry) | E171 titanium dioxide: EFSA concluded in 2021 it "can no longer be considered safe"; withdrawn in the EU by Reg. (EU) 2022/63. Red No. 3 (erythrosine, E127): FDA revoked food authorisation in Jan 2025. |
| **High** | OFF taxonomy `efsa_evaluation_overexposure_risk = en:high` (EFSA found exposure above the ADI for some population groups) | E250 sodium nitrite: verified in the taxonomy as `en:high`; mean exposure above the ADI for children, toddlers and infants |
| **Moderate** | `efsa_evaluation_overexposure_risk = en:moderate`, **or** `anses_additives_of_interest = yes` (flagged by the French agency ANSES for further study) | — |
| **Low** | Has an EFSA evaluation and overexposure risk `en:no` | E951 aspartame: `en:no` in the taxonomy, ADI 40 mg/kg bw. *Show as context: IARC classed it Group 2B "possibly carcinogenic" in 2023, while JECFA kept the ADI.* |
| **Unknown** | No evaluation data | Shown as "not assessed", never as "safe" |

Product-level summary = the highest additive level, plus a count per level. Separately flag `nova_group = 4` as "ultra-processed" context; it is not a chemical-risk level.

**Safety and wording rules (required).**
- This is information, **not medical advice**. Each level links to its source (`efsa_evaluation_url` from the taxonomy, or the regulation or opinion URL in the override file).
- Every curated "Extremely high" entry must name its regulator, document and date in the JSON. A reviewer agent checks this in CI (see [06](06-testing-and-accessibility.md)).
- Re-generate the table on every build so it follows OFF taxonomy updates. Record `generatedAt` and show "data as of …".
- Regulatory facts quoted above (E171 EU ban, Red No. 3 FDA revocation, IARC 2023 aspartame) come from general knowledge and **must be re-verified against the primary documents** before they go into the override file.

## 5. Overall "Manna score" (0–100, optional headline)

A simple, explainable blend. Show its parts, never only the number:

```
nutrition  = {a:100, b:80, c:60, d:35, e:10}[nutriscore_grade]       (weight 0.5)
processing = {1:100, 2:80, 3:55, 4:20}[nova_group]                    (weight 0.2)
chemicals  = {none/low:100, moderate:60, high:25, extreme:0}[max]     (weight 0.3)
missing parts → drop that weight and re-normalise; if <2 parts known → show "Not enough data"
Allergen "Contains" for the active profile overrides the display: verdict first, score second.
```

The weights are a product decision, not science. Keep them in one config file so the team can tune them, and say so in the "How is this calculated?" sheet.

## 6. Alternatives, or a healthier homemade version

1. **Find alternatives.** Take the product's most specific `categories_tags` entry (the last one that is not a country tag). Search v2 for products in that category with `nutriscore_grade` a/b (fall back to "better than the current grade"). Then filter on the client:
   - drop anything that contains the user's allergens;
   - prefer a better NOVA group and a lower maximum chemical level;
   - rank by Manna score, then by popularity (`unique_scans_n`).
   Cache results per category in IndexedDB for 7 days; search is limited to 10/min.
2. **If no alternative qualifies**, show **"Make a healthier version at home"**.
   - The client calls `POST /api/recipe`, a Netlify Function that calls Claude (the key stays on the server). It sends the product name, category, ingredient list, nutrient levels and the user's allergens.
   - Claude returns structured JSON (`output_config.format` JSON schema): ingredients, steps, the swaps made and why (for example "nitrite-free: use fresh herbs + lemon"), and allergen notes.
   - Cache the recipe in **Netlify Blobs**, keyed by `category + allergen-profile hash`, so repeat requests cost nothing. Rate-limit the function per IP.
   - A fully offline fallback uses rule-based swap cards from a static JSON (sugar to fruit purée, refined flour to whole grain, cured meat to fresh roast, and so on).

## 7. Sources

- Open Food Facts API docs: https://openfoodfacts.github.io/openfoodfacts-server/api/
- OFF additives taxonomy (live): `https://world.openfoodfacts.org/api/v2/taxonomy?tagtype=additives&tags=en:e250`
- EFSA food additive re-evaluations (the per-additive `efsa_evaluation_url` in the taxonomy), and EFSA's 2021 E171 opinion: https://www.efsa.europa.eu/en/news/titanium-dioxide-e171-no-longer-considered-safe-when-used-food-additive
- Regulation (EU) 1169/2011, Annex II (allergens); US FALCPA and FASTER Act 2021 (sesame)
- Nutri-Score: Santé publique France. NOVA: Monteiro et al. 2018. UK FSA front-of-pack thresholds (2016).
- IARC Monographs vol. 134 (aspartame, 2023); FDA Red No. 3 revocation notice (Jan 2025). Verify both before quoting.
