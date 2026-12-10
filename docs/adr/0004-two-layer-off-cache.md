# ADR 0004: Two-layer Open Food Facts cache (service worker plus IndexedDB)

## Status

Accepted (2026-12-10). This records what `vite.config.ts` (Workbox `runtimeCaching`) and `src/lib/cache.ts` do today.

## Context

- OFF limits reads per IP, and the client must be polite ([01](../01-open-food-facts-api.md) §3–§4). Re-scans and saved products must work offline ([02](../02-use-case-and-scoring.md) §1).
- The UI must know whether an answer came from cache (the "Saved copy · {date}" chip) and must remember "not found" answers. The service worker's HTTP cache can't express either cleanly.
- The service worker can serve responses before any app code runs, and it also caches images and search results.

## Decision

We will keep two layers with deliberately aligned rules.

| Layer | What | Rule |
|---|---|---|
| IndexedDB (`src/lib/cache.ts`, idb-keyval DB `manna-off-cache`) | products `off:product:<code>`, not-found `off:notfound:<code>`, alternatives `off:alt:<query>` | product fresh 7 days, then stale-while-revalidate; not-found 24 h; alternatives 7 days; same key within 3 s is deduplicated; failures degrade to a miss |
| Service worker (Workbox) | `off-products` | StaleWhileRevalidate, 300 entries, 7 days |
| | `off-images` | CacheFirst, 200 entries, 30 days |
| | `off-search` | NetworkFirst, 4 s timeout, 50 entries, 1 day |
| | `decoder-wasm` | CacheFirst, 2 entries (same-origin `.wasm`) |
| | `/api/*`, `/console` | NetworkOnly, never cached; excluded from the navigate fallback |

- IndexedDB is the source of truth for the UI's cache state. The service worker is a second layer for offline use and images.
- "Clear history" and "Reset everything" clear both layers (`clearDeviceCaches()` in `src/lib/store.ts`).

## Consequences

- **Good:** a repeated scan costs no request. Offline re-scans work. "Not found" is cheap. The token bucket only sees real misses.
- **Bad:** freshness rules live in two places (`cache.ts` constants and `vite.config.ts`). **Any change to product freshness must update both, in the same PR, and be noted here.** Storage is shared and can be evicted on iOS, so treat both layers as caches, never as the only copy.
- **Neutral:** user state (profile, history, compare) is not part of this cache. It lives in `localStorage` (`src/lib/store.ts`).

## Alternatives

1. **Service worker only:** rejected. It can't represent not-found or tell the UI that an answer is a saved copy, and it doesn't exist on the first load or in some private modes.
2. **IndexedDB only:** rejected. Images and offline navigation would be uncached, and responses couldn't be served before the app boots.
3. **A shared server-side cache in Blobs:** rejected. It is only needed if ADR [0001](0001-off-in-browser-secrets-in-functions.md) is superseded.

## Links

- [docs/01](../01-open-food-facts-api.md) §4, [docs/03](../03-pwa-installability.md) §5, [docs/04](../04-architecture.md) §2
- web.dev offline cookbook: https://web.dev/articles/offline-cookbook
