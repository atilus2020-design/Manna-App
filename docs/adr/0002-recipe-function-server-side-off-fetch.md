# ADR 0002: The recipe function fetches the product from OFF itself; the client sends only `{code, allergens}`

## Status

Accepted (2026-12-10). This records the contract as built in `netlify/functions/recipe.mts` and `src/features/alternatives/recipe-api.ts`. It replaces the earlier wording in docs/02 §6 ("client sends product name, ingredients…", "keyed by category + allergen hash"), which has been corrected.

## Context

- When no better product qualifies, the user can ask for a healthier homemade version ([02](../02-use-case-and-scoring.md) §6). That needs Claude, so the call must run in a function (ADR [0001](0001-off-in-browser-secrets-in-functions.md)).
- If the client sent product text, anyone could put arbitrary text into our Claude prompt (prompt injection) and spend our credits on non-food content.
- OFF asks server-side callers to send a real `User-Agent` ([01](../01-open-food-facts-api.md) §4.5). Shared Netlify IPs count against OFF's per-IP limit, so a server-side OFF call must be rare.
- Blobs is eventually consistent by default and has no locks. A per-day cost cap needs conditional writes.

## Decision

- `POST /api/recipe` accepts only `{code, allergens}` (body ≤ 8 KB, same origin, Netlify `rateLimit` 10/min per IP).
- The function looks up the Blobs store `recipes` (strong consistency in production, a deploy-scoped store in previews) under `r/<sha256(PROMPT_VERSION|MODEL|code|sorted allergens)>`. Entries older than 30 days count as a miss.
- On a miss it:
  1. fetches the product from OFF itself, with `OFF_USER_AGENT` and an 8 s timeout;
  2. reserves one unit of `RECIPE_DAILY_LIMIT` with a conditional write (fails closed);
  3. calls Claude with structured output;
  4. sanitises the result and rejects it if it mentions any of the user's allergens;
  5. caches it and returns it.
- On any non-200, the client shows the offline swap cards from `src/data/swap-cards.json`.
- Bumping `PROMPT_VERSION` invalidates every cached recipe.

## Consequences

- **Good:** no client text reaches the prompt. Repeat requests cost nothing. Spend is bounded by the daily cap plus the Anthropic workspace spend limit. The feature degrades to static swap cards.
- **Bad:** this is the one place where Manna calls OFF from Netlify's IPs. It is acceptable only because it runs on cache misses and under a daily cap; it must never become a general OFF proxy. Deploy Previews have no Claude key, so the recipe path shows swap cards there.
- **Neutral:** the cache key includes `MODEL`, so a model upgrade starts a cold cache.

## Alternatives

1. **The client sends product fields:** rejected because of injection and cost abuse (this was docs/02's original wording).
2. **Cache by category + allergen hash:** rejected. Two products in one category can need different swaps, and the key would not change when the prompt or model changed.
3. **Rule-based recipes only:** kept as the fallback, but too limited as the main answer.

## Links

- [docs/04](../04-architecture.md) §7, [docs/ops/runbook.md](../ops/runbook.md) §2, §5, §8, [docs/02](../02-use-case-and-scoring.md) §6
- Code: `netlify/functions/recipe.mts` (`cacheKey`, `PROMPT_VERSION`), `src/features/alternatives/recipe-api.ts`
