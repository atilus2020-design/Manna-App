# Functions configuration, limits, background and scheduled functions
Source: https://docs.netlify.com/build/functions/configuration/
Source: https://docs.netlify.com/build/functions/background-functions/
Source: https://docs.netlify.com/build/functions/scheduled-functions/
Retrieved: 2026-12-10

## Default values (configuration page, table "Default values")
| Setting | Default | Configurable? |
|---|---|---|
| Region | `cmh` (US East, Ohio); sites created before 2023-10-04 may differ | Yes |
| Memory | 1024 MB | Yes (credit-based Pro/Enterprise): 1024–4096 MB or vCPU 0.5–2 |
| Synchronous execution limit | **60 seconds** | No |
| Scheduled execution limit | **30 seconds** | No |
| Background execution limit | **15 minutes** | No |
| Buffered request/response payload | **6 MB** (binary bodies are Base64-encoded, ~30% overhead → ~4.5 MB effective) | No |
| Streamed response payload | **20 MB** | No |
| Background request/response payload | **256 KB** | No |

Note: docs/04 lists 60 s sync/streaming and 15 min background; the **30 s scheduled** limit and
the **256 KB background payload** limit are worth adding there.

## Routing and methods
- Default URL `/.netlify/functions/<name>`; `config.path` replaces it (string, array, URLPattern).
- `excludedPath` to carve exceptions; `preferStatic: true` lets CDN files win.
- `method` restricts HTTP methods (default: all).

## Bundling and runtime
- `netlify.toml` `[functions]`: `directory`, `node_bundler` (`esbuild`; TS always uses esbuild),
  `external_node_modules`, `included_files` (globs, `!` to exclude). Per-function blocks
  `[functions.name]` or globs `[functions."api_*"]`; list values are **concatenated** across matching blocks.
- Functions only get statically referenced files; use `included_files` for anything read
  dynamically (e.g. Manna's `agents.json`).
- Node runtime = the build's Node version if it is a valid, not-soon-deprecated AWS Lambda
  runtime; otherwise fallback Node.js 24. Override with env var `AWS_LAMBDA_JS_RUNTIME`
  (e.g. `nodejs24.x`) set in UI/CLI/API, **not** in `netlify.toml`.
- Module format by extension: `.mts/.mjs` always ESM; `.cts/.cjs` always CJS; `.ts/.js` ESM only
  if nearest `package.json` has `"type": "module"` (Manna's does). ESM: no `__dirname`; use `import.meta.url`.

## Background functions
- Enable with `config.background: true` (or `[functions.name] background = true` in TOML, or the
  legacy `-background` filename suffix).
- Client gets an empty **202** immediately; function runs up to 15 min.
- **Retries on error: after 1 minute, then again 2 minutes later.** So every step must be idempotent.
- No response streaming. Results go to another destination (Manna: Blobs, polled by the UI).
- Available on credit-based plans (Free, Personal, Pro) and Enterprise.

## Scheduled functions
- `config.schedule` with cron (UTC) or extensions `@yearly @monthly @weekly @daily @hourly`
  (`@reboot` and `@annually` unsupported). Or `[functions."name"] schedule = "@hourly"` in TOML.
- Request body is JSON `{ "next_run": "<ISO-8601>" }`; no other payload/POST data.
- **30-second execution limit.** Runs only for **published** deploys (not Deploy Previews or
  branch deploys); cannot be invoked by URL; "Run now" in the UI or `netlify functions:invoke`
  locally. No streaming. Available on all plans.

## Manna notes (opinion)
- Agent jobs: background function + Blobs state + self-chaining before ~13 min (docs/05 §5);
  keep the trigger payload tiny (256 KB limit) and pass a job id, not content.
- A daily cleanup (old proposals, expired recipe cache) fits a scheduled function, but must finish in 30 s
  or hand off to a background function.
