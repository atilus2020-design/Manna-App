# ADR 0001: Call Open Food Facts from the browser; call Claude and GitHub only from Netlify Functions

## Status

Accepted (2026-12-10). It records key decisions 1 and 4 in [docs/README.md](../README.md).
**Open item:** the Open Food Facts CORS check in [docs/01](../01-open-food-facts-api.md) §5 is **still unverified**. If it fails, a new ADR supersedes this one.

## Context

- Manna is a static Vite + Preact PWA with Netlify Functions. There are no other servers, databases or paid services ([expert-roster](../expert-roster.md)).
- Open Food Facts (OFF) needs no key. It limits product reads to **15/min per IP** and search to **10/min per IP**, and an IP that goes over can be banned ([01](../01-open-food-facts-api.md) §3). The data is public.
- Claude and GitHub need secrets (`ANTHROPIC_API_KEY`, a fine-grained `GITHUB_TOKEN` with write access). Anything in the client bundle is public; Vite inlines `VITE_*` variables.
- Netlify Functions read env vars server-side. Their limits are 60 s for sync and streaming functions and 15 min for background functions. A Netlify proxy rewrite times out after 26 s and makes every user share Netlify's IPs.
- Browser CORS on the OFF API **has not been verified**. The research proxy blocked direct calls. OFF's docs show a browser-console `fetch` example for staging, which suggests CORS is allowed, but suggesting it is not proof.

## Decision

- We will call OFF directly from the browser, through `src/lib/off-client.ts`. That module sits behind the IndexedDB cache, the client token bucket (product reads 10/min with a burst of 3, search 6/min with a burst of 2) and backoff on 429 and 5xx (ADR [0004](0004-two-layer-off-cache.md)).
- We will call Claude and GitHub only from `netlify/functions/*.mts`. Keys are Functions-scoped env vars, never logged, returned or committed.
- We will enforce the split in configuration too. The CSP `connect-src` in `netlify.toml` lists only `'self'` and the OFF production hosts ([04](../04-architecture.md) §4).
- There is one server-side OFF call, in `/api/recipe` ([0002](0002-recipe-function-server-side-off-fetch.md)). It is not on the scan path.

## Consequences

- **Good:** scan, verdict, nutrition and risk need no Manna server and work offline from caches. Each user spends their own OFF quota. Secrets have one home, and `npm run check:secrets` on `dist/` is a meaningful check.
- **Bad:** the core feature depends on OFF CORS, which is unverified. Abuse protection toward OFF lives in the client and can be bypassed, but that only costs the attacker's own IP. There are two OFF caches to keep consistent (0004).
- **Neutral:** every new feature gets the same test. Does it need a secret or shared state? If not, it goes in `src/lib` / `src/features`. If it does, it becomes a thin function with its own ADR.

## Alternatives

1. **Everything from the browser:** rejected, because it leaks the keys and lets anyone commit.
2. **Everything through Functions, OFF included:** rejected for now. Every user would share Netlify's IPs against the per-IP limit, and the hot path would need a shared Blobs cache and rate limiter. This is the fallback if the CORS check fails, and it must be a **caching function** (Blobs cache, own rate limit, real User-Agent), not a bare `[[redirects]]` proxy.
3. **A separate backend or edge worker:** rejected, because it breaks the no-other-servers rule.

## Required follow-up

Run this in iOS Safari and Android Chrome, from the deployed origin, and record the result here:
`fetch('https://world.openfoodfacts.org/api/v3/product/3017624010701?fields=product_name').then(r=>r.json()).then(console.log)`

## Links

- [docs/01](../01-open-food-facts-api.md) §3–§5, [docs/04](../04-architecture.md) §1, §4, §7, [docs/ops/runbook.md](../ops/runbook.md) §6
- Netlify Functions configuration: https://docs.netlify.com/build/functions/configuration/
- Netlify rewrites and proxies: https://docs.netlify.com/manage/routing/redirects/rewrites-proxies/
