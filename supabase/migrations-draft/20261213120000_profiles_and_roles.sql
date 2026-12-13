-- DRAFT migration: profiles table with an app role, RLS, and role-escalation guards.
-- Status: DRAFT, not applied to any Supabase project. Owner: supabase-auth-engineer.
-- Reviewed by: security-expert (see docs/security/threat-model.md T2). Decision: docs/adr/0005-supabase-auth-and-roles.md.
-- When the auth build starts, move this file unchanged to supabase/migrations/ (Supabase CLI path).
--
-- What it guarantees (each line is tested by knowledge/supabase-auth-engineer/examples/sql/run-rls-tests.sh):
--   * Every new auth.users row gets exactly one profiles row with role 'user'. Sign-up metadata is never read,
--     so a user cannot ask for a role at sign-up (raw_user_meta_data is user-controlled).
--   * The API roles (anon, authenticated) can only SELECT, and RLS limits that to the caller's own row.
--   * Nobody calling through the Data API can INSERT, UPDATE or DELETE a profile: there is no table privilege
--     for it (layer 1), no RLS policy for it (layer 2), and a trigger refuses any role change or non-'user'
--     insert unless the statement runs as a database owner role, i.e. the SQL editor (layer 3).
--   * service_role (the secret key, which Manna never uses) cannot change a role either.
--   * The only way to grant super_admin is a human running SQL as postgres in the Supabase dashboard
--     (docs/ops/runbook.md section 11).

-- 1. Table ---------------------------------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  role        text not null default 'user' check (role in ('user', 'super_admin')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.profiles is
  'One row per auth user. role is the Manna app role (not the Postgres/JWT role). Changed only via SQL editor.';
comment on column public.profiles.role is
  'Manna app role: user | super_admin. Never writable through the Data API (no grant, no policy, guard trigger).';

-- 2. Privileges (layer 1). Supabase's default privileges grant ALL on new public tables to anon,
--    authenticated and service_role, so revoke first, then grant back only what is needed.
revoke all on table public.profiles from public, anon, authenticated, service_role;
grant select on table public.profiles to authenticated;

-- 3. Row level security (layer 2). Only a SELECT policy exists; with RLS on and no INSERT/UPDATE/DELETE
--    policy, those commands match zero rows / are refused even if a grant is added by mistake later.
alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

-- 4. Guard trigger (layer 3): refuses role changes and privileged inserts from every non-owner role.
--    SECURITY INVOKER on purpose: current_user is then the role that ran the statement
--    (authenticated / anon / service_role via the API; postgres in the dashboard SQL editor).
create or replace function public.profiles_guard_role()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user in ('postgres', 'supabase_admin') then
    -- Database owners (dashboard SQL editor, migrations) may assign roles.
    new.updated_at := now();
    return new;
  end if;

  if tg_op = 'INSERT' and new.role is distinct from 'user' then
    raise exception 'profiles.role can only be set by a database owner'
      using errcode = 'insufficient_privilege';
  end if;

  if tg_op = 'UPDATE' then
    if new.role is distinct from old.role then
      raise exception 'profiles.role can only be changed by a database owner'
        using errcode = 'insufficient_privilege';
    end if;
    if new.id is distinct from old.id then
      raise exception 'profiles.id cannot change'
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_guard_role on public.profiles;
create trigger profiles_guard_role
  before insert or update on public.profiles
  for each row execute function public.profiles_guard_role();

-- 5. Create the profile when Supabase Auth creates a user (email sign-up or first Google sign-in).
--    SECURITY DEFINER (owner postgres) because Auth inserts as supabase_auth_admin, which has no rights on
--    public.profiles. It inserts only the id: the role always comes from the column default ('user').
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Trigger functions must not be callable through the Data API (/rest/v1/rpc/...).
revoke execute on function public.handle_new_user() from public, anon, authenticated, service_role;
revoke execute on function public.profiles_guard_role() from public, anon, authenticated, service_role;

-- 6. Backfill users that existed before this migration (idempotent).
insert into public.profiles (id)
select u.id from auth.users u
on conflict (id) do nothing;
