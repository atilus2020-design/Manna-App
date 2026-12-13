# Manna threat model: sign-in, roles and the per-request checks

Owner: `security-expert` (Vera). Builder counterpart: `supabase-auth-engineer` (Cass). Scope: [ADR 0005](../adr/0005-supabase-auth-and-roles.md) (Supabase Auth, `profiles.role`, function guard) and how it changes the Agent Console threats in [05](../05-agent-console.md) §6 and [ADR 0003](../adr/0003-console-same-origin-direct-to-main.md). Status: **design reviewed 2026-12-13, not built.** Re-review the implementation before release (build plan gate A9).

## 1. Assets

| Asset | Why it matters |
|---|---|
| `super_admin` role | Opens the console, spends Claude credits, and (with the step-up password) commits to `main`, which deploys production |
| Supabase sessions (access + refresh token) | A stolen `super_admin` session is a step away from the above |
| `GITHUB_TOKEN`, `ANTHROPIC_API_KEY`, `CONSOLE_PASSWORD_HASH` | Unchanged; only in Netlify Functions |
| User email addresses (in Supabase) | Personal data held by a third-party processor |
| The Supabase project itself | Must never be reachable with more than the publishable key from our code |

## 2. Trust boundaries

```
Browser (untrusted: any script on the origin, any user)        Netlify Functions (trusted code, holds secrets)
  supabase-js + publishable key  ── /auth/v1 ──▶ Supabase Auth ◀── JWKS (cached) ──  requireRole()
  Authorization: Bearer <access token> ─────────────────────────▶  verify JWT, then
                                                                   GET /rest/v1/profiles (as the user) ──▶ Postgres + RLS
Google OAuth ◀──▶ Supabase Auth (Google client secret lives only in the Supabase dashboard)
Human owner ── Supabase dashboard SQL editor (postgres) ── the only path that grants super_admin
```

## 3. Threats, mitigations and the test that proves each one

| ID | Threat (how I'd abuse it) | Mitigation (design) | Proof |
|---|---|---|---|
| **T1** | Forge or replay a token a function accepts: `alg: none`, HS256 signed with a guessed key (algorithm confusion), a valid token from **another** Supabase project, wrong audience, expired | `jose.jwtVerify` against our JWKS with pinned `issuer`, `audience: "authenticated"`, `algorithms: ["ES256","RS256"]`, `requiredClaims`; project uses asymmetric signing keys. `getClaims()` not used (it skips `iss`/`aud`) | `verify-request.ts` cases: expired, wrong issuer, wrong audience, other key same `kid`, HS256, `alg none` (all 401) |
| **T2** | **Role escalation:** `PATCH /rest/v1/profiles?id=eq.<me>` `{role:"super_admin"}`; `POST` a new profile; `DELETE` then re-insert; send `role` in `signUp` metadata or `updateUser({data})`; call a trigger function as RPC | Layer 1 grants: only `SELECT` for `authenticated`, nothing for `anon`/`service_role`. Layer 2 RLS: select-own-row only. Layer 3 `profiles_guard_role` trigger: role changes only as `postgres`/`supabase_admin`. `handle_new_user` reads only `id`. `EXECUTE` revoked on both functions. Roles never read from `user_metadata` | `run-rls-tests.sh` ok 1, 3–9, 11 (incl. "a later mistaken UPDATE grant + policy still can't change role") |
| **T3** | A function forgets the check, checks after parsing the body, or trusts a cached "is admin" flag or a client header | `requireRole()` is the first statement of every handler; no cookie or header fallback; no caching of role across requests. Review routing makes `security-expert` review every function change | QA contract test: enumerate `netlify/functions/*.mts` and assert each returns 401 with no token and 403 with a `user` token where `super_admin` is required (docs/06 §5, A-F1) |
| **T4** | A demoted admin keeps access | Role read fresh from `profiles` on every request (no role in JWT, no cache) | docs/06 §5 A-F5 (demote, next request 403) |
| **T5** | A Supabase secret / `service_role` key leaks (bundle, env, repo, chat), bypassing RLS | No such key is ever created for Manna. Browser and Functions get only URL + publishable key. `check:secrets` adds `sb_secret_` and decodes any JWT-looking string in `dist/` for `"role":"service_role"`. Client guard refuses a key not starting with `sb_publishable_`. A secret key appearing anywhere is a Blocker | `auth-client.ts` guard check; build gate A7; repo grep in review |
| **T6** | OAuth / email-link redirect abuse: an attacker-controlled `redirect_to` receives the code; open redirect inside the app (`?next=https://evil`) | Production project allow-lists **exact** URLs (`/auth/callback`, `/auth/reset`); Site URL = production; no `*.netlify.app` / `deploy-preview-*` wildcards (anyone can create a netlify.app site). PKCE: a stolen `code` is useless without the verifier held in the victim's browser. The app's own post-login `next` parameter accepts only same-origin relative paths (`/^\/(?!\/)/`) | Manual check A8 + e2e A-E6 (`next=//evil.example` ignored) |
| **T7** | XSS or a malicious approved `src/**` change reads the Supabase session from `localStorage` (access **and** refresh token), then uses the console as `super_admin` | CSP `script-src 'self'` (no inline, no third-party scripts), no HTML sinks for untrusted text; Approve needs the step-up password **and** a server-side `/auth/v1/user` check, so a stolen session can chat but can't commit; short access-token lifetime; refresh-token rotation/reuse detection on (re-check setting); MFA for `super_admin` (Q4); **PR mode** so the final merge happens on github.com (ADR 0003 trigger, build plan phase C). Console deny list adds `src/lib/auth/**`, `src/features/auth/**`, `supabase/**` | Residual (see §4) |
| **T8** | Account enumeration and password guessing | Identical messages for "wrong email" vs "wrong password", and for reset ("If an account exists..."); sign-up for an existing confirmed email returns an obfuscated user with Confirm email on (pkg-checked). Supabase Auth rate limits (re-check values), minimum password length ≥ 10 and leaked-password protection if the plan allows. CAPTCHA deferred until abuse shows | e2e A-E3, A-E4 (same text) |
| **T9** | Account pre-hijack: attacker registers the victim's email with a password, the victim later uses Google and the identities link | **Confirm email ON** (unconfirmed accounts can't sign in); automatic linking only for verified emails (re-check) | Manual check A8 |
| **T10** | Token still valid after log-out, or after a stolen session is noticed | Access tokens stay valid until `exp` (documented in supabase-js). Short lifetime; "Sign out everywhere" (`scope: 'global'`); Approve re-validates with `/auth/v1/user`; incident path: **demote the role** (effective on the next request) and delete the user's sessions in the dashboard (runbook §11) | A-F5 |
| **T11** | Supabase or the role lookup is slow or down | 3 s timeout; 503 fail closed; scanning, allergy and compare keep working (no function call) | `verify-request.ts` "role lookup fails" (503) |
| **T12** | Filter injection through a crafted `sub` into the PostgREST URL | `sub` must match a UUID regex before the URL is built; the value comes from a verified token anyway | `verify-request.ts` "sub is not a UUID" |
| **T13** | User edits client JS to show the Agents page | UI gating is cosmetic. Every `/api/console/*` call re-checks token + role; `agents.json` is bundled only into functions, never the client | A-F1, e2e A-E8 |
| **T14** | Password-recovery link or `?code=` leaks via history, `Referer` or a shared screenshot | PKCE codes are single-use and bound to the verifier in the requesting browser; after exchange, `history.replaceState` removes `code` from the URL; `Referrer-Policy` already set site-wide; the reset page accepts a new password only during a `PASSWORD_RECOVERY` session | e2e A-E5 |

Also unchanged and still required: no tokens, emails or request bodies in function logs; `Cache-Control: no-store` on every authenticated response.

## 4. Residual risks (accepted until the named control exists)

- **R1 (was B1, now larger):** same-origin code can read the `super_admin` session. Before ADR 0005, the cookie was `HttpOnly`. Controls today: step-up password + server session check on Approve, and human review. **Close with PR mode** (build plan phase C, before a second admin or routine `src/**` agent work).
- **R2:** an access token stays usable for chat (Claude spend) until it expires after a theft. It is bounded by the token lifetime, `CONSOLE_DAILY_CALL_LIMIT` and the Anthropic spend limit.
- **R3:** Supabase is a new third party holding emails. Needs a privacy notice and a deletion path (Q6).

## 5. Security review of the ADR 0005 design (2026-12-13)

Reviewed: ADR 0005, `supabase/migrations-draft/20261213120000_profiles_and_roles.sql`, `knowledge/supabase-auth-engineer/examples/*`, this file, the docs/05 §6 and docs/04 changes, `.claude/agents/supabase-auth-engineer.md` (tools).
**Process note:** in the session that wrote this, subagent delegation was not available, so the orchestrator ran this review in the security-expert role against this checklist and the test output. That is weaker than an independent reviewer. **Gate A9 requires a fresh `security-expert` review of the implementation**, and the first build task (A0) includes an independent read of this design.

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | Blocker | First draft of the service_role escalation test passed for the wrong reason (no `SELECT`, so the trigger never ran) | **Fixed**: test grants `select, update`; output now shows the trigger's message |
| 2 | Blocker | Using `supabase.auth.getClaims()` in functions would not check `iss`/`aud` (auth-js 2.120.0 source) | **Fixed in design**: `jose.jwtVerify` with pinned issuer, audience, algorithms; tested |
| 3 | Should fix | Preview wildcards (`*.netlify.app`) in the redirect allow-list would let any Netlify site receive auth codes | **Fixed in design**: exact production URLs; previews use a separate dev project |
| 4 | Should fix | `sub` interpolated into the PostgREST URL | **Fixed**: UUID check first; tested |
| 5 | Should fix | Console deny list didn't cover the new auth code or migrations | **Fixed**: docs/05 §6 deny list adds `supabase/**`, `src/lib/auth/**`, `src/features/auth/**` |
| 6 | Should fix | B1 is larger with `localStorage` sessions | **Open, gated**: PR mode in build plan phase C; step-up kept; MFA question Q4 |
| 7 | Should fix | Sign-out doesn't revoke access tokens | **Mitigated**: Approve calls `/auth/v1/user`; short lifetime; demotion is immediate |
| 8 | Nit | Several Supabase facts unverified (supabase.com unreachable from the writing session) | **Open, gated**: build step A0 re-checks every [re-check] line |
| 9 | Nit | New agent gets `Write`, `Bash`, `WebFetch` | **Accepted**: same as `agent-console-engineer`; needed to run migrations/tests and read docs; its rules forbid secret keys |

**Verdict:** design **approved for build** with conditions: #6 (PR mode before a second admin or routine `src/**` agent use), #8 (A0 re-check) and an independent implementation review (A9). No open Blockers.
