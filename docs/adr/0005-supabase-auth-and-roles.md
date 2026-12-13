# ADR 0005: Supabase Auth for sign-in, a `profiles.role` table guarded by RLS, and a token-and-role check in every Netlify Function

## Status

Accepted (2026-12-13), requested by the product owner. **Designed, not built.** The build is gated by `docs/build-plan.md` (phase A). It supersedes the "no accounts" principle in [04](../04-architecture.md) §1 and the console password login from [05](../05-agent-console.md) §6 ("Access gate"). It amends [ADR 0003](0003-console-same-origin-direct-to-main.md) (residual risk B1 gets worse, see Consequences). Owners: `software-architect` (decision), `supabase-auth-engineer` (design), `security-expert` (review).

## Context

- The owner wants people to register and sign in with email and password (sign up, log in, log out, forgot password) and with "Continue with Google".
- Only a `super_admin` may open the Agents page, chat with agents or Approve changes. Every Netlify Function must check the user's access token **and** role on every request.
- Only the Supabase project URL and the **publishable** key may be used, never a secret or `service_role` key.
- Today ([05](../05-agent-console.md) §6) the console is protected by a single shared password (scrypt hash) and an HMAC cookie. There are no user accounts, and docs/04 §1 says "No accounts".
- Fixed architecture: a static PWA plus Netlify Functions and **no other servers** ([expert-roster](../expert-roster.md)). The routing table blocks "anything adding a server, database or paid service" unless `software-architect` and `orchestrator` approve an ADR. This is that ADR.

## Decision

1. **Identity provider: Supabase Auth** (managed; we run no server). Email + password with **Confirm email on**, and Google through `supabase.auth.signInWithOAuth({ provider: "google" })`. The browser client uses `flowType: "pkce"` for sign-up confirmation, Google and password recovery.
2. **App role in `public.profiles`** (`id` → `auth.users.id`, `role text not null default 'user' check (role in ('user','super_admin'))`). Draft migration: `supabase/migrations-draft/20261213120000_profiles_and_roles.sql`. A trigger on `auth.users` creates the row with the default role; sign-up metadata is never read.
3. **Role escalation is prevented in the database, in three layers** (tested on Postgres 16, `knowledge/supabase-auth-engineer/examples/sql/`):
   1. *Privileges:* `REVOKE ALL` from `anon`, `authenticated`, `service_role`, `public`; `GRANT SELECT` to `authenticated` only. No API role can insert, update or delete a profile.
   2. *RLS:* enabled, with one policy, `for select to authenticated using ((select auth.uid()) = id)`. People read only their own row.
   3. *Guard trigger* `profiles_guard_role` (BEFORE INSERT OR UPDATE, security invoker): refuses any change to `role` (and any insert with a role other than `user`) unless the statement runs as a database owner (`postgres`/`supabase_admin`, i.e. the dashboard SQL editor). It still holds if someone later adds an UPDATE grant or policy by mistake, and it also stops `service_role`.
   - A **column-level privilege** (`GRANT UPDATE (other_col)`) is how any future user-editable column must be exposed; `role` never gets one.
4. **`super_admin` is granted only by a human** running one SQL statement in the Supabase dashboard ([runbook](../ops/runbook.md) §11). No endpoint, UI or agent tool can grant it.
5. **Every Netlify Function runs `requireRole(req, cfg, allowed)` first** (`netlify/functions/_lib/supabase-auth.mts`, owner `supabase-auth-engineer`; reference implementation with 16 tested cases in `knowledge/supabase-auth-engineer/examples/verify-request.ts`):
   1. token only from `Authorization: Bearer` (no cookies, so no CSRF token is needed; the Origin check stays on state changes);
   2. **verify the JWT locally** with `jose` against the project JWKS (`/auth/v1/.well-known/jwks.json`), pinning `issuer = <SUPABASE_URL>/auth/v1`, `audience = "authenticated"` and `algorithms = ["ES256","RS256"]`; the JWT `role` must be `authenticated` and `is_anonymous` must not be true. This requires **asymmetric JWT signing keys** in the Supabase project. `supabase.auth.getClaims()` is not used because it does not check `iss` or `aud`;
   3. **read the role fresh** on every request: `GET <SUPABASE_URL>/rest/v1/profiles?select=role&id=eq.<sub>` with the publishable key as `apikey` and the **user's own token** as Bearer. RLS returns only their row, and PostgREST checks the token a second time. A demotion takes effect on the next request;
   4. fail closed: 401 (no or invalid token), 403 (wrong role, no profile), 503 (role lookup unavailable).
6. **Who may call what:**
   - console functions `agents`, `chat`, `proposals`, `approve` (and the future job functions) need `super_admin`;
   - `recipe` needs any signed-in role (`user` or `super_admin`), as the owner asked for every function to check token and role;
   - scanning, allergy, compare and history make no function call and stay available without an account. The allergy profile and history stay on the device.
7. **Approve keeps a second factor.** Approve additionally calls `GET /auth/v1/user` with the token (a server-side session check) and keeps the existing **step-up password** (`CONSOLE_PASSWORD_HASH`, scrypt, lockout). A stolen Supabase session alone can't commit to `main`. MFA (`aal2`) for `super_admin` is recommended (open question Q4).
8. **Retired:** `console-login`, the `__Host-manna_console` cookie session, the CSRF token and `CONSOLE_SESSION_SECRET`, once the new guard ships.
9. **Keys and config:**
   - only `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (Functions), plus `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (browser). All four are public by design;
   - no Supabase secret key or `service_role` key is created for Manna, stored in Netlify, committed, or pasted in chat;
   - `check:secrets` adds `sb_secret_` (and a decoded-JWT `service_role` check);
   - CSP `connect-src` adds the project origin.
10. **Redirect URLs:**
    - the production Supabase project allow-lists exact URLs only (`https://<site>/auth/callback`, `https://<site>/auth/reset`), with Site URL = production origin;
    - no `*.netlify.app` or `deploy-preview-*` wildcards;
    - Deploy Previews and local dev use a **separate dev Supabase project** with its own Google client.

## Consequences

- **Good:**
  - real per-person identity and revocable access instead of one shared password;
  - role checks are enforced by the database and re-checked on every request;
  - no secret Supabase key exists to leak;
  - Google sign-in costs us no secret either (the Google client secret lives only in the Supabase dashboard).
- **Bad:**
  - **a first external stateful service.** Availability: if Supabase is down, sign-in, recipes and the console fail closed, while scanning keeps working. Privacy: email addresses are stored with a third-party processor (privacy notice needed, Q6). Free-plan limits and pausing are plan-dependent (re-check);
  - **B1 gets worse** (ADR 0003): Supabase keeps the session (access **and** refresh token) in `localStorage`, readable by any script on the origin, where the old cookie was `HttpOnly`. An approved malicious `src/**` change could steal a `super_admin` session. The step-up password on Approve, a short access-token lifetime, refresh-token rotation, MFA and PR mode are the controls. **PR mode (ADR 0003 trigger) should be built before or with this feature** (build plan phase C);
  - sign-out does not revoke already-issued access tokens; they stay valid until `exp`. That is why Approve also calls `/auth/v1/user`;
  - every console request adds one PostgREST round trip (tens of ms) plus a cached JWKS fetch.
- **Neutral:** the console still lives on the same origin; recipe now needs an account (Q1).

## Alternatives

1. **Keep only the console password:** rejected, because the owner wants user accounts and Google sign-in.
2. **Role in the JWT via a Custom Access Token Hook:** rejected for now. The role would be only as fresh as the token (a demoted admin keeps access until expiry), and it adds a hook to maintain. Reconsider only if the per-request lookup proves too slow.
3. **Role in `app_metadata`:** rejected, because changing it needs the admin API (a secret key), which Manna must never hold, and the owner asked for a `profiles` table.
4. **Verify by calling `getUser()` (`/auth/v1/user`) on every request:** this also works with legacy HS256 projects, but it costs a network call to Auth on every request and still needs the role lookup. It is kept only for Approve.
5. **Use the `service_role` key in Functions to read roles:** rejected (owner constraint; it bypasses RLS and would be the most valuable secret in the system).
6. **Netlify Identity or another IdP:** not evaluated further. The owner chose Supabase.

## Links

- Threat model: [docs/security/threat-model.md](../security/threat-model.md) (T1–T14). Build plan: [docs/build-plan.md](../build-plan.md). Flows: [docs/design/flows.md](../design/flows.md) §9. Tests: [docs/06](../06-testing-and-accessibility.md) §5. Runbook: [docs/ops/runbook.md](../ops/runbook.md) §2, §11.
- Knowledge: `knowledge/supabase-auth-engineer/` (supabase.com pages could not be fetched in the session that wrote this; facts marked [re-check] there must be confirmed during build step A0).
