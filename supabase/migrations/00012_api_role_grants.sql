-- Migration 12: Explicit API role grants for Supabase Cloud projects where
-- "Grant API access to new tables automatically" is disabled.
-- All data access for `authenticated` remains strictly enforced by FORCE ROW LEVEL SECURITY.

grant usage on schema public to anon, authenticated, service_role;

-- Service role (API backend only — never exposed to browser).
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Authenticated role (browser sessions; every table has RLS enabled & forced).
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- Anon role (public discovery views and nearby RPC only — no raw private table access).
grant select on public.public_approved_shops to anon, authenticated, service_role;
grant select on public.public_approved_shop_hours to anon, authenticated, service_role;
grant select on public.public_approved_services to anon, authenticated, service_role;
grant select on public.public_approved_staff to anon, authenticated, service_role;
grant execute on function public.find_nearby_approved_shops(double precision, double precision, double precision, text, text, integer) to anon, authenticated, service_role;

-- Keep internal migration tracker strictly inaccessible to API browser roles.
do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = '_slotsync_migrations') then
    alter table public._slotsync_migrations enable row level security;
    revoke all on table public._slotsync_migrations from anon, authenticated;
  end if;
end $$;

-- Ensure future tables/sequences/functions inherit safe defaults.
alter default privileges in schema public grant select, insert, update, delete on tables to service_role, authenticated;
alter default privileges in schema public grant usage, select on sequences to service_role, authenticated;
alter default privileges in schema public grant execute on functions to service_role, authenticated;
