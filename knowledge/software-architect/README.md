# software-architect knowledge

Index of reference notes and worked examples for the software-architect agent. All retrieved 2026-12-10.

## docs/ (from official sources)

| File | Purpose | Retrieved |
|---|---|---|
| docs/netlify-functions.md | Netlify Functions: limits (60 s sync, 15 min background, 6 MB buffered / 20 MB streamed payload), config (`path`, `preferStatic`, `method`, `excludedPath`), and what that means for Manna's /api functions | 2026-12-10 |
| docs/netlify-redirects-rewrites.md | Redirect/rewrite rules: first match wins, `_redirects` before netlify.toml, shadowing and `force`, proxy timeout 26 s, SPA fallback | 2026-12-10 |
| docs/netlify-toml.md | netlify.toml structure: build settings, contexts, headers (CSP), `included_files`; the file overrides UI settings; redirects and headers are not context-aware | 2026-12-10 |
| docs/offline-cookbook.md | web.dev offline cookbook strategies (cache-first, network-first, stale-while-revalidate, ...) mapped to Manna's vite.config.ts runtimeCaching | 2026-12-10 |
| docs/adr-practice.md | ADR practice from adr.github.io and Nygard's template (Title, Context, Decision, Status, Consequences; numbering; superseding) | 2026-12-10 |

## examples/

| File | Purpose | Retrieved |
|---|---|---|
| examples/README.md | How each example was verified (commands and results) | 2026-12-10 |
| examples/adr-0001-off-in-browser-secrets-in-functions.md | ADR: call Open Food Facts from the browser; Claude/GitHub only from Netlify Functions | 2026-12-10 |
| examples/data-flow-barcode-to-verdict.md | Barcode → verdict data flow with module boundaries matching src/lib | 2026-12-10 |
| examples/dependency-review-zxing-wasm.md | Dependency-review checklist applied to zxing-wasm (verdict: keep) | 2026-12-10 |

## Sources

- https://docs.netlify.com/build/functions/overview/
- https://docs.netlify.com/build/functions/configuration.md
- https://docs.netlify.com/manage/routing/redirects/overview.md
- https://docs.netlify.com/manage/routing/redirects/rewrites-proxies.md
- https://docs.netlify.com/build/configure-builds/file-based-configuration.md
- https://web.dev/articles/offline-cookbook
- https://adr.github.io/
- https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions (Nygard's template, linked from adr.github.io)
- https://registry.npmjs.org/zxing-wasm, https://github.com/Sec-ant/zxing-wasm (dependency review)

Fetch notes: the session proxy blocked direct curl to docs.netlify.com, adr.github.io, and
GitHub, so those pages (and web.dev and cognitect.com) were read through the FireCrawl scraper.
No documentation page failed to load. api.npmjs.org (download counts) returned 403 and was not
used; no download figure appears in these notes.
