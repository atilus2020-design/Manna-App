# Netlify Functions: what they are, limits, routing config
Source: https://docs.netlify.com/build/functions/overview/
Source: https://docs.netlify.com/build/functions/configuration.md
Retrieved: 2026-12-10 (docs.netlify.com is blocked by this session's proxy; read through the FireCrawl scrape tool)

## Model
- A function is a file of server-side code that responds to an event. For web requests it receives a standard `Request` and a Netlify `Context` and returns a `Response`. Netlify runs it in an ephemeral runtime and scales it with traffic.
- Functions are version-controlled, built and deployed **with the site**: they get Deploy Previews and instant rollbacks, and deployed functions are **immutable** (a production change does not alter the version in a branch deploy or preview).
- A function can also be written as a "Fetchable" object (`export default { fetch(req, ctx) {...}, config: {...} }`) and can subscribe to platform events (e.g. `deploySucceeded`).
- Integrates with Netlify Blobs, Caching, AI Gateway and Netlify Database. (Manna uses Blobs only; a database is out of scope by the no-other-servers rule.)

## Default limits (TypeScript tab of the configuration page)
| Setting | Default | Configurable |
|---|---|---|
| Region | `cmh` (US East, Ohio) | Yes |
| Memory | 1024 MB | Yes |
| Synchronous execution limit | **60 seconds** | No |
| Scheduled execution limit | 30 seconds | No |
| Background execution limit | **15 minutes** | No |
| Buffered request/response payload | **6 MB** (binary bodies are base64, so ~4.5 MB effective) | No |
| Streamed response payload | **20 MB** | No |
| Background request/response payload | **256 KB** | No |

## Routing (`export const config`)
- Default URL: `/.netlify/functions/<name>`. Setting `path` makes the function available **only** at that path.
- `path` may be an array and uses `URLPattern` syntax (`/item/:sku`, `/sale/*`); named groups appear on `context.params`.
- `excludedPath`: carve exceptions out of a pattern.
- **By default a function runs for any request to its paths even if a static file exists there.** `preferStatic: true` lets CDN files win.
- `method`: restrict to given HTTP methods (default: all).

## Manna notes
- The 60 s / 15 min / 256 KB numbers shape the Console: chat streams within 60 s; long jobs are background functions whose request body must stay under 256 KB, so pass a job id and keep state in Blobs.
- Principle from the agent file: logic runs in the browser unless it needs a secret or shared state; functions stay thin.
- netlify.toml comments rely on function `config.path` taking precedence over `[[redirects]]` for `/api/*`; the configuration page confirms function paths are served regardless of static files, but I did not find an explicit statement about precedence over redirect rules on the pages read. Verify on a Deploy Preview before relying on it.
