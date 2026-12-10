# 01 — Open Food Facts API: endpoints, limits and etiquette

Manna gets all product data from **Open Food Facts (OFF)**, a free, crowd-sourced food database. Reads need **no API key and no sign-up**, so the browser can call the API directly.

> Sources: the [OFF API introduction](https://openfoodfacts.github.io/openfoodfacts-server/api/), the [OFF API cheatsheet](https://openfoodfacts.github.io/openfoodfacts-server/api/ref-cheatsheet/), the [v3 reference](https://openfoodfacts.github.io/openfoodfacts-server/api/ref-v3/), and a live call to the v3 product endpoint on 2026-12-10 (response shown below). The discovery page the user found was https://mcp-api.netlify.app/.

## 1. Versions and hosts

| Item | Value |
|---|---|
| Current API | **v3** (latest sub-version v3.6). v2 is deprecated but still works and is **still the only place to run structured search**. |
| Production | `https://world.openfoodfacts.org` |
| Staging (use while developing) | `https://world.openfoodfacts.net`. It needs HTTP basic auth `off:off`; this is a public, documented credential, not a secret. |
| Licence | Database: ODbL. Contents: DbCL. Images: CC BY-SA. **The app must credit Open Food Facts and link to it** (for example in the footer and on the product screen). |
| Data quality | OFF says the data is voluntary and comes with "no assurances that the data is accurate, complete, or reliable". The UI must show a disclaimer and a "check the label" prompt, especially for allergens. |

## 2. Endpoints Manna uses

### Product by barcode (the scanner)

```
GET https://world.openfoodfacts.org/api/v3/product/{barcode}?fields=<comma list>
```

Always pass `fields=` so that you download only what you need. The field list Manna needs:

```
product_name,brands,image_front_small_url,quantity,
ingredients_text,ingredients_analysis_tags,
allergens_tags,traces_tags,
additives_tags,nova_group,nutriscore_grade,nutrient_levels,
nutriments,categories_tags,labels_tags
```

Verified response (Nutella, barcode `3017624010701`, trimmed):

```json
{
  "code": "3017624010701",
  "status": "success",
  "result": { "id": "product_found", "name": "Product found" },
  "errors": [], "warnings": [],
  "product": {
    "product_name": "Nutella", "brands": "Ferrero",
    "allergens_tags": ["en:nuts"],
    "traces_tags": ["en:milk", "en:nuts", "en:soybeans"],
    "additives_tags": [],
    "nutriscore_grade": "e",
    "categories_tags": ["en:breakfasts", "en:spreads", "en:sweet-spreads", "en:hazelnut-spreads", "..."],
    "ingredients_analysis_tags": ["en:palm-oil-content-unknown", "en:vegan-status-unknown", "..."],
    "nutriments": { "energy-kcal_100g": 539, "fat_100g": 30.9, "saturated-fat_100g": 10.6,
                    "sugars_100g": 56.3, "salt_100g": 0.1075, "proteins_100g": 6.3 }
  }
}
```

Handle these cases:
- **Not found comes back as HTTP 404** with a JSON body: `status: "failure"`, `result.id: "product_not_found"`. It is verified, and the client maps it to `not_found` (not an error). OFF may also return fields you didn't request; the client drops them. `ingredients_text` and some tags can be in any language.
- `status` other than `success`, or `result.id` other than `product_found`: show the "Product not found" screen. That screen offers manual entry or a link to add the product on OFF.
- Fields can be **missing or empty** even on a found product. Note that `nova_group` was absent for Nutella. Every scorer must treat "unknown" as its own state and never treat it as zero risk.

### Additive details (for the chemical-risk checker)

```
GET https://world.openfoodfacts.org/api/v2/taxonomy?tagtype=additives&tags=en:e250,en:e951&lc=en
```

Verified: this returns per-additive properties, including `efsa_evaluation_overexposure_risk` (`en:high`, `en:moderate`, `en:no`), `efsa_evaluation_exposure_mean_greater_than_adi`, `efsa_evaluation_adi`, `anses_additives_of_interest`, `additives_classes`, `efsa_evaluation_url` and `wikipedia_abstract`. **Do not call this per scan.** Build a snapshot at build time instead (see [02](02-use-case-and-scoring.md)).

### Alternatives (structured search, v2)

```
GET https://world.openfoodfacts.org/api/v2/search
    ?categories_tags_en=<most specific category>
    &nutrition_grades_tags=a|b
    &fields=code,product_name,brands,nutriscore_grade,nova_group,additives_tags,allergens_tags,image_front_small_url
    &sort_by=unique_scans_n&page_size=20
```

- Search has the strictest limit (see below). **Never use it for search-as-you-type.**
- Full-text search is not in the v2 or v3 server API. It is moving to Search-a-licious (`search.openfoodfacts.org`). Use it only if we later add typed search.
- `GET /api/v2/search?code=A,B,C&fields=...` fetches several known barcodes in one request (useful for Nutrition compare).

## 3. Rate limits (from the docs; obey them strictly)

| Request type | Limit |
|---|---|
| Product reads (`GET /api/v*/product`) | **15 req/min per IP** |
| Search (`GET /api/v*/search`, `/cgi/search.pl`) | **10 req/min per IP** |
| Global, all users | Unpublished. Exceeding it returns **HTTP 503**. |

Going over the limits can get the IP **banned**. Calls made from the user's own browser are counted **per user**, which is why calling OFF directly from the browser, and not through our Netlify Functions, is both allowed and the polite choice. A function proxy would put every Manna user behind Netlify's IPs and the whole app would share one quota.

## 4. Politeness layer (client side) — the required design

1. **Cache first.** Before any network call, look the barcode up in IndexedDB (key `off:product:{barcode}`, value `{data, fetchedAt}`).
   - Fresh for 7 days, then revalidate in the background (stale-while-revalidate).
   - Cache "not found" answers too, for 24 hours, so a repeated scan of an unknown barcode costs nothing.
   - The service worker runtime-caches `world.openfoodfacts.org/api/v3/product/*` with StaleWhileRevalidate as a second layer, and serves offline re-scans.
2. **Client-side token bucket.** A small `rateLimiter` module: product calls at most 10/min with a burst of 3 (worst rolling minute 13, under 15), search calls at most 6/min with a burst of 2 (worst 8, under 10). Requests over budget wait in a queue, and the UI shows "Waiting a moment to be polite to Open Food Facts…".
3. **Debounce the scanner.** The same barcode decoded several frames in a row is one lookup. Ignore repeats within 3 s.
4. **Backoff.** On 429 or 5xx (especially 503), retry with exponential backoff plus jitter, at most 3 tries. Never retry other 4xx errors.
5. **Identify the app.** OFF asks for `User-Agent: AppName/Version (contact)`. **Browsers do not let page scripts set `User-Agent`**, so in the browser we cannot comply exactly. Mitigations:
   - Fill in OFF's [API usage form](https://docs.google.com/forms/d/e/1FAIpQLSdIE3D8qvjC_zRJw1W8OmuHhsWJ_NSckiiniAHlfaVwUZCziQ/viewform), which the docs ask for.
   - Any server-side call (build scripts, Netlify Functions) **must** send `User-Agent: Manna/<version> (<project contact email>)`.
6. **Bulk needs go offline.** For more than "a few hundred products" (for example, seeding an alternatives index), OFF asks us to use the CSV/JSONL data dumps from https://world.openfoodfacts.org/data, not the API.
7. **Develop against staging.** Use `world.openfoodfacts.net` in local and dev builds via an env flag. Use production only in the deployed app.

## 5. Open questions to verify during implementation

- **CORS.** The direct browser `fetch` design assumes OFF returns permissive CORS headers on GET (the OFF docs show a browser-console `fetch` example for staging, which suggests it does). The proxy for this research session blocked direct `curl` calls to OFF, so I could not read the headers. **First implementation task:** in a browser console on any HTTPS page, run
  `fetch('https://world.openfoodfacts.org/api/v3/product/3017624010701?fields=product_name').then(r=>r.json()).then(console.log)`
  If it fails with a CORS error, the fallback is a thin caching proxy function that sends a proper User-Agent and stores responses in Netlify Blobs. That proxy shares one IP quota, so it needs a server-side cache and its own rate limit.
- The v3 OpenAPI reference page renders client-side and could not be machine-read. Endpoint shapes above come from the intro and cheatsheet pages and from a live call.
