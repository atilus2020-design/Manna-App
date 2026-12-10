# Netlify Functions: overview, get started, API reference
Source: https://docs.netlify.com/build/functions/overview/
Source: https://docs.netlify.com/build/functions/get-started/
Source: https://docs.netlify.com/build/functions/api/
Retrieved: 2026-12-10

## Shape of a modern function
- File in the functions directory (default `netlify/functions/`): `name.mts`, `name/name.mts` or
  `name/index.mts` all create function `name`. If `items.js` and `items.ts` both exist, the JS
  one deploys and the TS one is ignored.
- Default export handler: `(req: Request, context: Context) => Response | Promise<Response>`
  (web-platform Request/Response). Types come from `@netlify/functions` (`Config`, `Context`).
- Alternative "Fetchable module" form: `export default { fetch(req, ctx) {…}, config: {…} } satisfies NetlifyFunction`.
  The same object form can add platform-event handlers (e.g. `deploySucceeded(event)`).
- `export const config: Config = { path: "/hello" }`. With a custom `path` the function is
  **only** at that path, not at `/.netlify/functions/<name>`.
- Deployed functions are **immutable per deploy**: production, branch deploys and Deploy
  Previews each run their own version (so rollback rolls functions back too).
- Local testing: Vite projects use `@netlify/vite-plugin` (emulates functions, blobs, env vars);
  otherwise Netlify CLI. (Manna examples avoid both by importing the handler and calling it with a Request.)

## Streaming
- Return a `ReadableStream` as the `Response` body. Streaming functions: **60-second execution
  limit, 20 MB response size limit**.
- Passing an upstream `res.body` straight through is supported (doc example proxies an SSE API with
  `content-type: text/event-stream`).

## Background mode
- `config.background: true` → platform sends **202** immediately, handler return value discarded,
  runs up to the background limit (15 min). (Legacy: `-background` filename suffix still works.)

## Context object
- `account.id`; `cookies.get/set/delete` (CookieStore-style options); `deploy.{context,id,published,skewProtectionToken}`;
  `geo.{city,country,subdivision,timezone,latitude,longitude,postalCode}`; `ip` (client IP);
  `params` (from `path` placeholders; use `req.url` for the query string); `requestId`;
  `server.region`; `site.{id,name,url}`.
- `user`: the Netlify user who logged in when the project is **private / team-login protected**;
  verified by Netlify before the function runs, cannot be spoofed with headers. Undefined for
  public projects and for basic password protection. Available for functions deployed on or
  after 2026-10-05; not available in local CLI.
- `waitUntil(promise)`: work after the response is sent; counts toward duration, billing and the execution limit.

## Config object (all keys)
| Key | Type | Notes |
|---|---|---|
| `background` | boolean | background mode |
| `excludedPath` | string \| string[] | paths starting with `/` carved out of `path` |
| `method` | `'GET'\|'POST'\|'PUT'\|'PATCH'\|'DELETE'\|'OPTIONS'` or array | default: all methods |
| `memory` | number (MB) \| string (`"2gb"`) | 1024–4096 MB; mutually exclusive with `vcpu`; credit-based Pro/Enterprise only |
| `path` | string \| string[] | URLPattern syntax (`/item/:sku`, `/sale/*`); mutually exclusive with `schedule` |
| `preferStatic` | boolean | run only if no static file matches |
| `rateLimit` | `{ windowLimit, windowSize, aggregateBy: 'ip'\|'domain'\|both, action?: 'rate_limit'\|'rewrite', to? }` | see rate-limiting note; needs `path` |
| `region` | airport code e.g. `'iad'` | |
| `schedule` | cron expression | no web requests; exclusive with `path`/`excludedPath` |
| `vcpu` | number 0.5–2 | exclusive with `memory` |

## Manna notes (opinion)
- Every Manna function sets `path` under `/api/...`, `method`, and (if it calls Claude/GitHub)
  `rateLimit`, and still checks the method in code (defence in depth).
- Context `user` only helps if site-level team login is enabled (plan-dependent); the console's
  own password gate remains the primary control.
- See `../examples/streaming-function.mts` for a runnable streaming handler.
