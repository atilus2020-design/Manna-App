# Offline patterns for a PWA (service worker caching)
Source: https://web.dev/articles/offline-cookbook
Retrieved: 2026-12-10 (read through the FireCrawl scrape tool)

Author on the page: Jake Archibald. Service workers: Chrome 40, Edge 17, Firefox 44, Safari 11.1 (per the page's support table).

## When to store
| Moment | Ideal for (as the page says) |
|---|---|
| On install, as a dependency | Static assets for this version of the site (CSS, JS, images, fonts, templates): things whose absence makes the site non-functional. The old worker keeps serving during install. |
| On install, not as a dependency | Bigger resources not needed right away. |
| On activate | Cleanup and migration, e.g. deleting old caches. |
| On user interaction | Content the user chooses to keep offline. |
| On network response | Frequently updating resources (e.g. inbox, articles); cache as they arrive. |
| Stale-while-revalidate | Frequently updating resources where the very latest is not essential (avatars). Serve cached, fetch update for next time. |
| Push / background sync | Updates delivered without the page open. |

## How to serve
- **Cache only**: static, versioned assets cached at install.
- **Network only**: non-GET requests, analytics.
- **Cache, falling back to network**: the default for offline-first.
- **Cache and network race**: small assets on slow disks.
- **Network falling back to cache**: quick fix for frequently updated content; bad on slow/intermittent connections because the user waits for the network to fail.
- **Cache then network**: show cached data, then update the page when network data arrives (two requests, page code needed).
- **Generic fallback**: an offline page or placeholder when both fail.
- "Put it together": pick a strategy per URL (host, path, method) in one fetch handler.

## Storage
- All origin storage (localStorage, IndexedDB, Cache Storage, File System Access) shares one quota; size is not specified and varies. `navigator.storage.estimate()` reports usage/quota.
- The browser may evict data under storage pressure; `navigator.storage.persist()` asks for durable storage (user permission involved).

## Manna mapping (from vite.config.ts and docs/03, opinion where marked)
| Manna resource | Strategy in code | Cookbook pattern |
|---|---|---|
| App shell (`**/*.{js,css,html,svg,png,ico,json}`) | Workbox precache | On install, as a dependency + cache only |
| zxing `.wasm` (same origin) | `CacheFirst`, `decoder-wasm`, 2 entries | Cache, falling back to network (lazy, after first use) |
| OFF product API | `StaleWhileRevalidate`, 7 days, 300 entries, plus IndexedDB cache in `src/lib/cache.ts` | Stale-while-revalidate |
| OFF images | `CacheFirst`, 30 days, 200 entries | Cache, falling back to network |
| OFF search | `NetworkFirst`, 4 s timeout, 1 day | Network falling back to cache (with a timeout, which addresses the slow-network flaw the page names) |
| `/api/*`, `/console` | excluded from caching | Network only |
- Opinion: two product caches (SW + IndexedDB) is deliberate (the IndexedDB one also stores "not found" and drives the UI's fromCache state), but any change to product freshness must update both; note that in the ADR if it changes.
