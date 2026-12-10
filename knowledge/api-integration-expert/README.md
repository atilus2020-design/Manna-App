# Knowledge: api-integration-expert

Reference notes and worked examples for the Open Food Facts (OFF) integration. All retrieved 2026-12-10. Docs are written from official OFF pages; Manna-specific opinion is marked as such. The design source of truth stays `docs/01-open-food-facts-api.md`.

## docs/
| File | What it is for | Retrieved |
|---|---|---|
| [docs/01-api-intro-rate-limits-etiquette.md](docs/01-api-intro-rate-limits-etiquette.md) | Versions (v3.6 current, v2 deprecated), exact rate limits (15/min product, 10/min search, global 503), retry rules, staging host and `off:off`, User-Agent format | 2026-12-10 |
| [docs/02-v3-product-read.md](docs/02-v3-product-read.md) | `GET /api/v3/product/{code}`: query params (`fields` defaults to `all`!), `status` values, 302/404, not-found body shape, barcode normalisation gotcha | 2026-12-10 |
| [docs/03-v2-search-and-multi-code.md](docs/03-v2-search-and-multi-code.md) | `/api/v2/search` filters (`,` AND, `|` OR, `-` NOT), nutrient operators, paging (`page_count` is NOT total pages), `?code=A,B,C` multi-fetch | 2026-12-10 |
| [docs/04-taxonomy-additives.md](docs/04-taxonomy-additives.md) | `/api/v2/taxonomy` params; live additive properties (E250, E951, E150d, E171) and the 14 allergen tag ids; E171 lacks any ban data in the taxonomy | 2026-12-10 |
| [docs/05-licence-attribution-terms.md](docs/05-licence-attribution-terms.md) | ODbL / DbCL / CC BY-SA, required attribution and link, share-alike, "must not be used for medical purposes", bulk exports | 2026-12-10 |

## examples/ (all run; see [examples/README.md](examples/README.md) for commands and output)
| File | What it shows | Verified |
|---|---|---|
| [examples/01-fetch-product-v3.ts](examples/01-fetch-product-v3.ts) | Typed v3 fetch with `fields=`, 404 `product_not_found` mapped to `not_found`, run against recorded fixtures through a mocked fetch | node run PASS, tsc PASS |
| [examples/02-token-bucket-fake-clock.ts](examples/02-token-bucket-fake-clock.ts) | Token bucket (C=3, 10/min) proven at worst 13 reads per rolling minute (< 15) with a fake clock; R=15 shown to break the limit | node run PASS, tsc PASS |
| [examples/03-cache-first-ttl.ts](examples/03-cache-first-ttl.ts) | Cache-first lookup: 7-day fresh + stale-while-revalidate, 24 h not-found, errors not cached, in-flight dedupe | node run PASS, tsc PASS |

## Sources
- https://openfoodfacts.github.io/openfoodfacts-server/api/
- https://openfoodfacts.github.io/openfoodfacts-server/api/ref-v3/ (renders client-side; only endpoint list and security schemes were readable)
- https://openfoodfacts.github.io/documentation/docs/Product-Opener/v3/products/get-api-v3-product-code/
- https://openfoodfacts.github.io/documentation/docs/Product-Opener/v2/search/get-search/
- https://openfoodfacts.github.io/openfoodfacts-server/api/ref-cheatsheet/
- https://world.openfoodfacts.org/terms-of-use
- https://world.openfoodfacts.org/data
- Live taxonomy responses from https://world.openfoodfacts.org/api/v2/taxonomy (URLs in docs/04)

Fetch note: openfoodfacts.github.io does not resolve from this sandbox via WebFetch; every page above was read through the FireCrawl scraper.
