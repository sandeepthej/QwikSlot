-- Phase 0 Migration 2: Base profiles, shops, shop_members, audit_log, and helper triggers.
-- Full shop catalog tables (hours, closures, resources, staff, services) arrive in Phase 1.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null default 'customer',
  full_name text not null default '',
  phone text unique,
  locale text not null default 'en' check (locale in ('en', 'te', 'hi')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is 'One row per auth.users record storing platform role and display fields.';

create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete restrict,
  organization_id uuid null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name text not null check (char_length(trim(name)) >= 2),
  category text not null default 'salon',
  status public.shop_status not null default 'pending',
  timezone text not null default 'Asia/Kolkata',
  location public.geography(Point, 4326) null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.shops is 'Multi-tenant shop registry. Optional organization_id reserved for future multi-branch support.';

create index if not exists shops_owner_id_idx on public.shops (owner_id);
create index if not exists shops_status_idx on public.shops (status);
create index if not exists shops_location_gix on public.shops using gist (location);

create table if not exists public.shop_members (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  member_role text not null default 'staff' check (member_role in ('owner', 'staff')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (shop_id, profile_id)
);

create index if not exists shop_members_profile_id_idx on public.shop_members (profile_id);
create index if not exists shop_members_shop_id_idx on public.shop_members (shop_id);

create table if not exists public.audit_log (
  id bigserial primary key,
  shop_id uuid null references public.shops (id) on delete set null,
  actor_id uuid null references public.profiles (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

comment on table public.audit_log is 'Immutable audit log of sensitive admin and owner actions.';
create index if not exists audit_log_shop_id_idx on public.audit_log (shop_id);
create index if not exists audit_log_created_at_idx on public.audit_log (created_at desc);

-- Updated-at trigger helper.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists shops_set_updated_at on public.shops;
create trigger shops_set_updated_at
  before update on public.shops
  for each row execute function public.set_updated_at();

-- Prevent privilege escalation: non-admin authenticated users cannot change their own role.
create or replace function public.prevent_profile_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  caller_role public.user_role;
begin
  if new.role is distinct from old.role then
    -- Allow service_role and direct superuser/migration connections.
    if jwt_role = 'service_role' or current_user in ('postgres', 'supabase_admin') then
      return new;
    end if;

    select p.role into caller_role
    from public.profiles p
    where p.id = auth.uid();

    if caller_role is distinct from 'admin' then
      raise exception 'Role escalation is not permitted' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_prevent_role_escalation on public.profiles;
create trigger profiles_prevent_role_escalation
  before update on public.profiles
  for each row execute function public.prevent_profile_role_escalation();

-- Keep audit_log strictly immutable for application roles.
create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'audit_log is immutable; % is forbidden', tg_op using errcode = '42501';
end;
$$;

drop trigger if exists audit_log_immutable on public.audit_log;
create trigger audit_log_immutable
  before update or delete on public.audit_log
  for each row execute function public.prevent_audit_log_mutation();

-- Auto-create profile row when a user signs up via Supabase Auth.
-- Default role is always 'customer'; privileged roles are assigned server-side or via seed.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, role, full_name, phone)
  values (
    new.id,
    'customer',
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(new.phone, '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Dedicated public view exposing only approved shops to unauthenticated visitors.
create or replace view public.public_approved_shops
with (security_invoker = false)
as
select
  s.id,
  s.slug,
  s.name,
  s.category,
  s.timezone,
  s.location,
  s.created_at
from public.shops s
where s.status = 'approved';

grant select on public.public_approved_shops to anon, authenticated;

