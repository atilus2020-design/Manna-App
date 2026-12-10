# OFF API v3: Get Product Data (`GET /api/v3/product/{code}`)
Source: https://openfoodfacts.github.io/documentation/docs/Product-Opener/v3/products/get-api-v3-product-code/
Source: https://openfoodfacts.github.io/openfoodfacts-server/api/ref-v3/
Retrieved: 2026-12-10

(Both fetched through FireCrawl. The ref-v3 page renders client-side; only its endpoint list and security schemes came through. The per-endpoint documentation page rendered fully.)

## Request
`GET https://world.openfoodfacts.org/api/v3/product/{code}`
- `code` (path, required): the barcode.
- Header: `User-Agent` in the form `app_name/app_version (URL or contact info)`; the spec calls it "recommended in all requests", and OFF "may have to block" unidentifiable sources.

Query parameters:
| Param | Meaning |
|---|---|
| `fields` | Comma-separated list of fields. Special values: `none`, `raw` (stored fields), `all` (all except generated fields like `knowledge_panels`). **Defaults to `all` for READ** - so always pass an explicit list. |
| `product_type` | `all`, `beauty`, `food`, `petfood`, `product`. Defaults to the server's type (`food` on OFF). If the product exists on another server matching the requested type, the API returns **302** to it; otherwise **404**. |
| `cc` | 2-letter user country; if absent, may be inferred from IP. |
| `lc` | 2-letter user language; if absent, may be inferred from domain prefix. |
| `tags_lc` | Adds `lc_name` translations to taxonomized tags. |
| `knowledge_panel_client`, `knowledge_panels_included/excluded`, `activate_knowledge_panels_simplified`, ... | Knowledge-panel controls; Manna does not use them. |

## Response (documented status codes 200, 302, 404)
Envelope fields (all optional in the schema):
- `status`: one of `"success"`, `"success_with_warnings"`, `"success_with_errors"`, `"failure"`.
- `result`: `{ id, name, lc_name }` - overall result (e.g. `product_found`).
- `warnings[]`, `errors[]`: each `{ message: {id, name, lc_name, description?}, field: {id, value}, impact: {id, name, lc_name} }`.
- `product`: the product object, limited by `fields`.

Gotcha: `success_with_warnings` and `success_with_errors` are still successes. Do not test `status === "success"` alone; test `result.id === "product_found"` (or `status !== "failure"`) and the presence of `product`.

## Not found (verified against Manna's recorded fixture)
`tests/fixtures/off/not-found-0000000000000.json` (recorded from OFF) shows the shape of a miss:
```json
{ "code": "00000000", "status": "failure",
  "result": { "id": "product_not_found", "name": "Product not found" },
  "errors": [ { "message": { "id": "invalid_code" }, "field": { "id": "code", "value": "0000000000000" } },
              { "message": { "id": "product_not_found" }, "field": { "id": "code", "value": "00000000" } } ],
  "warnings": [ { "message": { "id": "different_normalized_product_code" } } ] }
```
- docs/01 records that this comes with **HTTP 404**. A client must parse the JSON body of a 404 and map `result.id === "product_not_found"` to a `not_found` state, not throw a network error and not retry.
- OFF **normalises barcodes**: the response `code` can differ from the one requested (`0000000000000` became `00000000`, with warning `different_normalized_product_code`). Key caches on your own normalised barcode, not the echoed `code`.

## Product fields Manna requests
`product_name,brands,image_front_small_url,quantity,ingredients_text,ingredients_analysis_tags,allergens_tags,traces_tags,additives_tags,nova_group,nutriscore_grade,nutrient_levels,nutriments,categories_tags,labels_tags` (docs/01 §2).

From the schema example: `nutrient_levels` is `{ fat, salt, "saturated-fat", sugars }` each `"low" | "moderate" | "high"`; `nova_group` is a number; `unique_scans_n` exists (used for ranking in search).

Field gotchas seen in fixtures:
- Fields are missing rather than null: the Nutella fixture has no `nova_group`.
- `categories_tags` mixes languages (`fr:pates-a-tartiner`, `de:Other`, `pt:bebidas cafeína`); pick the most specific `en:` entry.
- The fixture product objects also carry `code`; a found product may return fields you did not ask for. Drop them.

## Related v3 endpoints (from ref-v3 list; not used by Manna v1)
`/api/v3/taxonomy_suggestions`, `/api/v3/taxonomy_canonicalize_tags`, `/api/v3/taxonomy_display_tags`, `/api/v3.4/attribute_groups`, `/api/v3/preferences`, `/api/v3/tag/{tagtype}/{tag_or_tagid}`.
