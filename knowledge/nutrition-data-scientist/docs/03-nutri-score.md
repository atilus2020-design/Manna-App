# Nutri-Score (Santé publique France) and how OFF computes it
Source: https://www.santepubliquefrance.fr/en/nutri-score  (redirected to https://www.santepubliquefrance.fr/nutri-score; page "updated 6 November 2025")
Source: https://world.openfoodfacts.org/nutriscore
Retrieved: 2026-12-10

(Both read through the FireCrawl scraper.)

## Official facts (Santé publique France)
- A **voluntary** front-of-pack label, positioned under the EU FIC Regulation 1169/2011, Articles 35-37 (additional forms of expression). It complements, not replaces, the mandatory nutrition declaration.
- Five-colour scale, dark green to dark orange, with letters **A to E**.
- Score computed **per 100 g or 100 mL** from:
  - nutrients/foods to encourage: fibres, proteins, fruits, vegetables, pulses;
  - nutrients to limit: energy, saturated fatty acids, sugars, salt **and non-nutritive sweeteners** (the last is part of the updated algorithm).
- First implemented in France in **2017** (work of Pr Serge Hercberg's team, with ANSES and HCSP expertise). Recommended also by Belgium, Switzerland, Germany, Spain, the Netherlands and Luxembourg.
- **Algorithm update:** the European Scientific Committee proposed a revised algorithm in **2023**; it is being "gradually implemented in France from **March 2025**" after a decree. Calculators exist for both the original (2021 xlsx) and the updated algorithm (2024 xlsx); a scientific and technical Q&A ("FAQ-updatedAlgo-V11") is linked on the page.
- Transnational governance (steering + scientific committee) since 25 January 2021.

## OFF facts
- OFF has computed Nutri-Score since 2014 for products in all countries, even where the logo is not printed; Santé publique France has supported OFF since 2018.
- OFF's explanation: negative points for energy, saturated fat, sugars, sodium; positive points for fruit/vegetable/nut share, olive/colza/nut oils, fibre, protein.
- Nutri-Score was proposed by EREN (Hercberg) and "is based on the nutrition score created by the Food Standards Agency in the UK".
- OFF needs nutrition facts **and a category** to compute it ("If you submit the product's nutritional values and category, you'll get the Nutri-Score" - OFF API intro).

## Fields Manna reads
- `nutriscore_grade`: `a`-`e`. Search facets also show `unknown` and `not-applicable` as values; treat anything outside a-e as unknown (no points, re-normalise).

## Gotchas
- A grade on OFF may have been computed with the **updated** algorithm while the pack shows the old one (or no logo). Do not tell users "the label says X"; say "Nutri-Score (computed by Open Food Facts)".
- Nutri-Score compares products **within** a category best; across categories it is a coarse signal. Manna's compare view should note that.
- Grade only, no disease claims: Nutri-Score is "nutritional quality", not "healthy/unhealthy".
