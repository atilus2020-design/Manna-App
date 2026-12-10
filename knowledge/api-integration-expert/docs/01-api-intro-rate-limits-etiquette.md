# Open Food Facts API: introduction, rate limits, User-Agent, staging
Source: https://openfoodfacts.github.io/openfoodfacts-server/api/
Retrieved: 2026-12-10

(Fetched through the FireCrawl scraper; direct WebFetch to openfoodfacts.github.io failed DNS in this sandbox.)

## Versions
| Version | Status (as the page states it) |
|---|---|
| v3 (latest v3.6) | "Current — recommended for all new integrations". v3.6 adds a `tags_sources` schema. |
| v2 | "Deprecated — still supported for backward compatibility". |
| v1 / v0 | Legacy, not recommended. |

Gotcha: the OpenAPI page for v3 (ref-v3) still says "The current version of API v3 is v3.4" and "v3 is under development and you should expect changes". The intro page is the newer statement (v3.6). Manna calls the unversioned `/api/v3/product/...` path.

v2 vs v3 feature table (from the page):
- Read product: v2 yes, v3 yes.
- Structured search: v2 only (`/api/v2/search`). v3: "Not available".
- Full-text search: only legacy `/cgi/search.pl`; future home is Search-a-licious (`search.openfoodfacts.org`).
- Taxonomy suggestions: `/api/v3/taxonomy_suggestions`.

## Rate limits (exact wording, per IP address)
- **15 req/min/IP** for all read product queries (`GET /api/v*/product` requests or the product web page). No limit on product writes.
- **10 req/min/IP** for all search queries (`GET /api/v*/search` or `GET /cgi/search.pl`). "Don't use it for a search-as-you-type feature, you would be blocked very quickly."
- Exceeding limits: OFF "reserve[s] the right to deny you access ... through IP address ban". Unban by emailing reuse@openfoodfacts.org.
- "If your requests come from your users directly (ex: mobile app), the rate limits apply per user." This is the basis for Manna calling OFF from the browser.
- There are also **global** rate limits irrespective of IP; exceeding them returns **HTTP 503**.
- More than "a few hundred products": download the CSV/JSONL exports from https://world.openfoodfacts.org/data instead of using the API.

## Errors, retries
The page's guidance (written for WRITE requests, Manna applies it to reads as well):
- Retry with exponential backoff on network error, timeout, **HTTP 429 or 5xx (e.g. 503)**: wait a few seconds, double each attempt, add random jitter.
- Limit the number of retries. Do **not** retry other 4xx; fix the request.
- Heavy traffic: host a local Product Opener instance fed by daily exports (not an option for Manna: no servers).

## Deployments
- Production: `https://world.openfoodfacts.org`
- Staging: `https://world.openfoodfacts.net`, HTTP basic auth username `off`, password `off` (public, documented; it exists to stop search-engine indexing). "While testing your applications, make all API requests to the staging environment."
- Production and staging have separate account databases (only matters for writes).
- The docs show a browser-console example against staging with `headers: { Authorization: "Basic " + btoa("off:off") }`.

## Identification ("Authentication")
- "Always use a custom User-Agent to identify your app", form `AppName/Version (ContactEmail)`, e.g. `MyApp/1.0 (myapp@example.com)`.
- READ operations need no authentication other than the User-Agent.
- WRITE operations require an account (session cookie preferred; max 10 sessions per user). Writes should send `app_name`, `app_version`, `app_uuid`.
- OFF asks every API user to fill in the API usage form (link on the page).

## Data quality disclaimer
"Data in the Open Food Facts database is provided voluntarily by users ... there are no assurances that the data is accurate, complete, or reliable. The user assumes the entire risk of using the data."

## What this means for Manna (opinion, not from the source)
- Browsers forbid setting `User-Agent` from page scripts; Manna can only comply in build scripts / Netlify Functions. The usage form is the mitigation for browser calls.
- Client budget 10/min product (burst 3) and 6/min search (burst 2) keeps the worst rolling minute at 13 and 8, under 15 and 10. See examples/02.
- A Netlify Function proxy would put all users behind shared Netlify IPs and one 15/min quota: avoid.
