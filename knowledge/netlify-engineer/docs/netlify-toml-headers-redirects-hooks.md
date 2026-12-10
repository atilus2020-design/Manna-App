# netlify.toml: file-based config, custom headers, redirects, build hooks
Source: https://docs.netlify.com/build/configure-builds/file-based-configuration/
Source: https://docs.netlify.com/manage/routing/headers/
Source: https://docs.netlify.com/manage/routing/redirects/overview/
Source: https://docs.netlify.com/build/configure-builds/build-hooks/
Retrieved: 2026-12-10

## File-based configuration
- `netlify.toml` normally at the repo root (or base/package directory for monorepos).
- Optional schema line for editors/agents: `"$schema" = "https://open-api.netlify.com/netlify.schema.json"`
  (ignored at build; passing the schema doesn't guarantee the build succeeds).
- Paths are absolute relative to the base directory.
- `[build]`: `base`, `publish`, `command` (runs in Bash), `environment`, `processing`.
- **Deploy contexts**: `[context.production]`, `[context.deploy-preview]`, `[context.branch-deploy]`,
  `[context.dev]`, `[context.<branchname>]` (most specific wins). If a property exists in both
  the UI and the TOML file, the TOML wins.
- **`[[redirects]]` and `[[headers]]` are not context-aware: they are global for all deploys.**
  For per-context headers, copy a different `_headers` file into the publish dir in that
  context's build command.
- `[functions]`: `directory`, `node_bundler`, `external_node_modules`, `included_files`; per
  function `[functions.name]` / glob blocks; list values concatenate.

## Custom headers
- Two ways: `_headers` file in the publish dir, or `[[headers]]` tables (`for` + `[headers.values]`).
- **Limitation: headers apply only to files Netlify serves from its own store.** Content from
  **functions, edge functions or proxies does not get them**; the function must return its own headers.
- Headers are global (not per branch/context) unless you use the `_headers` copy workaround.
- Ignored/overridden header names: `Accept-Ranges`, `Age`, `Allow`, `Alt-Svc`, `Connection`,
  `Content-Encoding`, `Content-Length`, `Content-Range`, `Date`, `Location` (use redirects),
  `Server`, `Set-Cookie` (may be overridden), `Trailer`, `Transfer-Encoding`, `Upgrade`.
- Path patterns: `*` wildcard anywhere in a segment; `:placeholder` only at the start of a
  segment; they can't share a segment. (Redirects treat wildcards differently.)
- Multi-value headers: repeat the field in `_headers`, or use a TOML multi-line string; Netlify joins them with commas.
- Basic-auth headers (`Basic-Auth = "user:pass"`) exist on Pro and Enterprise (don't commit credentials).

## Redirects and rewrites
- `_redirects` file or `[[redirects]]` tables with `from`, `to`, `status` (default **301**),
  `force` (default **false** = existing content shadows the rule), `query`, `conditions`
  (Language, Country, Role, cookie presence), `headers` (proxy only), `signed` (env var name for
  signed proxy redirects).
- **First matching rule wins, top to bottom; `_redirects` rules are processed before
  `netlify.toml` rules.** Edge functions run before redirects.
- Status `200` = rewrite (e.g. SPA fallback); `404` with a `to` serves that content with 404.
- Very large rule sets can fail the deploy; prefer splats/placeholders (≥ 10,000 rules → consider edge functions).
- `[redirects.rate_limit]` is allowed in TOML (see `rate-limiting.md`).

## Build hooks
- Created in **Project configuration > Developer settings > Continuous deployment > Build hooks**:
  a unique URL (`https://api.netlify.com/build_hooks/<id>`); `POST` triggers a build of the chosen branch.
- Query params: `trigger_branch`, `trigger_title`, `clear_cache=true`.
- Body (string) is exposed to the build as `INCOMING_HOOK_BODY`.
- The URL is effectively a credential (anyone with it can trigger builds): store it as a secret
  (opinion; the doc does not say this explicitly).

## Manna notes (opinion)
- Current `netlify.toml`: global CSP/HSTS/nosniff/Referrer/Permissions/COOP on `/*`; `sw.js` and
  manifest `no-cache`; immutable `/assets/*`; `/api/*` → `/api-404.json` 404 **before** the SPA
  `/*` 200 fallback. Validated with `../examples/check_netlify_toml.py` (all checks pass).
- The agent definition wants `/api/console/*` `no-store` + `noindex`: because of the function
  limitation above, that must be set in each console function's response, not in `[[headers]]`.
  `/console/*` (static shell) can use `[[headers]]`.
- The repo comment "functions declare their own /api/* paths via config.path, which take
  precedence over redirects" was not checked against a Netlify page in this pass; verify in a
  Deploy Preview (request a known function path and an unknown `/api/x`).
