# netlify-engineer knowledge

Reference notes from the official Netlify docs plus runnable examples for Manna's Netlify owner.
All retrieved 2026-12-10. WebFetch to docs.netlify.com was blocked by the network proxy, so the
pages were read through the FireCrawl scrape tool (live or recently cached copies of the official pages).

## docs/
| File | What it is for | Retrieved |
|---|---|---|
| [docs/functions-api.md](docs/functions-api.md) | Modern `.mts` function shape, streaming (60 s, 20 MB), `Context` (incl. `user`, `waitUntil`), every `Config` key | 2026-12-10 |
| [docs/functions-limits-background-scheduled.md](docs/functions-limits-background-scheduled.md) | Default limits table (60 s sync, **30 s scheduled**, 15 min background, 6 MB / 20 MB / **256 KB** payloads), bundling, runtime, background retries, cron | 2026-12-10 |
| [docs/environment-variables-and-secrets.md](docs/environment-variables-and-secrets.md) | Scopes, deploy-context values, TOML-overrides-UI gotcha, Secrets Controller and secret scanning | 2026-12-10 |
| [docs/netlify-blobs.md](docs/netlify-blobs.md) | Stores, `set` with `onlyIfNew`/`onlyIfMatch`, consistency (60 s eventual), limits, Manna store plan | 2026-12-10 |
| [docs/rate-limiting.md](docs/rate-limiting.md) | `config.rateLimit`, 429 vs rewrite, **180 s max window**, ~10 s enforcement lag, code-only for functions, deploy-log validation | 2026-12-10 |
| [docs/netlify-toml-headers-redirects-hooks.md](docs/netlify-toml-headers-redirects-hooks.md) | File-based config and contexts, custom headers (**not applied to function responses**), redirect order, build hooks | 2026-12-10 |

All listed pages fetched successfully. One claim in the repo's `netlify.toml` comment (function
`config.path` beats redirects) was not checked against a Netlify page; flagged in the TOML note.

## examples/
| File | What it shows | Verified |
|---|---|---|
| [examples/streaming-function.mts](examples/streaming-function.mts) | Streaming `.mts` function: path/method/rateLimit config, origin/415/413/400 checks, upstream deadline, SSE → NDJSON stream, own security headers | Run with mocked fetch: all 10 checks pass; tsc clean |
| [examples/blobs-atomic-counter.mts](examples/blobs-atomic-counter.mts) | CAS counter with `getWithMetadata` + `set({onlyIfNew})`/`set({onlyIfMatch})`, retries, fail-closed; naive version shown losing updates | Run against in-memory fake: all 6 checks pass; tsc clean, incl. a check that the real `@netlify/blobs` `Store` satisfies the interface |
| [examples/netlify-security.toml](examples/netlify-security.toml) + [examples/check_netlify_toml.py](examples/check_netlify_toml.py) | CSP/HSTS/nosniff headers, `/console/*` no-store, `/api/*` 404 before SPA fallback; structural checker | Parsed with Python stdlib `tomllib`: 14/14 pass for the snippet and for the repo's `netlify.toml`; a deliberately bad file fails 9 checks |

### How the examples were verified (2026-12-10, Node v22.23.5, Python 3 stdlib, from the repo root)

```
$ node knowledge/netlify-engineer/examples/streaming-function.mts
PASS  200 + ndjson + no-store
  chunk 1 @  20 ms: {"type":"delta","text":"Scan "}
  chunk 2 @  41 ms: {"type":"delta","text":"the "}
  ...
  chunk 6 @ 124 ms: {"type":"done"}
PASS  streamed incrementally (>1 chunk)
PASS  reassembled text
PASS  ends with done
PASS  405 on GET
PASS  403 on cross-origin
PASS  415 on text/plain
PASS  413 on oversized body
PASS  400 on bad JSON
PASS  503 fail-closed without key
all checks passed

$ node knowledge/netlify-engineer/examples/blobs-atomic-counter.mts
naive:       50 concurrent increments -> stored 1  (lost 49)
cas:         50 concurrent reserves -> ok=50 stored=50 conflicts retried=240
cas + limit: 50 requests, limit 20 -> ok=20 limit_reached=30 contended=0 stored=20
cas, 0 retries: ok=1 contended=49 stored=1
all checks passed            (6 PASS lines; same result on 3 consecutive runs)

$ python3 -I knowledge/netlify-engineer/examples/check_netlify_toml.py \
    knowledge/netlify-engineer/examples/netlify-security.toml netlify.toml
== knowledge/netlify-engineer/examples/netlify-security.toml
PASS  parses as TOML
PASS  CSP object-src 'none'  (object-src 'none')
PASS  HSTS max-age >= 1 year  (max-age=63072000)
PASS  /api/* 404 precedes /* catch-all  (api@0 catch-all@1)
...
== netlify.toml
... (same 14 checks, all PASS)
all checks passed

$ python3 -I .../check_netlify_toml.py <scratchpad>/bad.toml     # catch-all first, Set-Cookie, unsafe-eval, short HSTS, GITHUB_TOKEN in [build.environment]
FAIL  no headers Netlify ignores  (/*:Set-Cookie)
FAIL  /api/* 404 precedes /* catch-all  (api@1 catch-all@0)
FAIL  no secret-looking env keys in TOML  (build.environment.GITHUB_TOKEN)
...
9 check(s) failed            (exit 1)

$ npx tsc --noEmit -p /tmp/claude-0/s/945604994895/scratchpad/netlify-engineer/tsconfig.json
(no output, exit 0)
```

Notes on verification:
- The streaming example is run by importing nothing from Netlify at runtime (the `@netlify/functions`
  import is type-only) and calling the handler with a real `Request`; the upstream API is a mocked
  `globalThis.fetch` that emits SSE events every 20 ms. No network, no keys (the env var is set to a
  non-key placeholder only for the run).
- The Blobs example uses an in-memory fake with the documented semantics (ETag changes on each
  write; failed conditions return `modified: false`; random latency to force interleaving). It was
  not run against real Netlify Blobs. The type-check found that the real `Store` types `etag` as
  `string | undefined`; the example handles that case (fail closed).
- No TOML parser exists in `node_modules`, so the checker uses Python's stdlib `tomllib` (a real
  TOML 1.0 parser) in isolated mode.
