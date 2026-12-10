# OFF API v2: Search Products (`GET /api/v2/search`) and multi-barcode fetch
Source: https://openfoodfacts.github.io/documentation/docs/Product-Opener/v2/search/get-search/
Source: https://openfoodfacts.github.io/openfoodfacts-server/api/ref-cheatsheet/
Retrieved: 2026-12-10

(Fetched through FireCrawl.)

## Status
- v2 is deprecated, but `/api/v2/search` is the only structured search. The cheatsheet: "`/api/v3/search` is not yet implemented."
- **No full-text search** in v2 (`search_terms` is not supported). Legacy `/cgi/search.pl` does keyword search but is "not recommended for new integrations". Future: Search-a-licious at `search.openfoodfacts.org`.
- Rate limit: **10 req/min/IP** for all search (see note 01). Never search-as-you-type.

## Tag filters
- Any `*_tags` parameter accepts a single value, a **comma list = AND**, a **pipe list = OR**, and a `-` prefix to **exclude**.
  - `labels_tags=en:organic,en:fair-trade` AND
  - `labels_tags=en:organic|en:fair-trade` OR
  - `labels_tags=en:organic,en:-fair-trade` organic but NOT fair-trade
- Language-specific parameters carry the language in the name, e.g. `categories_tags_en=breakfast-cereals`.
- Prefer taxonomy tag ids (`en:...`); known synonyms without language prefix also work.
- Documented tag params include `additives_tags`, `allergens_tags`, `brands_tags`, `categories_tags`, `countries_tags_en`, `labels_tags`, `nutrition_grades_tags`, `origins_tags`, and more.

## Nutrient filters
`<nutrient>_100g` or `<nutrient>_serving`, optional `_prepared_`, with `<`, `>` or `=` in the parameter name:
`energy-kj_100g<200`, `sugars_serving>10`, `salt_prepared_serving<0.1`. URL-encode `<` as `%3C`.

## Paging, sorting, fields
- `page` (1-based), `page_size`, `sort_by` (the docs' example uses `last_modified_t`; Manna uses `unique_scans_n` for popularity).
- `fields=` limits returned product fields; the docs say "Please use it as much as possible to avoid overloading the servers."
- Docs examples: `/api/v2/search?categories_tags_en=breakfast-cereals&nutrition_grades_tags=a|b&page=2&page_size=20&fields=code,product_name,nutrition_grades`

## Response
`count` (total matches), `page`, `page_size` (requested), `page_count`, `skip`, `products[]`.

**Gotcha (stated twice in the docs):** `page_count` is "the number of products returned in the current page, not the total number of pages". Total pages = `Math.floor((count - 1) / page_size) + 1`.

Check against Manna's fixtures: `search-hams-e250.json` has `count: 4955, page_size: 5, page_count: 5` - so 991 pages, not 5.

## Fetch several known barcodes in one request (cheatsheet)
`https://world.openfoodfacts.org/api/v2/search?code=3263859883713,8437011606013,6111069000451&fields=code,product_name`
Comma-separated values make one bulk request. Manna uses this for Nutrition compare (one search-budget token instead of N product tokens). It counts against the **search** limit.

## Manna's alternatives query (docs/01 §2)
```
/api/v2/search?categories_tags_en=<most specific category>&nutrition_grades_tags=a|b
  &fields=code,product_name,brands,nutriscore_grade,nova_group,additives_tags,allergens_tags,image_front_small_url
  &sort_by=unique_scans_n&page_size=20
```
