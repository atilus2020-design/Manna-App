# Playwright network mocking (route / fulfill)
Source: https://playwright.dev/docs/mock
Source: https://playwright.dev/docs/network
Retrieved: 2026-12-10

Read through FireCrawl (playwright.dev blocked for direct fetch).

## Mock an API
```ts
await page.route('*/**/api/v1/fruits', async route => {
  await route.fulfill({ json: [{ name: 'Strawberry', id: 21 }] });
});
await page.goto('https://demo.playwright.dev/api-mocking');   // register routes BEFORE navigating
await expect(page.getByText('Strawberry')).toBeVisible();
```
- `route.fulfill({ json })` answers without touching the network; also `{ status, body, headers, contentType, path }`.
- **Patch a real response**: `const response = await route.fetch(); ... route.fulfill({ response, json })` (not used in Manna: tests never hit live OFF).
- `route.continue({ headers, method, url })` passes on (optionally modified); `route.abort()` fails the request; `route.fallback()` hands to the next matching handler.
- `context.route()` applies to every page in the context, including popups; `page.route()` to one page.

## HAR replay
- `page.routeFromHAR(file, { url, update })`; `update: true` records, `false` replays. Matching is strict on URL and method (and POST body); most-matching headers wins; `.zip` HARs store payloads separately. CLI: `npx playwright open --save-har=x.har --save-har-glob="**/api/**" <url>`.

## WebSockets
- `page.routeWebSocket(url, ws => { ws.onMessage(...); ws.send(...) })`; `ws.connectToServer()` to proxy.

## How interception works / gotchas
- The handler runs **before** the network stack: `Cookie`, `Host`, `Accept-Encoding`, `Content-Length`, `Sec-Fetch-*` are added later, so they're not reliably visible in `request.headers()` and can't be overridden.
- **Redirects**: handler runs once for the original request. Fulfilling with a 3xx doesn't give you a second interception (Chromium/Firefox follow without calling the handler; WebKit rejects).
- **Glob patterns**: `*` = any chars except `/`; `**` = any chars including `/`; `?` matches a literal `?`; `{a,b}` alternatives; `\` escapes. **The glob must match the entire URL.** Use RegExp for complex cases.
- **Service workers hide requests from `route()`.** If network events seem missing, set `serviceWorkers: 'block'`. MSW in the browser uses its own service worker, so its requests are invisible to `page.route()`.
- Wait for a response: `const p = page.waitForResponse('**/api/x'); await click(); await p;` (no `await` before the click).

## For Manna
- The repo config already sets `serviceWorkers: 'block'` because Workbox's SW would otherwise swallow requests.
- OFF calls go browser → `world.openfoodfacts.org`; mock with `context.route(/openfoodfacts\.org\/api\/v3\/product\//, …)` fulfilling recorded fixtures from `tests/fixtures/off/`. Rate-limit tests: fulfil 429 with `Retry-After`, then assert the "Waiting politely" status.
- Serving a tiny static page without a web server: route a fake origin (`https://manna.test/`) and `fulfill({ contentType: 'text/html', body })` — see examples/01.
