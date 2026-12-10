# Manna ops runbook

Owner: `netlify-engineer`. Manna is a static Vite build (`dist/`) plus Netlify Functions. There are no other servers. Changes to env vars, headers or CSP need a `security-expert` review.

## 1. Deploy

- **Production:** push or merge to `main`. Netlify runs `node scripts/build-risk-table.mjs && npm run build` (see `netlify.toml`) on Node 22 and publishes `dist/`. Functions in `netlify/functions/` deploy in the same atomic deploy.
- **Deploy Preview:** open a PR. Netlify posts a preview URL on the PR. Check scan, allergy, compare and "healthier version" flows there before merging.
- **Build failures:** the deploy stays on the previous version, so users are not affected. Read the build log in Netlify → Deploys. `build-risk-table.mjs` calls OFF; if OFF is down, see §6.
- **Force a rebuild without a commit:** Netlify → Deploys → Trigger deploy → "Clear cache and deploy site" (or the secret build hook, if configured).

## 2. Environment variables

Set in Netlify → Site configuration → Environment variables. Never use a `VITE_` prefix for a secret: Vite inlines `VITE_*` values into the browser bundle.

| Name | Secret | Scope | Used by | Notes |
|---|---|---|---|---|
| `ANTHROPIC_API_KEY` | **Yes** (mark "Contains secret values") | **Functions** only | `recipe` (later `chat`, `agent-job`) | If unset, `/api/recipe` returns 503 `recipe_unavailable` and the app shows offline swap cards. |
| `RECIPE_DAILY_LIMIT` | No | Functions | `recipe` | Max Claude calls per UTC day (cache misses only). Default 300. Approximate (see §8). |
| `OFF_USER_AGENT` | No | Builds (and Functions if a function ever calls OFF) | `scripts/build-risk-table.mjs` | `Manna/1.0 (contact address)`. OFF requires a real User-Agent. |

Console-only variables (`GITHUB_TOKEN`, `GITHUB_REPO`, `GITHUB_BRANCH`, `CONSOLE_PASSWORD_HASH`, `SESSION_SECRET`, `JOB_RUNNER_SECRET`) are added with the Agent Console; see `docs/04-architecture.md` §6.

Deploy Previews get the same Functions-scoped secrets by default. If you want previews to never spend Claude credits, set `ANTHROPIC_API_KEY` only for the **Production** deploy context.

## 3. Rollback

1. **Instant:** Netlify → Deploys → pick the last good deploy → **Publish deploy**. Takes seconds; functions roll back with it. Note that auto-publishing is locked until you click "Start auto publishing" again.
2. **Code:** `git revert <bad-sha>` on a branch, open a PR, check the Deploy Preview, merge. Then re-enable auto publishing.
3. Blobs data (recipe cache) is not versioned with deploys. If a bad recipe was cached, delete the key (§7) or the whole `recipes` store.

## 4. Rotate keys

**Anthropic API key** (on schedule, or immediately if exposure is suspected):
1. Create a new key in the Claude Console (scoped to the Manna workspace, with a spend limit).
2. Netlify → Environment variables → `ANTHROPIC_API_KEY` → edit the value (keep secret + Functions scope).
3. Trigger a redeploy (env changes apply to new deploys only).
4. Smoke-test "Make a healthier version at home" on production.
5. Revoke the old key in the Claude Console. Check its usage graph for anything unexpected.

If a key leaked into a commit or log: revoke first, then rotate, then purge history and tell `security-expert`.

## 5. Recipe function quick facts

- `POST /api/recipe`, synchronous function (60 s limit; the Claude call times out at 45 s with no SDK retries).
- Netlify rate limit: 10 requests per 60 s per IP and domain → 429 before the function runs.
- Same-origin only (Origin / `Sec-Fetch-Site`), body ≤ 8 KB.
- Cache: Blobs store `recipes` (strong consistency), key `r/<sha256(category|sorted allergens)>`. Daily counter: `_usage/YYYY-MM-DD`.
- Status codes: 200, 400, 403, 405, 413, 415, 429, 502 (`recipe_refused`, `recipe_truncated`, `recipe_failed`), 503 (`recipe_unavailable`). On any non-200 the client shows the static swap cards from `src/data/swap-cards.json`.
- Logs never contain the request body, the recipe or the key: only short status lines.

## 6. Incident: OFF ban or 503 storm

Symptoms: scans fail with `rate_limited`/`server` errors, or the build fails in `build-risk-table.mjs`.

1. Check https://status.openfoodfacts.org and OFF's Slack/forum for outages.
2. **Our side first:** confirm the client token bucket is in place (`src/lib/off-client.ts`) and that a recent deploy did not add a retry loop or remove caching. Roll back (§3) if it did.
3. **429 / ban:** OFF limits per IP and per User-Agent. Make sure `OFF_USER_AGENT` is set with a working contact address. Contact OFF (contact@openfoodfacts.org) with the app name and UA; do not rotate UAs to evade a ban.
4. **503 storm (OFF down):** the app keeps working for cached products (IndexedDB). No action beyond monitoring. Do not add a server-side proxy; it would concentrate all traffic on one IP.
5. **Build blocked:** `build-risk-table.mjs` should fall back to the last committed `src/data/chemical-risk.json`. If it doesn't, publish the last good deploy (§3) and fix the script on a branch.

## 7. Inspect or clear the recipe cache

With the Netlify CLI (`npm i -g netlify-cli`, `netlify login`, `netlify link`):

```sh
netlify blobs:list recipes
netlify blobs:delete recipes r/<hash>
```

## 8. Known limits

- The daily ceiling uses a Blobs read-then-write counter. Blobs is last-write-wins with no atomic increment, so concurrent misses can overshoot slightly. The real hard stop is the spend limit on the Anthropic workspace; keep one set.
- Netlify rate limits are per edge node and approximate.

## 9. Test the recipe function locally

The Netlify CLI is not installed in this repo's dev container; install it on your machine.

```sh
npm i -g netlify-cli
netlify link                         # once, pick the Manna site
# Either pull env vars from the linked site...
netlify dev                          # serves Vite + functions on http://localhost:8888
# ...or provide your own key for this shell only (never commit it, never put it in .env files that are tracked):
ANTHROPIC_API_KEY=... netlify dev
```

Call it with an Origin header that matches the dev server, or the same-origin check returns 403:

```sh
curl -i http://localhost:8888/api/recipe \
  -H 'content-type: application/json' \
  -H 'origin: http://localhost:8888' \
  -d '{"productName":"Choco cereal","category":"en:breakfast-cereals","nutrientLevels":{"sugars":"high"},"allergens":["milk"]}'
```

`netlify dev` emulates Blobs locally (data under `.netlify/`), so the second identical call should return `"cached": true`. Unit tests mock Claude and Blobs: `npx vitest run tests/recipe-fn.test.ts`.
