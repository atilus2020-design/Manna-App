# 04 — Architecture: a static Netlify site plus Netlify Functions

## 1. Principles

1. **Static first.** The scanner, allergy checker, nutrition compare and chemical-risk checker run entirely in the browser, against the OFF API and bundled data. They work offline after the first visit.
2. **Functions only for secrets and shared state.** These are Claude calls (recipes, the Agent Console), GitHub writes, and anything needing Netlify Blobs.
3. **Accounts only for server features** ([ADR 0005](adr/0005-supabase-auth-and-roles.md), designed, not built). Scanning, allergy, compare and history need no account, and that data never leaves the device. Sign-in (email/password or Google) uses Supabase Auth. Every Netlify Function verifies the access token and the user's role on every request. The Agent Console is for the `super_admin` role only. Until ADR 0005 ships, the console is behind the password gate in [05](05-agent-console.md) §6.
4. **No secret ever reaches the browser.** Keys live in Netlify environment variables, read only inside functions. Supabase is used with the project URL and the **publishable** key only; no Supabase secret or `service_role` key exists anywhere.

## 2. Stack (recommendation)

| Layer | Choice | Why |
|---|---|---|
| Build | **Vite + TypeScript** | Fast, static output to `dist/`, first-class PWA plugin |
| UI | **Preact** (or plain web components) | About 4 KB, so the app loads quickly on mid-range phones |
| PWA | `vite-plugin-pwa` (Workbox) | Manifest plus a generated service worker |
| Barcode | Native `BarcodeDetector`, else the `barcode-detector` (zxing-wasm) ponyfill | Covers iOS (see [03](03-pwa-installability.md)) |
| Local data | **IndexedDB** via `idb-keyval` (`src/lib/cache.ts`, database `manna-off-cache`) for the OFF cache only: products, "not found" answers, alternatives searches. **`localStorage`** (`src/lib/store.ts`, keys `manna.*.v1`, in-memory fallback in private mode) for the allergy profile, diet, history (max 60), compare list (max 4) and UI flags | Cache is rebuildable; user state is small and synchronous. Nothing leaves the device. |
| Functions | Netlify Functions (TypeScript, `.mts`, modern `Request`/`Response` API) | Same repo, same deploy, deploy previews |
| Server state | **Netlify Blobs** (`@netlify/blobs`) | Agent job state, recipe cache, rate-limit counters |
| LLM | Claude Messages API via `@anthropic-ai/sdk`, called **only** from functions | Key stays on the server |
| Auth (planned, ADR 0005) | **Supabase Auth** via `@supabase/supabase-js` (browser, PKCE); `jose` JWKS verification in functions; `public.profiles.role` with RLS | Managed service, no server of ours; publishable key only |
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
│  │  └─ supabase-auth.mts     # (planned, ADR 0005) requireRole(): JWT via JWKS + fresh role from profiles
│  └─ (agent-job.mts, job-status.mts: long-job path, not built yet — see 05 §5)
├─ scripts/build-risk-table.mjs  # pulls OFF additives taxonomy (with a real User-Agent)
├─ scripts/build-agents-index.mjs # parses .claude/agents/*.md → agents.json
├─ scripts/hash-console-password.mjs # `npm run console:hash` → CONSOLE_PASSWORD_HASH value
├─ supabase/migrations-draft/  # (ADR 0005) profiles + RLS + role guard; moves to supabase/migrations/ at build
├─ .claude/agents/*.md         # the agent team (frontmatter: name, description, model, tools)
├─ docs/                       # this folder
└─ netlify.toml
```

## 4. `netlify.toml`

**The repo's `/netlify.toml` is canonical.** This section summarises it; if the two ever differ, the file wins and this section must be updated (owner: `netlify-engineer`, header changes reviewed by `security-expert`).

What it contains (as of 2026-12-10):
- `[build]`: `command = "node scripts/build-risk-table.mjs && node scripts/build-agents-index.mjs && npm run build && npm run check:secrets"`, `publish = "dist"`, `functions = "netlify/functions"`; `NODE_VERSION = "22"`.
- `[functions]`: `node_bundler = "esbuild"`. `agents.json` is imported by the console functions, so esbuild inlines it; no `included_files` needed.
- `[[headers]]` for `/*`: CSP (below), `Referrer-Policy`, `Permissions-Policy`, `X-Content-Type-Options`, `Strict-Transport-Security`, `Cross-Origin-Opener-Policy`. Further blocks: `/sw.js` and `/manifest.webmanifest` `no-cache`; `/assets/*` immutable; `/console` and `/console/*` `noindex, nofollow` + `no-store`.
- `[[redirects]]`: `/api/*` → `/api-404.json` (404), then `/*` → `/index.html` (200, last). Functions claim their own `/api/...` paths with `config.path`; that this takes precedence over the 404 rule is still to be confirmed on a Deploy Preview.

The current Content-Security-Policy, quoted exactly from `netlify.toml`:

```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' https://images.openfoodfacts.org https://static.openfoodfacts.org data: blob:; connect-src 'self' https://world.openfoodfacts.org https://images.openfoodfacts.org https://static.openfoodfacts.org; worker-src 'self'; manifest-src 'self'; media-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
```

- `connect-src` lists only `'self'` and the OFF production hosts. This is what stops the browser from calling Claude or GitHub directly (ADR [0001](adr/0001-off-in-browser-secrets-in-functions.md)).
- **Planned (ADR 0005):** add the Supabase project origin `https://<project-ref>.supabase.co` to `connect-src`. Google sign-in is a top-level navigation (to Supabase, then Google, then back), so it needs no CSP entry; `form-action 'self'` is unaffected.
- **The OFF staging host `world.openfoodfacts.net` is not in the CSP**, so staging (docs/01 §4.7) works only under `vite dev`, which doesn't apply Netlify headers. Deploy Previews and production can reach only the production OFF host.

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
| `ANTHROPIC_API_KEY` | recipe, chat | Secret, **Functions** scope, **Production only**. Put a monthly spend limit on its Anthropic workspace: the daily caps count calls, not tokens, so that limit is the only dollar ceiling. |
| `GITHUB_TOKEN` | approve, chat (read tools and `propose_change` base SHA) | Fine-grained PAT (`github_pat_…`; any other token type is refused in code), one repo, Contents: read and write, **no Workflows**, expiry ≤ 90 days (see [05](05-agent-console.md)). Secret, Functions scope, Production only. |
| `GITHUB_REPO` | approve, chat, agents | `owner/name`, e.g. `atilus2020-design/Manna-App` |
| `GITHUB_BRANCH` | approve, chat | Default `main` (or `agent-changes` if PR flow is chosen) |
| `CONSOLE_PASSWORD_HASH` | console-login, approve (step-up), all console functions (503 if missing) | `scrypt$N$r$p$saltB64$hashB64` (N=2^17, r=8, p=1) from `npm run console:hash`; the plaintext password is never stored. Missing, malformed or weaker parameters → every console endpoint returns 503. Secret, Functions scope, Production only. |
| `CONSOLE_SESSION_SECRET` | all console functions (**retired by ADR 0005** once the Supabase guard ships) | 32+ random characters; HMAC key for session cookies and CSRF tokens. Sessions are stateless, so rotating it revokes every session at once. Secret, Functions scope, Production only. |
| `CONSOLE_DAILY_CALL_LIMIT` | chat | Max Claude calls per UTC day from the console (every loop step counts), default 200, clamped to [1, 2000]. Not secret. |
| `OFF_USER_AGENT` | build scripts, any server OFF call | `Manna/1.0 (contact@…)` |
| `RECIPE_DAILY_LIMIT` | recipe | Max Claude calls (cache misses) per UTC day, default 300, clamped to [1, 5000]. Not secret. |
| `RECIPE_OFF_DAILY_LIMIT` | recipe | Max server-side Open Food Facts lookups (cache misses, found or not) per UTC day, default 1000, clamped to [1, 10000]. Stops a script from using our IPs and User-Agent to flood OFF. Not secret. |
| `SUPABASE_URL` | every function (planned, ADR 0005) | `https://<project-ref>.supabase.co`. **Not secret.** Used for the JWKS, the issuer check and the role lookup. |
| `SUPABASE_PUBLISHABLE_KEY` | every function (planned) | `sb_publishable_…`. **Not secret** (it is in the browser bundle too). Sent as `apikey` on the role lookup. **Never** set a `sb_secret_…` or `service_role` key anywhere. |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | browser bundle (planned) | The same two public values for supabase-js. The `VITE_` prefix is correct here only because they are public. |
| `CONTEXT` | console, GitHub, recipe/console stores | **Set by Netlify; never set it yourself.** The console and GitHub access are switched off in code unless it is `production` (or `dev` under `netlify dev`), so a secret mis-scoped to "All contexts" still can't enable them on a Deploy Preview. Production uses the site-wide Blobs stores; other contexts use per-deploy stores. |

## 7. Request flows

**Scan (no server involved).** Camera → `BarcodeDetector`/zxing → `offClient.getProduct(code)`. That checks IndexedDB, then the token bucket, then `fetch` to OFF → `scoring.ts` computes the allergy verdict, nutrition and risk → render. Calling from the browser spreads load across users' IPs, which matches OFF's per-user rate limits.

**Healthier recipe.** The client sends `POST /api/recipe {code, allergens}`; it never sends product text. The function:
1. rate-limits (10/min per IP) and checks the origin;
2. looks up the Blobs `recipes` key `sha256(promptVersion|model|code|allergens)` (30-day TTL) and returns it on a hit, after re-checking it;
3. on a miss, reserves one unit of the daily OFF lookup cap (`RECIPE_OFF_DAILY_LIMIT`, fails closed), fetches the product from OFF itself (with a real User-Agent), atomically reserves one call from the daily limit (fails closed), calls Claude with structured output, sanitises the result, rejects it if it mentions any of the user's allergens, then caches and returns it.

Production uses a site-wide store; Deploy Previews use a per-deploy store and should have no Claude key.

**Agent Console.** See [05](05-agent-console.md).

## 8. Deploys

- Connect the GitHub repo in Netlify. Then **every push to `main` triggers a production deploy**, and every PR gets a Deploy Preview.
- That is why approving an agent change, which commits to `main`, "triggers a Netlify redeploy" with no extra call.
- An optional **build hook** URL (kept as a secret) can force a rebuild without a commit.
- Rollback: Netlify keeps immutable deploys and can roll back instantly in the UI, and `git revert` covers the code.
