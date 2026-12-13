# Knowledge: supabase-auth-engineer

Read all of this before designing or reviewing anything about sign-in, sessions, the `profiles` table, RLS, or how Netlify Functions verify a user. Read with `docs/adr/0005-supabase-auth-and-roles.md`, `docs/security/threat-model.md` and `.claude/agents/supabase-auth-engineer.md`. Written 2026-12-13.

## Source status (read this first)
- **supabase.com could not be fetched in this session** (the network proxy refused it with HTTP 403, and no scrape tool was available). Each note lists the official page URLs it covers, and marks each fact:
  - **[pkg]**: checked in the official `@supabase/supabase-js` / `@supabase/auth-js` **2.120.0** source from npm (the JS reference pages are generated from these JSDoc comments);
  - **[test]**: checked by running the examples below (real PostgreSQL 16.15, or mocked HTTP);
  - **[re-check]**: from memory. Confirm on the linked page before relying on it, and fix the note (meta-agent) if it is wrong.
- First job for whoever starts the build: open every Source URL, replace **[re-check]** with what the page says, and update "Retrieved".

## docs/
| File | What it is for | Retrieved |
|---|---|---|
| [docs/01-supabase-auth-keys-and-jwts.md](docs/01-supabase-auth-keys-and-jwts.md) | Publishable vs secret keys, JWT claims, `getClaims` vs `getUser` (no iss/aud check), JWKS and asymmetric signing keys, sessions in localStorage, sign-out does not revoke access tokens | 2026-12-13 (pages not reachable; pkg-checked) |
| [docs/02-supabase-js-auth-methods.md](docs/02-supabase-js-auth-methods.md) | signUp, signInWithPassword, signInWithOAuth, resetPasswordForEmail, updateUser, signOut scopes, PKCE, events, enumeration-safe messages | 2026-12-13 (pkg-checked + tested) |
| [docs/03-google-sign-in.md](docs/03-google-sign-in.md) | Google OAuth flow through Supabase, Google Cloud client set-up, redirect URL allow-list, identity linking, button branding | 2026-12-13 (pages not reachable; set-up steps re-check) |
| [docs/04-row-level-security-and-role-guards.md](docs/04-row-level-security-and-role-guards.md) | Privileges → RLS → triggers, Supabase default grants, definer vs invoker, Manna's three layers against role escalation | 2026-12-13 (behaviour tested on Postgres 16) |
| [docs/05-manna-auth-design.md](docs/05-manna-auth-design.md) | Manna-internal: who can do what, the function guard, env vars, what is retired | written 2026-12-13 |

## examples/
| File | What it is for | Verified |
|---|---|---|
| [examples/sql/run-rls-tests.sh](examples/sql/run-rls-tests.sh) + [supabase-shim.sql](examples/sql/supabase-shim.sql) + [profiles-rls.test.sql](examples/sql/profiles-rls.test.sql) | Runs the real migration draft `supabase/migrations-draft/20261213120000_profiles_and_roles.sql` and 14 tests: own-row read, no self-promotion, no insert/delete, anon locked out, trigger still blocks after a mistaken grant, service_role blocked, SQL-editor promotion, cascade, idempotent re-run | PostgreSQL 16.15, all 14 pass |
| [examples/verify-request.ts](examples/verify-request.ts) | The per-request function guard: Bearer → jose JWKS verify (iss/aud/alg pinned) → fresh role via PostgREST as the user → 401/403/503 | 16 scenarios pass + `tsc` strict |
| [examples/auth-client.ts](examples/auth-client.ts) | Browser calls with supabase-js (PKCE): sign up, log in, Google, forgot password, update password, log out; asserts what goes over the wire | 8 checks pass + `tsc` strict |
| [examples/README.md](examples/README.md) | Exact commands and real output | 2026-12-13 |
