# Row Level Security, privileges and stopping role escalation
Source: https://supabase.com/docs/guides/database/postgres/row-level-security
Source: https://supabase.com/docs/guides/auth/managing-user-data
Source: https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac
Source: https://www.postgresql.org/docs/16/ddl-rowsecurity.html
Source: https://www.postgresql.org/docs/16/sql-createpolicy.html
Source: https://www.postgresql.org/docs/16/sql-grant.html
Source: https://www.postgresql.org/docs/16/plpgsql-trigger.html
Retrieved: 2026-12-13. The web pages were not fetched in this session (supabase.com refused by the proxy; postgresql.org not tried). **Every behaviour below marked [test] was checked by running `examples/sql/run-rls-tests.sh` on PostgreSQL 16.15** with a shim that mimics Supabase's roles and default privileges. Lines marked **[re-check]** are Supabase-specific claims from memory.

## How access is decided (Postgres)
1. **Table privileges first** (`GRANT`). No privilege → `permission denied for table` (SQLSTATE 42501) before any policy runs **[test]**.
2. Then **RLS policies** (if RLS is enabled): `USING` filters rows read/updated/deleted; `WITH CHECK` validates new rows. With RLS on and **no policy for a command, that command matches nothing / is refused** **[test via ok 2]**.
3. Then **triggers** (`BEFORE INSERT OR UPDATE`) can still reject a row **[test ok 9, ok 11]**.
- `UPDATE ... WHERE id = ...` also needs `SELECT` privilege on the columns it reads **[test: found while writing ok 11]**.
- Table owners and roles with `BYPASSRLS` skip policies (Supabase's `service_role` has `BYPASSRLS` **[re-check]**), but **not** triggers **[test ok 11]**.
- Column-level privileges (`GRANT UPDATE (col) ON t TO r`) are an alternative to the trigger for "user may edit some columns but never `role`". Manna grants no UPDATE at all today; if an editable column is added later, grant it **by column** and keep the trigger.

## Supabase specifics
- Data API requests run as Postgres role `anon` (no user token) or `authenticated` (valid user token); `auth.uid()` returns the `sub` from the JWT **[re-check]** (the shim reads `request.jwt.claims` like Supabase does).
- **New tables in `public` get grants for `anon`, `authenticated`, `service_role` by default** (default privileges) **[re-check]**. So a migration must `REVOKE ALL` and grant back only what is needed; the shim recreates this default and the migration is tested against it **[test]**.
- Wrap `auth.uid()` as `(select auth.uid())` in policies so it is evaluated once per statement (Supabase performance advice) **[re-check]**.
- A trigger on `auth.users` that inserts into `public.profiles` must be `SECURITY DEFINER` with `set search_path = ''` and fully-qualified names, because Supabase Auth inserts as `supabase_auth_admin` **[test with the shim's role; re-check the role name]**.
- Functions in `public` are callable through `/rest/v1/rpc/<name>` by roles with `EXECUTE` (granted by default) **[re-check]**. Revoke `EXECUTE` on trigger and helper functions **[test ok 7]**.
- Supabase's RBAC guide puts roles into the JWT with a Custom Access Token Hook. Manna **does not**: a claim is only as fresh as the token (up to its expiry after a demotion), and functions read the role fresh anyway (ADR 0005).

## Manna's three layers against "a user makes themselves super_admin"
| Layer | What | Test |
|---|---|---|
| 1 Privileges | `REVOKE ALL` from `public, anon, authenticated, service_role`; `GRANT SELECT` to `authenticated` only | ok 3-6, 8 |
| 2 RLS | one policy: `for select to authenticated using ((select auth.uid()) = id)` | ok 2, 4 |
| 3 Trigger | `profiles_guard_role` (SECURITY INVOKER): refuses `role` changes and non-`user` inserts unless `current_user in ('postgres','supabase_admin')` | ok 9, 11 |
| Sign-up | `handle_new_user` inserts only `id`; `raw_user_meta_data` (user-controlled) is never read | ok 1 |
| Promotion | Only a human in the dashboard SQL editor (runs as `postgres` **[re-check]**) | ok 12 |

## Gotchas
- `current_user` inside a `SECURITY DEFINER` function is the function **owner**. Never create a definer function that updates `profiles.role` from user input: it would pass the guard.
- Do not reference `user_metadata`/`raw_user_meta_data` in any policy or role decision: users can edit it.
- `FORCE ROW LEVEL SECURITY` would also apply RLS to the table owner; not used, because the definer trigger function (owner `postgres`) must insert.
