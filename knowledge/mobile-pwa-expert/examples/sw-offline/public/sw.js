// Minimal hand-written service worker: cache-first for the static shell,
// network-first (falling back to cache) for /api/*.
// Patterns from MDN "Using Service Workers" and Chrome's Workbox
// "Strategies for service worker caching". In Manna the real SW is generated
// by vite-plugin-pwa/Workbox; this file shows what those strategies do.

const VERSION = "v1";
const STATIC_CACHE = `static-${VERSION}`;
const API_CACHE = `api-${VERSION}`;
const PRECACHE = ["/", "/index.html", "/style.css", "/app.js"];

self.addEventListener("install", (event) => {
  // If any precache request fails, the promise rejects and installation fails.
  event.waitUntil(caches.open(STATIC_CACHE).then((c) => c.addAll(PRECACHE)));
  // Demo only: activate at once. Manna uses registerType "prompt" instead and
  // shows an "Update available" toast, so a waiting SW never swaps code under the user.
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([STATIC_CACHE, API_CACHE]);
      for (const name of await caches.keys()) if (!keep.has(name)) await caches.delete(name);
      // Demo only: control the already-open page without a reload.
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return; // pass through
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(networkFirst(event));
  } else {
    event.respondWith(cacheFirst(event));
  }
});

async function cacheFirst(event) {
  const cache = await caches.open(STATIC_CACHE);
  // Navigations to any path fall back to the precached shell.
  const hit = (await cache.match(event.request)) ?? (event.request.mode === "navigate" ? await cache.match("/index.html") : undefined);
  if (hit) return hit;
  const res = await fetch(event.request);
  // Bodies can be read once: cache a clone, return the original.
  if (res.ok) event.waitUntil(cache.put(event.request, res.clone()));
  return res;
}

async function networkFirst(event) {
  const cache = await caches.open(API_CACHE);
  try {
    const res = await fetch(event.request);
    if (res.status === 200) event.waitUntil(cache.put(event.request, res.clone()));
    return res;
  } catch {
    const hit = await cache.match(event.request);
    if (hit) {
      // Tag the fallback so the page (and the test) can say "showing saved data".
      const headers = new Headers(hit.headers);
      headers.set("x-sw-source", "cache");
      return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers });
    }
    return new Response(JSON.stringify({ error: "offline" }), {
      status: 503,
      headers: { "content-type": "application/json", "x-sw-source": "sw-offline-fallback" },
    });
  }
}
