# Workbox caching strategies
Source: https://developer.chrome.com/docs/workbox/caching-strategies-overview
Source: https://developer.chrome.com/docs/workbox/modules/workbox-strategies
Retrieved: 2026-12-10 (via FireCrawl scrape; developer.chrome.com is blocked for direct fetch here)

## Cache API vs HTTP cache
- The `Cache` interface (Cache Storage) is **completely separate** from the HTTP cache. `Cache-Control` headers have **no effect** on what is stored in it.
- Core methods: `caches.open(name)`, `cache.add`/`cache.put`, `cache.match`, `cache.delete`.
- Useful request fields for routing: `url`, `method`, `mode` (`'navigate'` for HTML documents), `destination` (e.g. `'image'`, `'style'`).

## The five strategies (Workbox names)
| Strategy | Behaviour | Typical use (per the docs) |
|---|---|---|
| `CacheOnly` | Only the cache. Assets must be precached, and they don't update until the SW updates. | Your own precache step |
| `NetworkOnly` | Never touches the SW cache; fails offline. | Freshness-critical requests (docs example: `/admin/`) |
| `CacheFirst` | Cache hit -> serve, **no network**. Miss -> network, then store. | Static assets, especially **hash-versioned** (revisioned) files like `/styles/example.a8f5f1.css` |
| `NetworkFirst` | Network, then store; on failure, the cached copy. Option `networkTimeoutSeconds` falls back to cache after a timeout. | HTML or API data that should be fresh online but still work offline |
| `StaleWhileRevalidate` | Serve the cached copy at once (or the network if not cached), and **always** revalidate in the background (whatever the cached response's age). | Things that should be fairly fresh but not critical (avatars) |

Gotchas stated in the type reference:
- `NetworkFirst` and `StaleWhileRevalidate` cache **status-200 responses and opaque responses** by default. Opaque = cross-origin without CORS, whose status you can't see. Use the `cacheableResponse` plugin (`statuses: [200]`) to refuse opaque or error responses.
- `CacheFirst`, `NetworkFirst` and `StaleWhileRevalidate` throw a `WorkboxError` if the network fails **and** there is no cache match. Plan an offline fallback.

## Configuring a strategy
Every strategy takes a `cacheName`, `plugins` (e.g. `ExpirationPlugin({ maxEntries, maxAgeSeconds })`), and `fetchOptions` / `matchOptions`.
```js
import { registerRoute } from "workbox-routing";
import { CacheFirst, NetworkFirst, NetworkOnly } from "workbox-strategies";
import { ExpirationPlugin } from "workbox-expiration";
registerRoute(({ request }) => request.destination === "style", new CacheFirst());
registerRoute(({ url }) => url.pathname.startsWith("/social-timeline/"), new NetworkFirst());
registerRoute(({ url }) => url.pathname.startsWith("/admin/"), new NetworkOnly());
registerRoute(({ request }) => request.destination === "image",
  new CacheFirst({ cacheName: "image-cache", plugins: [new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 7 * 24 * 60 * 60 })] }));
```

## How Manna maps them (vite.config.ts `workbox.runtimeCaching`)
| Route | Strategy | Why |
|---|---|---|
| Same-origin `/api/*` (Netlify Functions) and `/console*` | `NetworkOnly` | Never serve cached function output or the admin console |
| `*.wasm` (zxing decoder) | `CacheFirst`, `maxEntries: 2`, 200 only | Revisioned, large, needed offline after first use |
| OFF product `/api/v*/product/` | `StaleWhileRevalidate`, 300 entries, 7 days, 200 only | Fast repeat scans; refreshes in the background |
| OFF images | `CacheFirst`, 200 entries, 30 days, `purgeOnQuotaError`, 200 only | Images rarely change; opaque responses are refused |
| OFF search | `NetworkFirst`, `networkTimeoutSeconds: 4`, 50 entries, 1 day | Fresh results online, last results offline |
| App shell | Workbox precache (`globPatterns`) + `navigateFallback: /index.html` | Offline start |

Because OFF images load with `crossorigin="anonymous"`, `statuses: [200]` keeps opaque/error responses out of the cache (see the commit "Cache only status-200 OFF image responses", security review S3).
