# supabase-auth-engineer examples

| File | Shows |
|---|---|
| `sql/run-rls-tests.sh` | Creates a fresh database, loads `sql/supabase-shim.sql` (Supabase's API roles, `auth.users`, `auth.uid()`, Supabase-style default grants), applies the repo's migration draft `supabase/migrations-draft/20261213120000_profiles_and_roles.sql`, then runs `sql/profiles-rls.test.sql`. |
| `verify-request.ts` | `requireRole(req, cfg, allowed)`, the guard every Netlify Function will run. ES256 keys are generated in-process; PostgREST is a mocked `fetch`. |
| `auth-client.ts` | supabase-js 2.120.0 browser calls with `flowType: "pkce"`; a mocked `fetch` plays Supabase Auth and asserts paths, query, headers and bodies. |

## How they were verified (2026-12-13)

**SQL.** PostgreSQL 16.15 (Ubuntu package), throwaway cluster started with `initdb -A trust` (the shim creates cluster-wide roles named like Supabase's, so never point it at a real server). The sandbox resets permissions on the scratchpad between commands, so the cluster lived in `/var/tmp/manna-pg-test` and was deleted afterwards.

```sh
PGHOST=/var/tmp/manna-pg-test PGPORT=54329 PGUSER=postgres knowledge/supabase-auth-engineer/examples/sql/run-rls-tests.sh
```
Trimmed real output (exit 0):
```
NOTICE:  ok 1 - sign-up creates a profile with role user, metadata ignored
NOTICE:  ok 2 - authenticated user reads only own row
NOTICE:  ok 3 - UPDATE own role refused (permission denied for table profiles)
NOTICE:  ok 4 - UPDATE another row refused
NOTICE:  ok 5 - INSERT refused
NOTICE:  ok 6 - DELETE refused (a deleted row could otherwise be re-inserted)
NOTICE:  ok 7 - trigger functions not callable as RPC (42501)
NOTICE:  ok 8 - anon has no access to profiles
NOTICE:  ok 9 - guard trigger blocks role change even after a mistaken UPDATE grant + policy (profiles.role can only be changed by a database owner)
NOTICE:  ok 10 - non-role columns still updatable in that simulation (trigger is targeted)
NOTICE:  ok 11 - service_role cannot change a role either (profiles.role can only be changed by a database owner)
NOTICE:  ok 12 - SQL editor (postgres) can promote; Alice now reads role super_admin
NOTICE:  ok 13 - deleting the auth user deletes the profile
NOTICE:  ok 14 - migration re-run is idempotent and keeps roles
ALL RLS TESTS PASSED
```
Found while writing: the first draft of test 11 passed for the wrong reason (`service_role` had no `SELECT`, which an `UPDATE ... WHERE id = ...` needs, so the trigger never ran). The test now grants `select, update` and the output shows the trigger's own message.

**TypeScript.** Copied to the scratchpad with `npm install --ignore-scripts @supabase/supabase-js@2.120.0 jose@6.3.1 typescript@7 @types/node`, `"type": "module"`, and a tsconfig (`strict`, `module`/`moduleResolution: NodeNext`, `lib: ES2022, DOM`, `types: node`, `allowImportingTsExtensions`, `noEmit`, `skipLibCheck`). Node v22.23.5 (runs `.ts` by stripping types), TypeScript 7.0.2.

```sh
node verify-request.ts                    # exit 0
node auth-client.ts                       # exit 0
npx tsc --noEmit -p tsconfig.json         # exit 0, no output
```
Trimmed real output:
```
ok - super_admin on console endpoint -> 200 super_admin
ok - user on console endpoint -> 403 forbidden
ok - user on signed-in endpoint (recipe) -> 200 user
ok - no Authorization header -> 401 no_token
ok - publishable key sent as Bearer -> 401 no_token
ok - expired token -> 401 token_expired
ok - wrong issuer (other project) -> 401 invalid_token
ok - wrong audience -> 401 invalid_token
ok - signed by another key, same kid -> 401 invalid_token
ok - HS256 token (algorithm confusion) -> 401 invalid_token
ok - alg none -> 401 invalid_token
ok - forged 'app_role: super_admin' claim is ignored -> 403 forbidden
ok - anonymous sign-in user -> 403 anonymous_user
ok - sub is not a UUID -> 401 invalid_token
ok - user without profile row -> 403 no_profile
ok - role lookup fails -> fail closed -> 503 role_unavailable
role lookup request: GET <SUPABASE_URL>/rest/v1/profiles?select=role&id=eq.aaaaaaaa-0000-4000-8000-000000000001 | apikey=<publishable> | Authorization=Bearer <user token>
OK verify-request: 16 scenarios passed

ok - signUp: POST /auth/v1/signup, PKCE challenge, redirect_to=/auth/callback, session=null until email confirmed
ok - signInWithPassword: POST /auth/v1/token?grant_type=password -> session
ok - function call carries Authorization: Bearer <access token>
ok - signInWithOAuth(google): https://abcdefghijklmnopqrst.supabase.co/auth/v1/authorize?provider=google&redirect_to=<site>/auth/callback&code_challenge=...
ok - resetPasswordForEmail: POST /auth/v1/recover, redirect_to=/auth/reset, PKCE
ok - updateUser({password}): PUT /auth/v1/user with the user's token
ok - signOut({scope:'local'}): POST /auth/v1/logout?scope=local, local session cleared
ok - a secret key is refused by the client guard
auth events: INITIAL_SESSION -> SIGNED_IN -> USER_UPDATED -> SIGNED_OUT
OK auth-client: 8 checks passed
```
Found while writing: the first draft asserted that the publishable key is never sent as `Authorization: Bearer`. That is wrong for `/auth/v1`: auth-js 2.120.0 sends the key as both `apikey` and Bearer there (only the Edge Functions fetch avoids it). The assertion now matches the real request. This is harmless (the key is public), and the function guard rejects a publishable key presented as a user token.

## Limits of these checks
- The shim is not Supabase. Role names (`supabase_auth_admin`, `supabase_admin`), default grants and `auth.uid()` follow Supabase's documented behaviour from memory; run the same test file against a local Supabase stack (`supabase start`, then `psql` as `postgres`) before the first real migration.
- Mocks follow the documented request shapes; they do not prove a live project accepts them. Smoke-test against a dev Supabase project during the build (build plan step A3).
- The supabase.com doc pages were not read in this session (see `../README.md`).
