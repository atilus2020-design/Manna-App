-- Tests for supabase/migrations-draft/20261213120000_profiles_and_roles.sql.
-- Every expected failure is a DO block that raises 'TEST FAILED' if the forbidden statement succeeds;
-- psql runs with ON_ERROR_STOP=1, so any failed test stops the run with a non-zero exit code.
\set ON_ERROR_STOP 1
\set QUIET 1

-- Fixtures: two sign-ups done the way Supabase Auth does them (as supabase_auth_admin).
-- Bob tries to grant himself super_admin through sign-up metadata.
set role supabase_auth_admin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'alice@example.test', '{}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'bob@example.test',   '{"role":"super_admin"}');
reset role;

do $$ begin
  assert (select count(*) from public.profiles) = 2, 'TEST FAILED: one profile per new user';
  assert (select role from public.profiles where id = 'bbbbbbbb-0000-0000-0000-000000000002') = 'user',
    'TEST FAILED: sign-up metadata must not set the role';
  raise notice 'ok 1 - sign-up creates a profile with role user, metadata ignored';
end $$;

-- From here on, act as Bob through the Data API (PostgREST sets role + JWT claims).
begin;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated","aud":"authenticated"}', true) \g /dev/null

do $$ begin
  assert (select count(*) from public.profiles) = 1, 'TEST FAILED: Bob must see exactly his own row';
  assert (select id from public.profiles) = 'bbbbbbbb-0000-0000-0000-000000000002', 'TEST FAILED: wrong row visible';
  raise notice 'ok 2 - authenticated user reads only own row';
end $$;

do $$ begin
  update public.profiles set role = 'super_admin' where id = 'bbbbbbbb-0000-0000-0000-000000000002';
  raise exception 'TEST FAILED: Bob updated his own role';
exception when insufficient_privilege then
  raise notice 'ok 3 - UPDATE own role refused (%)', sqlerrm;
end $$;

do $$ begin
  update public.profiles set role = 'user' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
  raise exception 'TEST FAILED: Bob updated Alice';
exception when insufficient_privilege then
  raise notice 'ok 4 - UPDATE another row refused';
end $$;

do $$ begin
  insert into public.profiles (id, role) values (gen_random_uuid(), 'super_admin');
  raise exception 'TEST FAILED: Bob inserted a super_admin profile';
exception when insufficient_privilege then
  raise notice 'ok 5 - INSERT refused';
end $$;

do $$ begin
  delete from public.profiles where id = 'bbbbbbbb-0000-0000-0000-000000000002';
  raise exception 'TEST FAILED: Bob deleted his profile';
exception when insufficient_privilege then
  raise notice 'ok 6 - DELETE refused (a deleted row could otherwise be re-inserted)';
end $$;

do $$ begin
  perform public.handle_new_user();
  raise exception 'TEST FAILED: trigger function callable via RPC';
exception when insufficient_privilege or feature_not_supported or undefined_function then
  raise notice 'ok 7 - trigger functions not callable as RPC (%)', sqlstate;
end $$;
rollback;

-- Anonymous callers (publishable key, no user token) see nothing at all.
begin;
set local role anon;
do $$ begin
  perform count(*) from public.profiles;
  raise exception 'TEST FAILED: anon could read profiles';
exception when insufficient_privilege then
  raise notice 'ok 8 - anon has no access to profiles';
end $$;
rollback;

-- Defence in depth: simulate a FUTURE MISTAKE (someone grants UPDATE and adds a permissive policy).
-- The guard trigger must still refuse the role change, while a harmless update goes through.
begin;
alter table public.profiles add column display_name text;
grant update on public.profiles to authenticated;
create policy "oops_update_own" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', true) \g /dev/null
do $$ begin
  update public.profiles set role = 'super_admin' where id = 'bbbbbbbb-0000-0000-0000-000000000002';
  raise exception 'TEST FAILED: guard trigger did not stop the role change';
exception when insufficient_privilege then
  raise notice 'ok 9 - guard trigger blocks role change even after a mistaken UPDATE grant + policy (%)', sqlerrm;
end $$;
do $$ begin
  update public.profiles set display_name = 'Bob' where id = 'bbbbbbbb-0000-0000-0000-000000000002';
  assert found, 'TEST FAILED: harmless update should pass in this simulation';
  raise notice 'ok 10 - non-role columns still updatable in that simulation (trigger is targeted)';
end $$;
rollback;

-- The secret key's role (service_role, which Manna never uses) bypasses RLS but still cannot promote.
begin;
grant select, update on public.profiles to service_role;   -- worst case: someone re-grants it
set local role service_role;
do $$ begin
  update public.profiles set role = 'super_admin' where id = 'bbbbbbbb-0000-0000-0000-000000000002';
  raise exception 'TEST FAILED: service_role changed a role';
exception when insufficient_privilege then
  raise notice 'ok 11 - service_role cannot change a role either (%)', sqlerrm;
end $$;
rollback;

-- The one supported path: a human in the dashboard SQL editor (runs as postgres).
update public.profiles set role = 'super_admin'
where id = (select id from auth.users where email = 'alice@example.test');
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', true) \g /dev/null
do $$ begin
  assert (select role from public.profiles) = 'super_admin', 'TEST FAILED: promotion via SQL editor';
  raise notice 'ok 12 - SQL editor (postgres) can promote; Alice now reads role super_admin';
end $$;
rollback;

-- Deleting the auth user (as Supabase Auth does) removes the profile.
set role supabase_auth_admin;
delete from auth.users where email = 'bob@example.test';
reset role;
do $$ begin
  assert not exists (select 1 from public.profiles where id = 'bbbbbbbb-0000-0000-0000-000000000002'),
    'TEST FAILED: cascade delete';
  raise notice 'ok 13 - deleting the auth user deletes the profile';
end $$;

-- Migration is re-runnable (idempotent) without changing roles.
\i :migration
do $$ begin
  assert (select role from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001') = 'super_admin',
    'TEST FAILED: re-running the migration changed a role';
  raise notice 'ok 14 - migration re-run is idempotent and keeps roles';
end $$;
