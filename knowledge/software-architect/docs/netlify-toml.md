# netlify.toml (file-based configuration)
Source: https://docs.netlify.com/build/configure-builds/file-based-configuration.md
Retrieved: 2026-12-10 (read through the FireCrawl scrape tool; docs.netlify.com is blocked by this session's proxy)

## Precedence and scope
- **Settings in `netlify.toml` override the same settings in the Netlify UI.**
- Normally at the repo root; elsewhere needs a base or package directory setting.
- Not comprehensive: some settings exist only in the UI, CLI or API.
- Paths are absolute relative to the base directory (default `/`).
- Optional `"$schema" = "https://open-api.netlify.com/netlify.schema.json"` enables editor validation; Netlify ignores the key at build.

## `[build]`
Keys: `base`, `publish`, `command` (runs in Bash), `environment` (build env vars), `processing`. Context-aware: `[context.production]`, `[context.deploy-preview]`, `[context.branch-deploy]`, `[context.dev]` override the base `[build]`. **`[[redirects]]` and `[[headers]]` are not context-aware** (headers are global for all builds unless you use the documented workaround).

## Environment variables
The page recommends declaring env vars in the **Netlify UI**, not in `netlify.toml`, to keep sensitive values out of the repo and to get scopes, audit log and CLI/API access.

## `[functions]`
- `directory` (default `netlify/functions` under the base directory).
- `node_bundler`: `esbuild` (TypeScript functions always use esbuild) or `zisi`.
- `external_node_modules`: modules copied as-is (esbuild only), e.g. native add-ons.
- `included_files`: extra files to put in the bundle (globs, `!` to exclude). Needed when a function reads a file dynamically (e.g. `agents.json`).
- Per-function blocks `[functions."api_*"]` or `[functions.name]`; values from matching blocks are **concatenated**.

## `[[headers]]`
`for = "/*"` plus `[headers.values]`; multi-value headers as multi-line strings.

## Manna notes
- Manna's `netlify.toml` sets `publish = "dist"`, `functions = "netlify/functions"`, `node_bundler = "esbuild"`, `NODE_VERSION = "22"`, global security headers (CSP `connect-src 'self'` + OFF hosts only) and the two redirect rules. The CSP is what technically stops the browser from calling Claude or GitHub directly: keep it that way.
- `included_files` is **not** needed for `agents.json`: the console functions `import` it, so esbuild inlines it at bundle time (docs/05 §1, comment in `netlify.toml`). `scripts/build-agents-index.mjs` must therefore run in the build command before Netlify bundles functions. `included_files` would only be needed if a function read a file at runtime (for example with `fs.readFile`). (Corrected 2026-12-10; an earlier version of this note said it was needed.)
- Secrets (`ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, ...) stay in the UI with Functions scope, never in this file.
