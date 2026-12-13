# Manna ops runbook

Owner: `netlify-engineer`. Manna is a static Vite build (`dist/`) plus Netlify Functions. There are no other servers. Changes to env vars, headers or CSP need a `security-expert` review.

## 1. Deploy

- **Production:** push or merge to `main`. Netlify runs `node scripts/build-risk-table.mjs && node scripts/build-agents-index.mjs && npm run build && npm run check:secrets` (see `netlify.toml`) on Node 22 and publishes `dist/`. Functions in `netlify/functions/` deploy in the same atomic deploy.
- **Secret scan:** `npm run check:secrets` greps `dist/` for `sk-ant-`, `github_pat_`, `gh[pousr]_` tokens and private-key headers and fails the deploy on a match. If it fails, do not "fix" the pattern: find which source put a secret in the bundle, remove it, and rotate that secret (§4).
- **Deploy Preview:** open a PR. Netlify posts a preview URL on the PR. Check scan, allergy, compare and "healthier version" flows there before merging.
- **Build failures:** the deploy stays on the previous version, so users are not affected. Read the build log in Netlify → Deploys. `build-risk-table.mjs` calls OFF; if OFF is down, see §6.
- **Force a rebuild without a commit:** Netlify → Deploys → Trigger deploy → "Clear cache and deploy site" (or the secret build hook, if configured).

## 2. Environment variables

Set in Netlify → Site configuration → Environment variables. Never use a `VITE_` prefix for a secret: Vite inlines `VITE_*` values into the browser bundle.

| Name | Secret | Scope | Used by | Notes |
|---|---|---|---|---|
| `ANTHROPIC_API_KEY` | **Yes** (mark "Contains secret values") | **Functions** only, **Production deploy context only** | `recipe`, `chat` | If unset, `/api/recipe` returns 503 `recipe_unavailable` and the app shows offline swap cards. |
| `RECIPE_DAILY_LIMIT` | No | Functions | `recipe` | Max Claude calls per UTC day (cache misses only). Default 300, clamped to [1, 5000]. Atomic (see §8). |
| `RECIPE_OFF_DAILY_LIMIT` | No | Functions | `recipe` | Max server-side OFF lookups per UTC day (cache misses, found or not). Default 1000, clamped to [1, 10000]. Atomic, fails closed. |
| `OFF_USER_AGENT` | No | Builds and Functions | `scripts/build-risk-table.mjs`, `recipe` (server-side OFF fetch) | `Manna/1.0 (contact address)`. OFF requires a real User-Agent. |

Agent Console variables (all **Functions** scope; the secret ones **Production deploy context only**, like the Anthropic key):

| Name | Secret | Used by | Notes |
|---|---|---|---|
| `CONSOLE_PASSWORD_HASH` | **Yes** | `console-login`, `approve` (step-up), all console functions | `scrypt$131072$8$1$<salt>$<hash>` printed by `npm run console:hash` (asks for the password twice without echo; or pipe it on stdin). Only the hash is stored; use a long random passphrase (≥ 12 chars). If missing, malformed or weaker than N=2^17, r=8, every console endpoint returns 503 `console_disabled`. |
| `CONSOLE_SESSION_SECRET` | **Yes** | all console functions | ≥ 32 random chars (`openssl rand -base64 48`), unrelated to the password. Sessions are stateless: **rotating it revokes every console session immediately.** |
| `GITHUB_TOKEN` | **Yes** | `approve`, `chat` read tools, `propose_change` | Fine-grained PAT: this repo only, Contents read/write, **no Workflows**, expiry ≤ 90 days. Must start with `github_pat_`; any other token type disables GitHub access. |
| `GITHUB_REPO` | No | console | `owner/name`. |
| `GITHUB_BRANCH` | No | console | Default `main`. |
| `CONSOLE_DAILY_CALL_LIMIT` | No | `chat` | Claude calls per UTC day from the console, default 200, max 2000. Fails closed. |

The console and GitHub access only switch on when Netlify's `CONTEXT` is `production` (or `dev` under `netlify dev`). That is a second barrier, not a replacement for scoping the secrets to Production: a Deploy Preview runs PR-controlled function code and must never receive them. Before the first deploy, also set a **monthly spend limit** on the Anthropic workspace (the daily caps count calls, not tokens) and set the fork-PR Deploy Preview policy to "Require approval".

`JOB_RUNNER_SECRET` is only needed once the background-job path (docs/05 §5) is built; it is not used yet.

Supabase variables (planned, [ADR 0005](../adr/0005-supabase-auth-and-roles.md); set them when the auth build starts, per §11):

| Name | Secret | Scope | Used by | Notes |
|---|---|---|---|---|
| `SUPABASE_URL` | No | Functions | every function (`requireRole`) | `https://<project-ref>.supabase.co` of the **production** project. Previews get the **dev** project's URL. |
| `SUPABASE_PUBLISHABLE_KEY` | No | Functions | every function | `sb_publishable_…`. Public by design. |
| `VITE_SUPABASE_URL` | No | Builds | browser bundle | Same value as `SUPABASE_URL` for that context. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | No | Builds | browser bundle | Same value as `SUPABASE_PUBLISHABLE_KEY`. |

**Never** put a Supabase secret key (`sb_secret_…`) or the legacy `service_role` key in Netlify, in `.env` files, in the repo or in chat. Manna doesn't need one. If one is ever exposed, roll it in the Supabase dashboard (API keys) at once and tell `security-expert`. `check:secrets` will fail the build on `sb_secret_` once the auth build lands (build plan A7).

**Required hardening (security review S1):**
- `ANTHROPIC_API_KEY` is scoped to the **Production** deploy context only, marked secret, Functions scope. Deploy Previews and branch deploys must not have it, so a PR cannot spend credits or read production data.
- Site configuration → Environment variables → fork-PR policy for sensitive variables: **Require approval**.
- Set a monthly spend limit on the Anthropic workspace that owns the key. This is the real hard stop.
- The function picks its Blobs store from `CONTEXT`: `production` uses the site-wide `recipes` store (strong consistency); any other context uses a deploy-scoped store, so previews never read or write production cache or counters.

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

**GitHub token (`GITHUB_TOKEN`, Agent Console)** (before its expiry, ≤ 90 days, or immediately if exposure is suspected):
1. GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token: resource owner = the repo owner, **Only select repositories → this repo**, permissions **Contents: Read and write** only (Metadata read is automatic; **no Workflows**), expiry ≤ 90 days.
2. Netlify → Environment variables → `GITHUB_TOKEN` → edit the value (secret, Functions scope, Production only).
3. Trigger a redeploy.
4. Smoke-test: sign in to `/console`, open a proposal (read tools work). Approve only a real, reviewed proposal.
5. Revoke the old token on GitHub. Check the repo's recent commits for anything without the `Approved-by: console` trailer that you didn't push yourself.

**Console session secret (`CONSOLE_SESSION_SECRET`)** (on schedule, after a suspected stolen cookie, or to sign everyone out):
1. Generate a new value: `openssl rand -base64 48`.
2. Netlify → Environment variables → `CONSOLE_SESSION_SECRET` → edit (secret, Functions scope).
3. Trigger a redeploy. Every existing session cookie and CSRF token stops working at once; sign in again.

**Console password (`CONSOLE_PASSWORD_HASH`)** (on schedule, or immediately if the password may be known):
1. On your own machine, in the repo: `npm run console:hash`, type the new passphrase twice (nothing is echoed). Copy the printed `scrypt$…` line. Never paste the passphrase itself anywhere.
2. Netlify → Environment variables → `CONSOLE_PASSWORD_HASH` → edit (secret, Functions scope).
3. Trigger a redeploy. Changing the password does **not** end existing sessions; if the old password may be compromised, also rotate `CONSOLE_SESSION_SECRET` (above) in the same deploy.
4. Smoke-test: sign in with the new password; the old one gets 401.

If a key leaked into a commit or log: revoke first, then rotate, then purge history and tell `security-expert`.

## 5. Recipe function quick facts

- `POST /api/recipe`, synchronous function (60 s limit; the Claude call times out at 45 s with no SDK retries).
- Netlify rate limit: 10 requests per 60 s per IP and domain → 429 before the function runs.
- Same-origin only (Origin / `Sec-Fetch-Site`), body ≤ 8 KB. Request is `{ code, allergens }`; the server fetches the product from OFF (8 s timeout) and never trusts client product text. Unknown `/api/*` paths return JSON 404 (`public/api-404.json`).
- Output is capped and checked against allergen keyword lists before caching or returning; a match returns 502 `recipe_failed` and is not cached. Bump `PROMPT_VERSION` in `recipe.mts` to invalidate all cached recipes.
- Cache: Blobs store `recipes` (strong consistency), key `r/<sha256(PROMPT_VERSION|MODEL|code|sorted allergens)>`, entries older than 30 days count as a miss. Daily counter: `_usage/YYYY-MM-DD`.
- Status codes: 200, 400, 403, 404 (`product_not_found`), 405, 413, 415, 429, 502 (`recipe_refused`, `recipe_truncated`, `recipe_failed`), 503 (`recipe_unavailable`). On any non-200 the client shows the static swap cards from `src/data/swap-cards.json`.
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

- The daily ceiling reserves a call with Blobs conditional writes (`onlyIfNew` / `onlyIfMatch` on the etag, up to 5 retries) before each Claude call and fails closed: contention or a Blobs error returns 503 `recipe_unavailable`. Keep the Anthropic workspace spend limit set as well.
- The allergen keyword check is a safety net with accepted false positives (for example "peanut butter" trips milk), not a guarantee.
- Netlify rate limits are per edge node and approximate.

## 9. Agent Console operations

- **Where:** `/console` (not linked anywhere, `noindex`, not precached by the service worker). Functions: `console-login`, `agents`, `chat` (streaming), `proposals`, `approve`. All return `Cache-Control: no-store` and `X-Robots-Tag: noindex`.
- **Build:** `node scripts/build-agents-index.mjs` writes `agents.json` (gitignored) from `.claude/agents/*.md`; the console functions inline it at bundle time. It runs in the Netlify build command before `npm run build`.
- **Rate limits:** login 10/min, chat 20/min, approve 5/min, agents/proposals 60/min (Netlify `rateLimit`, per IP+domain). Login and the approve step-up password share a Blobs lockout: 5 attempts per 15 min per IP (IPv6 per /64), then 15 min doubling up to 24 h, plus 100 password verifications per hour site-wide (a locked IP doesn't consume the site-wide budget).
  - Clear one IP's lockout: `netlify blobs:delete console login/ip/<hash>` (or wait). Find the key with `netlify blobs:list console --prefix login/ip/`.
  - Clear the site-wide hourly cap (e.g. after an attack has stopped): `netlify blobs:delete console login/global/<YYYY-MM-DDTHH>` (UTC hour, e.g. `login/global/2026-12-10T14`); list with `netlify blobs:list console --prefix login/global/`.
- **Blobs store `console`** (production: site-wide, strong consistency; previews: deploy-scoped): `proposals/<id>`, `conv/<id>`, `login/…`, `_usage/<day>`, `audit/<day>/…`. Inspect with `netlify blobs:list console --prefix proposals/`.
- **Approve asks for the password again** (step-up). 401 `invalid_password` counts toward the lockout above; 429 `locked` means wait or clear the lockout.
- **Approve failed with 409 conflict:** the branch moved and a proposed file changed (or history diverged). Ask the agent to regenerate. **502 github_failed:** nothing was committed; retry. **502 github_uncertain:** GitHub didn't confirm the ref update; the proposal stays `committing` with its `pendingCommitSha`. After 90 s, approving again checks whether that exact commit is on the branch (head or an ancestor) and records it, or commits afresh if it never landed. Commit-message trailers are never trusted for this.
- **200 with a warning ("couldn't record it"):** the commit is on GitHub but the proposal record wasn't updated. The audit log has a `committed_unrecorded` entry with the SHA; the proposal resolves itself on the next approve after 90 s. Don't push the change by hand.
- **Kill switch:** unset `CONSOLE_PASSWORD_HASH` (console returns 503) and/or revoke `GITHUB_TOKEN`, then redeploy. Rotating `CONSOLE_SESSION_SECRET` signs out every session.
- **Audit:** `netlify blobs:list console --prefix audit/` — `approved`, `approved_recovered`, `committed_unrecorded`, `approve_password_failed`, `rejected`, `conflict`, `invalid` entries with agent, proposal, content hash and commit SHA (never file bodies, passwords or secrets).

## 10. Test the recipe function locally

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
  -d '{"code":"3017620422003","allergens":["milk"]}'
```

`netlify dev` emulates Blobs locally (data under `.netlify/`), so the second identical call should return `"cached": true`. Unit tests mock Claude and Blobs: `npx vitest run tests/recipe-fn.test.ts`.

## 11. Supabase Auth: project set-up, first super_admin, incidents (planned, ADR 0005)

Owner: `supabase-auth-engineer` with `netlify-engineer`. Do these steps from the live Supabase and Google docs (the links are in `knowledge/supabase-auth-engineer/docs/`). Some dashboard labels here are from memory and marked "(re-check)".

**Projects.** Two Supabase projects: `manna-prod` (production only) and `manna-dev` (local dev and Deploy Previews). Each has its own Google OAuth client. Nothing from prod goes into preview env vars.

**Auth settings (each project):**
1. Authentication → Providers → **Email**: enabled, **Confirm email ON**, minimum password length ≥ 10, leaked-password protection on if the plan offers it (re-check).
2. Authentication → Providers → **Google**: enabled, with the Client ID and Client secret from Google Cloud (below). The Google client secret is entered **only** here.
3. Authentication → URL Configuration (re-check):
   - **Site URL**: the production origin (dev project: `http://localhost:8888`).
   - **Redirect URLs**: exact entries only: `https://<site>/auth/callback` and `https://<site>/auth/reset`.
   - Production project: **no wildcards**.
   - Dev project only: the preview pattern for **this site's** name, e.g. `https://deploy-preview-*--<site-name>.netlify.app/auth/**`, after checking the wildcard rules on the redirect-URLs page.
4. Project Settings → **JWT signing keys**: use an **asymmetric** key (ES256 preferred). The functions verify locally with the JWKS and refuse HS256. Access-token expiry: shorter than the 1 h default if practical, e.g. 15–30 min (re-check the setting name).
5. Refresh-token rotation and reuse detection: on (re-check).
6. **Custom SMTP** before launch: the built-in mailer is rate-limited and meant for testing (re-check).
7. Email templates: confirm-signup and reset-password links must work with the PKCE flow (re-check the template variables on the PKCE page).
8. API keys: copy the **publishable** key only. Don't create a secret key for Manna.

**Google Cloud (each project, once):**
1. OAuth consent screen: app "Manna", scopes `openid`, `email`, `profile` only.
2. Credentials → Create OAuth client ID → **Web application**.
   - Authorized JavaScript origins: the site origin.
   - Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback` (exactly as Supabase shows it on the Google provider page).
3. Paste the Client ID and secret into Supabase (step 2 above). Never store the Google secret in Netlify or git.

**Database:** apply `supabase/migrations-draft/20261213120000_profiles_and_roles.sql` via the Supabase CLI once it is moved to `supabase/migrations/` (build plan A2). Check: Table editor → `profiles` shows RLS enabled with one SELECT policy.

**Assign the first `super_admin`** (only path; nothing in the app can do it):
1. The owner signs up in the app with their own email (or Google) and confirms the email.
2. Supabase dashboard → SQL Editor (runs as `postgres`):
   ```sql
   update public.profiles set role = 'super_admin'
   where id = (select id from auth.users where email = '<owner email>');
   select p.role, u.email from public.profiles p join auth.users u on u.id = p.id where p.role = 'super_admin';
   ```
3. The next request from that account reaches `/console` (the role is read fresh; no re-login needed).
4. Record who was promoted, when and by whom in the ops log. Keep the number of `super_admin` accounts minimal. A second admin triggers PR mode (ADR 0003).

**Demote or lock out (incident):**
1. Demote: `update public.profiles set role = 'user' where id = '<uuid>';`. This takes effect on the very next function call.
2. End sessions: dashboard → Authentication → Users → the user → sign out / delete sessions (re-check the label), or delete the user.
3. If the account could have approved anything: check the console audit log (§9) and recent commits; rotate `CONSOLE_PASSWORD_HASH` (§4).

**Kill switch for the console** (unchanged): unset `CONSOLE_PASSWORD_HASH` and/or revoke `GITHUB_TOKEN`, then redeploy.

