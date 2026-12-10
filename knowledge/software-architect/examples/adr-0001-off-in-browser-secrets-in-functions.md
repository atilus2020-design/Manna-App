# ADR 0001: Call Open Food Facts from the browser; call Claude and GitHub only from Netlify Functions

> Worked example in Nygard's format (Title, Status, Context, Decision, Consequences) with the Options section Manna adds. If adopted it would live at `docs/adr/0001-off-in-browser-secrets-in-functions.md`. Facts are cited to the repo docs or official pages; see the check list at the end.

## Status

Accepted (2026-12-10). Records a decision already summarised in `docs/README.md` "Key decisions" 1 and 4, so that later changes can supersede it explicitly.

## Context

Manna is a static Vite + Preact PWA on Netlify with Netlify Functions, and the project rule is that there are no other servers, databases or paid services (`docs/expert-roster.md`). Three external services are involved, and they pull in different directions.

Open Food Facts (OFF) is free, needs no key, and limits product reads to 15 requests per minute **per IP** and search to 10 per minute (`docs/01` §3). The data is public. Calling it from each user's browser spreads the load over each user's own IP, which matches how OFF counts. Whether OFF answers browser requests with permissive CORS headers was not verified when the docs were written: the research proxy blocked direct calls, and `docs/01` lists a browser-console check as the first implementation task.

Claude (`api.anthropic.com`) and GitHub (`api.github.com`) need secrets: `ANTHROPIC_API_KEY` and a fine-grained `GITHUB_TOKEN` with write access to the repo (`docs/04` §6). Anything shipped to the browser is public. Vite inlines `VITE_`-prefixed variables into the client bundle, so a secret in client code is a leaked secret. The Claude API also rejects browser requests for some organizations (a 401 "CORS requests are not allowed for this Organization"), and its docs say to call it from a back end in that case.

Netlify Functions run server-side code next to the static site, with env vars readable only inside functions, and they deploy with the site. Their limits are 60 s for synchronous and streaming functions, 15 minutes for background functions, 6 MB buffered and 20 MB streamed payloads, and 256 KB for background function payloads (Netlify "Configuration for functions"). A Netlify proxy rewrite times out after 26 s and would make every user share Netlify's IPs (Netlify "Rewrites and proxies").

## Options

1. **Everything from the browser.** Simplest code, but needs the Claude and GitHub secrets in the client. Rejected: it leaks keys and lets anyone commit to the repo.
2. **Everything through Netlify Functions**, OFF included. Hides OFF behind our origin and removes the CORS question. Rejected for now: all users would share Netlify's egress IPs against OFF's per-IP limit, so the app would need a shared server-side cache and rate limiter (Blobs) on the hot path of every scan, adding latency, cost and a single point of failure to the core feature, which otherwise works offline.
3. **Split by secret (chosen).** OFF from the browser with client-side cache and rate limit; Claude and GitHub only from functions.
4. **A separate backend server or edge worker** outside Netlify. Rejected: violates the no-other-servers rule.

## Decision

We will call Open Food Facts directly from the browser. `src/lib/off-client.ts` does the call, behind the IndexedDB cache in `src/lib/cache.ts`, the token bucket in `src/lib/rate-limiter.ts` (10 product reads per minute with a burst of 3; 6 searches per minute with a burst of 2) and backoff on 429 and 5xx.

We will call Claude and GitHub only from Netlify Functions (`netlify/functions/*.mts`). Keys are read from environment variables scoped to Functions and are never logged, returned or committed. The browser talks only to our own `/api/*` endpoints for these services.

We will enforce the split in configuration as well as in code. The Content-Security-Policy in `netlify.toml` lists only `'self'` and the OFF hosts in `connect-src`, so a browser request to `api.anthropic.com` or `api.github.com` fails even if someone writes one.

One server-side OFF call is allowed. `POST /api/recipe` fetches the product from OFF itself, with a real User-Agent, so that the prompt never contains client-supplied product text. It is a cache-miss-only call behind a daily cap and is not on the scan path.

## Consequences

Positive:
- Scanning, the allergy verdict, nutrition and the risk table work with no Manna server and keep working offline from the caches. Function cost and cold starts never touch the main flow.
- Each user consumes their own OFF quota, and the client token bucket keeps a single device under OFF's limits (worst rolling minute 13 of 15 for product reads, `docs/01`).
- Secrets have exactly one home. A grep of `dist/` for key prefixes (`npm run check:secrets`) is a meaningful release check.

Negative:
- The design depends on OFF serving CORS headers to browsers. If the check in `docs/01` fails, this ADR must be superseded by one that adds a caching OFF function, with its own Blobs cache and rate limit. That is a real cost, not a config switch.
- Abuse protection for OFF lives on the client and can be bypassed by a modified client. That matters to OFF, not to Manna's bill, and OFF's per-IP limit still applies to that client.
- Two OFF caches (the service-worker `StaleWhileRevalidate` cache and IndexedDB) must stay consistent when freshness rules change.

Neutral:
- Every new feature needs the same check: does it need a secret or shared state? If not, it goes in `src/lib` or `src/features`. If it does, it becomes a thin function with its own ADR.
- Functions inherit Netlify's limits (60 s, 15 min, 256 KB background payload), which shape the Agent Console design in `docs/05`.

---
### How the facts in this ADR were checked (2026-12-10)
- OFF limits, the client bucket numbers and the unverified CORS status: `docs/01-open-food-facts-api.md` lines 88-113. The bucket constants match `src/lib/rate-limiter.ts` (`PRODUCT_RATE = { perMinute: 10, capacity: 3 }`, `SEARCH_RATE = { perMinute: 6, capacity: 2 }`).
- CSP `connect-src 'self' https://world.openfoodfacts.org https://images.openfoodfacts.org https://static.openfoodfacts.org`: current `netlify.toml`.
- Recipe exception: header comment of `netlify/functions/recipe.mts` ("The server fetches the product from Open Food Facts itself").
- Netlify limits: knowledge/software-architect/docs/netlify-functions.md. 26 s proxy timeout: docs/netlify-redirects-rewrites.md.
- Claude 401 CORS message: platform.claude.com/docs/en/api/errors (see knowledge/agent-console-engineer/docs/claude-errors-rate-limits.md).
