# Netlify redirects, rewrites and proxies
Source: https://docs.netlify.com/manage/routing/redirects/overview.md
Source: https://docs.netlify.com/manage/routing/redirects/rewrites-proxies.md
Retrieved: 2026-12-10 (read through the FireCrawl scrape tool; docs.netlify.com is blocked by this session's proxy)

## Where rules live
- A `_redirects` file in the publish directory, or `[[redirects]]` tables in `netlify.toml`.
- **Processing order: first match wins, top to bottom. `_redirects` rules are processed before `netlify.toml` rules.** Edge functions run before redirects.
- Very large rule sets (10,000+) can fail the deploy; use splats/placeholders.

## `[[redirects]]` keys
`from` (case-sensitive path), `to`, `status` (default **301**), `force` (default **false**), `query`, `conditions` (Country, Language, Role, cookie), `headers` (sent on proxy requests), `signed` (env var name for JWS-signed proxies).

## Rewrites (status 200)
- A 200 rule is a rewrite: the address bar keeps the URL while Netlify serves another location.
- SPA rule: `from = "/*"`, `to = "/index.html"`, `status = 200`, typically the **last** rule.
- **Shadowing:** by default a rule does not override a file that exists (so `/*` → `/index.html` still serves real files). `force = true` (or `!` in `_redirects`) overrides existing files.
- Proxy to another service: `/api/*  https://api.example.com/:splat  200`. Responses can be CDN-cached if the API sends ETag / Last-Modified.

## Limits of rewrites and proxies
- **Proxy rewrite requests time out after 26 seconds.**
- Internal rewrites limited to one hop between Netlify sites; none across teams.
- Paths handled by proxies or functions may not redirect HTTP → HTTPS as expected.
- Custom `headers` apply to the proxied request, not the response.
- Signed proxy redirects send an HS256 JWS in `x-nf-sign`; the env var scope must include Runtime.

## Manna notes
- Current `netlify.toml`: `/api/*` → `/api-404.json` (404) then `/*` → `/index.html` (200). Order matters; keep the SPA rule last.
- If the OFF CORS check (docs/01) ever fails, a plain proxy redirect to OFF would be the smallest change, but it would put every user behind Netlify's IPs against OFF's per-IP limit (15 product reads/min) and add the 26 s proxy timeout. That trade-off needs an ADR; docs/01 already prefers a caching function over a bare proxy.
