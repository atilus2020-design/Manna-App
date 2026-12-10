# Knowledge: nutrition-data-scientist

Primary-source notes and worked examples for Manna's allergen mapping, Nutri-Score/NOVA use, Manna score and chemical-risk table. All retrieved 2026-12-10. Facts are separated from Manna opinion. The design source of truth stays `docs/02-use-case-and-scoring.md`.

## docs/
| File | What it is for | Retrieved |
|---|---|---|
| [docs/01-eu-1169-2011-annex-ii-allergens.md](docs/01-eu-1169-2011-annex-ii-allergens.md) | The 14 Annex II allergens with exceptions and the sulphite 10 mg/kg threshold, mapped to OFF tags; Art. 21 (emphasis), Art. 36(3)(a) ("may contain" is voluntary) | 2026-12-10 |
| [docs/02-fda-major-food-allergens-big9.md](docs/02-fda-major-food-allergens-big9.md) | US Big 9 (FALCPA + sesame from 1 Jan 2023), labelling rules, advisory statements not required, scope gaps; Big 9 to EU/OFF mapping | 2026-12-10 |
| [docs/03-nutri-score.md](docs/03-nutri-score.md) | Nutri-Score official facts (voluntary, A-E, per 100 g/mL, 2023 algorithm update rolled out from March 2025) and OFF's computation | 2026-12-10 |
| [docs/04-nova-processing-groups.md](docs/04-nova-processing-groups.md) | NOVA groups 1-4 and OFF's marker-based heuristic; NOVA is processing, not chemical risk | 2026-12-10 |
| [docs/05-efsa-additives-and-e171-ban.md](docs/05-efsa-additives-and-e171-ban.md) | EFSA's role vs the Commission's, re-evaluation programme status, OFF EFSA fields (E250/E951/E150d/E171 observed live), E171: EFSA 2021 opinion + Reg. (EU) 2022/63 with transition dates | 2026-12-10 |
| [docs/06-iarc-classification-and-aspartame.md](docs/06-iarc-classification-and-aspartame.md) | IARC groups (counts as of Dec 2026), hazard vs risk, aspartame Group 2B (Vol. 134) and JECFA ADI 40 mg/kg bw, suggested context wording | 2026-12-10 |

## examples/ (all run; see [examples/README.md](examples/README.md) for commands, output and arithmetic)
| File | What it shows | Verified |
|---|---|---|
| [examples/01-allergen-verdict.mjs](examples/01-allergen-verdict.mjs) | OFF allergen/trace tags -> Contains / May contain / Unknown / None listed on Nutella, Kinder Bueno, Coca-Cola fixtures + an empty product; exposes a real Nutella milk tagging gap | node run PASS |
| [examples/02-manna-score.mjs](examples/02-manna-score.mjs) | Weighted score (0.5/0.2/0.3) with re-normalisation and "Not enough data", checked against hand arithmetic for 5 products | node run PASS |
| [examples/03-risk-entry-e171.json](examples/03-risk-entry-e171.json) + [examples/03-validate-risk-entry.mjs](examples/03-validate-risk-entry.mjs) | A cited "Extremely high" E171 entry built from EUR-Lex and EFSA pages, and a CI-style citation validator with a negative control | node run PASS |

## Sources
- https://eur-lex.europa.eu/eli/reg/2011/1169/oj/eng (original OJ text; consolidated amendments not read)
- https://www.fda.gov/food/nutrition-food-labeling-and-critical-foods/food-allergies
- https://www.santepubliquefrance.fr/en/nutri-score (served at https://www.santepubliquefrance.fr/nutri-score)
- https://world.openfoodfacts.org/nutriscore
- https://world.openfoodfacts.org/nova
- https://www.efsa.europa.eu/en/topics/topic/food-additive-re-evaluations (served as the "Food additives" topic page)
- https://www.efsa.europa.eu/en/news/titanium-dioxide-e171-no-longer-considered-safe-when-used-food-additive
- https://eur-lex.europa.eu/eli/reg/2022/63/oj/eng
- https://monographs.iarc.who.int/agents-classified-by-the-iarc/
- https://www.iarc.who.int/news-events/aspartame-hazard-and-risk-assessment-results-released/
- Live OFF taxonomy: https://world.openfoodfacts.org/api/v2/taxonomy?tagtype=additives&tags=en:e250,en:e951,en:e171,en:e150d&lc=en

Not read (linked but not opened): FDA allergen guidance Edition 5, Nutri-Score updated-algorithm FAQ PDF, the IARC/JECFA joint press release and summary PDFs, the Monteiro NOVA papers, the EFSA 2021 E171 opinion full text. Notes that rely on them say so.

All pages were fetched through the FireCrawl scraper (WebFetch cannot resolve some hosts in this sandbox).
