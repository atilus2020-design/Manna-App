# OFF taxonomy API (`GET /api/v2/taxonomy`) and the additives taxonomy
Source: https://openfoodfacts.github.io/openfoodfacts-server/api/ref-cheatsheet/
Source (live response, read 2026-12-10): https://world.openfoodfacts.org/api/v2/taxonomy?tagtype=additives&tags=en:e250,en:e951,en:e171,en:e150d&lc=en
Source (live response, read 2026-12-10): https://world.openfoodfacts.org/api/v2/taxonomy?tagtype=allergens&tags=en:gluten,en:crustaceans,en:eggs,en:fish,en:peanuts,en:soybeans,en:milk,en:nuts,en:celery,en:mustard,en:sesame-seeds,en:sulphur-dioxide-and-sulphites,en:lupin,en:molluscs&fields=name&lc=en
Retrieved: 2026-12-10

## Endpoint (cheatsheet: "Get partial taxonomy entries (v2 API)")
Use it "when you want selected taxonomy entries only (instead of downloading a full taxonomy)".
| Param | Meaning |
|---|---|
| `tagtype` | taxonomy: `additives`, `allergens`, `categories`, `labels`, `ingredients`, ... |
| `tags` | comma-separated tag ids |
| `fields` | comma-separated fields to return (e.g. `name,description,children,parents,wikidata`) |
| `include_children=1`, `include_parents=1`, `include_root_entries=1` | expand the graph |
| `lc` | language(s), comma-separated (`en,fr`) |
| `cc` | optional country context |

Full taxonomy files are static JSON, e.g. `https://static.openfoodfacts.org/data/taxonomies/additives.json` and `.../allergens.json` (linked from the v2 search docs). The build script can download one file instead of paging the API.

## Response shape (observed)
A JSON object keyed by tag id. Every property is a **language map**, even scalars: `"efsa_evaluation_overexposure_risk": { "en": "en:high" }`. Read `.en`.

Observed additive properties (live call above):
| Property | E250 sodium nitrite | E951 aspartame | E150d | E171 titanium dioxide |
|---|---|---|---|---|
| `efsa_evaluation_overexposure_risk.en` | `en:high` | `en:no` | `en:no` | **absent** |
| `efsa_evaluation_exposure_mean_greater_than_adi.en` | `en:children, en:toddlers, en:infants` | absent | `en:no-group` | absent |
| `efsa_evaluation_exposure_95th_greater_than_adi.en` | adults ... infants (6 groups) | absent | `en:no-group` | absent |
| `efsa_evaluation_adi.en` | absent | `40` | `300` | absent |
| `efsa_evaluation_date.en` | `2017/06/15` | `2013-12-10` | `2012-12-03` | `2016-09-14` |
| `efsa_evaluation_url.en` | zenodo .xlsx | doi 10.2903/j.efsa.2013.3496 | doi 10.2903/j.efsa.2012.3030 | doi 10.2903/j.efsa.2016.4545 |
| `anses_additives_of_interest.en` | `yes` | absent | `yes` | `yes` |
| `additives_classes.en` | `en:preservative` | `en:sweetener` | `en:colour` | `en:colour` |

Gotchas:
- **E171 has no overexposure field and still points at the 2016 EFSA opinion.** The taxonomy does not record the 2021 EFSA "no longer safe" opinion or the EU ban (Reg. (EU) 2022/63). Any regulatory status must come from Manna's curated override file, never from the taxonomy alone.
- Date formats are inconsistent (`2017/06/15` vs `2013-12-10`). Parse leniently.
- List-valued fields arrive as a single comma-separated string (`"en:children, en:toddlers, en:infants"`), not an array.
- `efsa_evaluation_url` is not always a DOI (E250 points to a zenodo spreadsheet).
- Missing property = not assessed. Map to "Unknown", never "Low".

## Allergen tag ids (verified live)
All 14 EU Annex II tags exist in the `allergens` taxonomy with these English names:
`en:gluten`, `en:crustaceans`, `en:eggs`, `en:fish`, `en:peanuts`, `en:soybeans`, `en:milk`, `en:nuts` ("nuts" = tree nuts), `en:celery`, `en:mustard`, `en:sesame-seeds`, `en:sulphur-dioxide-and-sulphites`, `en:lupin`, `en:molluscs`.

## Manna usage
- Do **not** call the taxonomy per scan. `scripts/build-risk-table.mjs` fetches it at build time (send `User-Agent: Manna/<version> (<contact>)`, server-side) and writes `src/data/chemical-risk.json` with `generatedAt`.
