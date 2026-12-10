# 04 — Architecture: a static Netlify site plus Netlify Functions

## 1. Principles

1. **Static first.** The scanner, allergy checker, nutrition compare and chemical-risk checker run entirely in the browser, against the OFF API and bundled data. They work offline after the first visit.
2. **Functions only for secrets and shared state.** These are Claude calls (recipes, the Agent Console), GitHub writes, and anything needing Netlify Blobs.
3. **No accounts.** User data never leaves the device. The Agent Console is admin-only, behind a password gate.
4. **No secret ever reaches the browser.** Keys live in Netlify environment variables, read only inside functions.

## 2. Stack (recommendation)

| Layer | Choice | Why |
|---|---|---|
| Build | **Vite + TypeScript** | Fast, static output to `dist/`, first-class PWA plugin |
| UI | **Preact** (or plain web components) | About 4 KB, so the app loads quickly on mid-range phones |
| PWA | `vite-plugin-pwa` (Workbox) | Manifest plus a generated service worker |
| Barcode | Native `BarcodeDetector`, else the `barcode-detector` (zxing-wasm) ponyfill | Covers iOS (see [03](03-pwa-installability.md)) |
| Local data | IndexedDB via `idb-keyval` | Product cache, history, compare list, preferences |
| Functions | Netlify Functions (TypeScript, `.mts`, modern `Request`/`Response` API) | Same repo, same deploy, deploy previews |
| Server state | **Netlify Blobs** (`@netlify/blobs`) | Agent job state, recipe cache, rate-limit counters |
| LLM | Claude Messages API via `@anthropic-ai/sdk`, called **only** from functions | Key stays on the server |
| Tests | Vitest, Playwright, axe-core, Lighthouse CI | See [06](06-testing-and-accessibility.md) |

## 3. Repository layout

```
/
├─ index.html, src/            # PWA source (Vite)
│  ├─ features/scan, allergy, compare, risk, alternatives
│  ├─ lib/off-client.ts        # OFF fetch + cache + token bucket (see 01)
│  ├─ lib/scoring.ts           # pure functions, heavily unit-tested (see 02)
│  ├─ data/chemical-risk.json  # generated at build
│  ├─ data/chemical-overrides.json   # hand-curated, cited
│  └─ console/                 # Agent Console UI (lazy-loaded route /console)
├─ public/                     # icons, manifest, robots.txt
├─ netlify/functions/
│  ├─ recipe.mts               # POST /api/recipe        (sync, ≤60 s)
│  ├─ console-login.mts        # POST /api/console/login
│  ├─ agents.mts               # GET  /api/console/agents
│  ├─ chat.mts                 # POST /api/console/chat  (streaming, ≤60 s)
│  ├─ proposals.mts            # GET  /api/console/proposals[/:id], POST …/:id/reject
│  ├─ approve.mts              # POST /api/console/proposals/:id/approve → GitHub commit
│  ├─ _lib/                    # auth, models, tools, allow-list, GitHub client, console Blobs store
│  └─ (agent-job.mts, job-status.mts: long-job path, not built yet — see 05 §5)
├─ scripts/build-risk-table.mjs  # pulls OFF additives taxonomy (with a real User-Agent)
├─ scripts/build-agents-index.mjs # parses .claude/agents/*.md → agents.json
├─ scripts/hash-console-password.mjs # `npm run console:hash` → CONSOLE_PASSWORD_HASH value
├─ .claude/agents/*.md         # the agent team (frontmatter: name, description, model, tools)
├─ docs/                       # this folder
└─ netlify.toml
```

## 4. `netlify.toml` (starting point)

```toml
[build]
  command   = "node scripts/build-risk-table.mjs && node scripts/build-agents-index.mjs && npm run build && npm run check:secrets"
  publish   = "dist"
  functions = "netlify/functions"

[functions]
  node_bundler   = "esbuild"
  # agents.json is imported by the console functions, so esbuild inlines it; no included_files needed.

[[headers]]
  for = "/*"
  [headers.values]
    Content-Security-Policy = "default-src 'self'; img-src 'self' https://images.openfoodfacts.org https://static.openfoodfacts.org data: blob:; connect-src 'self' https://world.openfoodfacts.org https://world.openfoodfacts.net; media-src 'self' blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'"
    Referrer-Policy = "strict-origin-when-cross-origin"
    Permissions-Policy = "camera=(self), microphone=(), geolocation=()"
    X-Content-Type-Options = "nosniff"

[[headers]]
  for = "/sw.js"
  [headers.values]
    Cache-Control = "no-cache"

[[headers]]
  for = "/console/*"
  [headers.values]
    X-Robots-Tag = "noindex"
    Cache-Control = "no-store"
```

## 5. Netlify facts that shape the design (verified in Netlify docs, Dec 2026)

| Fact | Value | Source |
|---|---|---|
| Synchronous function execution limit | **60 s**, not configurable | [Functions configuration](https://docs.netlify.com/build/functions/configuration/) |
| Streaming responses | Return a `ReadableStream` body. **60 s** execution limit, **20 MB** response limit. | [Functions API](https://docs.netlify.com/build/functions/api/) |
| Background functions | `config.background = true` (or a `-background` filename). The client gets **202** immediately and the function runs up to **15 min**. On error it retries after 1 min, then 2 min. **No streaming**, and the return value is discarded. | [Background Functions](https://docs.netlify.com/build/functions/background-functions/) |
| `context.waitUntil()` | Lets work continue after the response, still within the execution limit | Functions API |
| Built-in rate limiting | `config.rateLimit = { windowLimit, windowSize, aggregateBy: ['ip','domain'], action: 'rate_limit' }` | Functions API |
| Blobs | Site-scoped key/value stores, encrypted at rest. **Eventually consistent by default**: updates reach all edges within 60 s. Opt into `consistency: "strong"` per store or per read. Last write wins, with no locking. | [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/) |
| Env vars in functions | `process.env.X` / `Netlify.env.get('X')`. Never use a `VITE_` prefix for secrets, because Vite inlines those into the client bundle. | [Env vars & functions](https://docs.netlify.com/build/functions/environment-variables/) |
| `context.user` | Set when the site uses Netlify team-login protection | Functions API |

Consequences:
- Agent **chat** is a streaming function and fits in 60 s per turn.
- **Multi-step agent jobs** that read files, plan and draft code run as **background functions**. They write progress to Blobs (strong consistency), and the UI polls (see [05](05-agent-console.md)).
- Anything read right after a write (job status, proposals) uses `getStore({ name, consistency: "strong" })`.

## 6. Environment variables

| Name | Used by | Notes |
|---|---|---|
| `ANTHROPIC_API_KEY` | recipe, chat, agent-job | Mark as secret in the Netlify UI. Scope it to **Functions** only. |
| `GITHUB_TOKEN` | approve, chat tools (read), proposals | Fine-grained PAT, one repo, Contents: read and write, **no Workflows** (see [05](05-agent-console.md)). Secret, Functions scope, Production only. |
| `GITHUB_REPO` | approve, chat, agents | `owner/name`, e.g. `atilus2020-design/Manna-App` |
| `GITHUB_BRANCH` | approve, chat | Default `main` (or `agent-changes` if PR flow is chosen) |
| `CONSOLE_PASSWORD_HASH` | console-login, approve (step-up), all console functions (503 if missing) | `scrypt$N$r$p$saltB64$hashB64` (N=2^17, r=8, p=1) from `npm run console:hash`; the plaintext password is never stored. Missing, malformed or weaker parameters → every console endpoint returns 503. Secret, Functions scope. |
| `CONSOLE_SESSION_SECRET` | all console functions | 32+ random characters; HMAC key for session cookies and CSRF tokens. Sessions are stateless, so rotating it revokes every session at once. Secret, Functions scope. |
| `CONSOLE_DAILY_CALL_LIMIT` | chat | Max Claude calls per UTC day from the console (every loop step counts), default 200, clamped to [1, 2000]. Not secret. |
| `OFF_USER_AGENT` | build scripts, any server OFF call | `Manna/1.0 (contact@…)` |
| `RECIPE_DAILY_LIMIT` | recipe | Max Claude calls (cache misses) per day, default 300. Not secret. |

## 7. Request flows

**Scan (no server involved).** Camera → `BarcodeDetector`/zxing → `offClient.getProduct(code)`. That checks IndexedDB, then the token bucket, then `fetch` to OFF → `scoring.ts` computes the allergy verdict, nutrition and risk → render. Calling from the browser spreads load across users' IPs, which matches OFF's per-user rate limits.

**Healthier recipe.** The client sends `POST /api/recipe {code, allergens}`; it never sends product text. The function:
1. rate-limits (10/min per IP) and checks the origin;
2. looks up the Blobs `recipes` key `sha256(promptVersion|model|code|allergens)` (30-day TTL) and returns it on a hit, after re-checking it;
3. on a miss, fetches the product from OFF itself (with a real User-Agent), atomically reserves one call from the daily limit (fails closed), calls Claude with structured output, sanitises the result, rejects it if it mentions any of the user's allergens, then caches and returns it.

Production uses a site-wide store; Deploy Previews use a per-deploy store and should have no Claude key.

**Agent Console.** See [05](05-agent-console.md).

## 8. Deploys

- Connect the GitHub repo in Netlify. Then **every push to `main` triggers a production deploy**, and every PR gets a Deploy Preview.
- That is why approving an agent change, which commits to `main`, "triggers a Netlify redeploy" with no extra call.
- An optional **build hook** URL (kept as a secret) can force a rebuild without a commit.
- Rollback: Netlify keeps immutable deploys and can roll back instantly in the UI, and `git revert` covers the code.
