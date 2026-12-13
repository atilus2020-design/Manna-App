# Supabase Auth: architecture, API keys, access tokens (JWTs), signing keys
Source: https://supabase.com/docs/guides/auth
Source: https://supabase.com/docs/guides/api/api-keys
Source: https://supabase.com/docs/guides/auth/jwts
Source: https://supabase.com/docs/guides/auth/signing-keys
Source: https://supabase.com/docs/guides/auth/sessions
Source (checked): `@supabase/supabase-js` and `@supabase/auth-js` 2.120.0 from npm (https://www.npmjs.com/package/@supabase/supabase-js), files `supabase-js/src/lib/fetch.ts`, `supabase-js/src/SupabaseClient.ts`, `auth-js/src/GoTrueClient.ts`
Retrieved: 2026-12-13. **The supabase.com pages could not be fetched in this session** (the network proxy refuses supabase.com, HTTP 403, and no scrape tool was available). Lines marked **[pkg]** were checked in the npm package source; **[test]** were checked by running `examples/`; **[re-check]** are from memory and must be confirmed on the linked page before the build relies on them.

## Moving parts
- A Supabase project = Postgres + Auth server (GoTrue) at `https://<project-ref>.supabase.co/auth/v1` + Data API (PostgREST) at `/rest/v1`. **[pkg]** (client builds `authUrl` and `rest/v1` from the project URL)
- Users live in `auth.users` (schema `auth`, managed by Supabase; do not modify it, only add triggers that read it). App data, including Manna's `public.profiles`, lives in `public`. **[test]** for the trigger pattern; **[re-check]** "don't modify auth schema" wording.

## API keys: publishable vs secret
- New-format keys: `sb_publishable_...` (safe in the browser, low privilege, maps to the `anon` Postgres role) and `sb_secret_...` (server only, maps to `service_role`, **bypasses RLS**). **[pkg]** prefixes (`isNewApiKey` in `fetch.ts`); **[re-check]** role mapping and "safe to expose" wording on the API keys page.
- Legacy keys are JWTs: `anon` (public) and `service_role` (secret, bypasses RLS). Manna uses neither. **[re-check]**
- supabase-js sends the key as the `apikey` header. For `/auth/v1` it also sends `Authorization: Bearer <key>` until a user session exists **[pkg][test]** (`_initSupabaseAuthClient` sets both). For Edge Functions it never sends a new-format key as Bearer **[pkg]**.
- **Manna rule:** only `SUPABASE_URL` and the publishable key exist anywhere (browser and Functions). No secret key or `service_role` key is created for Manna use, stored in Netlify, or committed. Everything a function needs is done **as the user** (user's access token + publishable key) through RLS.

## Access token (JWT) claims
From the `getClaims()` JSDoc example **[pkg]**: `aal`, `amr` (method + timestamp), `app_metadata`, `aud` = `"authenticated"`, `email`, `exp`, `iat`, `is_anonymous`, `iss` = `https://<project-ref>.supabase.co/auth/v1`, `phone`, `role` = `"authenticated"`, `session_id`, `sub` (user UUID), `user_metadata`; header `alg` (e.g. `RS256`/`ES256`), `kid`, `typ`.
- `role` in the JWT is the **Postgres role** PostgREST switches to (`authenticated`/`anon`), not Manna's app role. Manna's app role is `public.profiles.role`.
- `user_metadata` is **user-editable** (`signUp({ options: { data } })`, `updateUser({ data })`) **[pkg]**. Never base authorisation on it. `app_metadata` is only writable with admin rights **[re-check]**; Manna doesn't use it either.

## Verifying a token
- `supabase.auth.getClaims(jwt)` **[pkg]**: decodes, checks `exp`, then: if the header `alg` is asymmetric and has a `kid`, fetches `/auth/v1/.well-known/jwks.json` (cached) and verifies the signature with WebCrypto; if `alg` is `HS*` (legacy shared secret) or WebCrypto is missing, it calls `getUser(jwt)` (a network round trip to Auth) instead. **It does not check `iss` or `aud`.**
- `supabase.auth.getUser(jwt)` **[pkg]**: network call to `GET /auth/v1/user`; the JSDoc says it "validates the user's access token JWT on the server" and should always be used for authorisation on the server; `getSession()` is "insecure on the server" (it trusts storage).
- **Manna choice** (see `examples/verify-request.ts`): verify with `jose.jwtVerify` against `createRemoteJWKSet(<url>/auth/v1/.well-known/jwks.json)`, pinning `issuer`, `audience: "authenticated"` and `algorithms: ["ES256","RS256"]` **[test]**. This needs the project to use **asymmetric JWT signing keys** (Dashboard → JWT signing keys) **[re-check]**: with a legacy HS256 secret, local verification would need the secret, which Manna must not hold.
- **Sign-out does not revoke issued access tokens:** "the access token JWT will be valid until it's expired" **[pkg]** (`signOut` JSDoc). Keep the access-token lifetime short (project setting, default 3600 s **[re-check]**) and do a server-side `getUser` check on the highest-risk action (Approve).

## Sessions
- The browser client stores the session (access + refresh token) in `localStorage` by default (`persistSession: true`, `storage` default) **[pkg]**. Any script running on the origin can read it: treat XSS as account takeover (threat model T7).
- `autoRefreshToken` refreshes before expiry **[pkg]**. Refresh-token rotation and reuse detection are server settings **[re-check]**.
- Auth events **[pkg]**: `INITIAL_SESSION`, `SIGNED_IN`, `SIGNED_OUT`, `TOKEN_REFRESHED`, `USER_UPDATED`, `PASSWORD_RECOVERY`, `MFA_CHALLENGE_VERIFIED`.

## Gotchas
- `getClaims()` without iss/aud pinning would accept a valid token from **any** Supabase project whose JWKS it was pointed at; always pin `iss` to your own project URL.
- A publishable key is not a user token: functions must reject `Authorization: Bearer sb_publishable_...` (it isn't a JWT) **[test]**.
