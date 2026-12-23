-- Phase 1 Migration 4: Full shops metadata/policy block, hours, closures,
-- generic resources, staff, services/combos, service_staff, and status_history.
-- Money is stored as integer paise. Time spans use half-open tstzrange [start, end).

-- Core Phase 1 enums.
do $$
begin
  if not exists (select 1 from pg_type where typname = 'payment_mode') then
    create type public.payment_mode as enum ('pay_at_shop', 'deposit', 'full_prepayment');
  end if;

  if not exists (select 1 from pg_type where typname = 'deposit_type') then
    create type public.deposit_type as enum ('fixed', 'percentage');
  end if;

  if not exists (select 1 from pg_type where typname = 'multi_service_mode') then
    create type public.multi_service_mode as enum ('single_staff_sequence', 'split_across_staff');
  end if;

  if not exists (select 1 from pg_type where typname = 'walkin_priority_mode') then
    create type public.walkin_priority_mode as enum ('honour_appointments', 'fifo_queue');
  end if;
end $$;

-- Expand shops table with details, photos, review metadata, and policy block.
alter table public.shops
  add column if not exists description text not null default '',
  add column if not exists phone text not null default '',
  add column if not exists address_line text not null default '',
  add column if not exists city text not null default '',
  add column if not exists state text not null default '',
  add column if not exists postal_code text not null default '',
  add column if not exists photos jsonb not null default '[]'::jsonb,
  add column if not exists review_note text null,
  add column if not exists approved_at timestamptz null,
  add column if not exists approved_by uuid null references public.profiles (id) on delete set null,
  add column if not exists gst_number text null,
  -- Policy block (Section 1 defaults)
  add column if not exists slot_interval_minutes integer not null default 15 check (slot_interval_minutes between 5 and 60),
  add column if not exists buffer_between_minutes integer not null default 0 check (buffer_between_minutes between 0 and 60),
  add column if not exists min_notice_minutes integer not null default 30 check (min_notice_minutes between 0 and 1440),
  add column if not exists max_advance_days integer not null default 30 check (max_advance_days between 1 and 365),
  add column if not exists grace_minutes integer not null default 10 check (grace_minutes between 0 and 60),
  add column if not exists cancellation_window_minutes integer not null default 120 check (cancellation_window_minutes between 0 and 10080),
  add column if not exists hold_minutes integer not null default 8 check (hold_minutes between 2 and 30),
  add column if not exists payment_mode public.payment_mode not null default 'pay_at_shop',
  add column if not exists deposit_type public.deposit_type null,
  add column if not exists deposit_value integer null check (deposit_value is null or deposit_value >= 0),
  add column if not exists multi_service_mode public.multi_service_mode not null default 'single_staff_sequence',
  add column if not exists walkin_priority_mode public.walkin_priority_mode not null default 'honour_appointments',
  add column if not exists auto_release_noshow boolean not null default false;

create index if not exists shops_city_idx on public.shops (lower(city));
create index if not exists shops_category_idx on public.shops (lower(category));

-- Weekly opening hours per weekday (0 = Sunday .. 6 = Saturday).
create table if not exists public.shop_hours (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  opens_at time not null default '09:00',
  closes_at time not null default '21:00',
  is_closed boolean not null default false,
  check (is_closed = true or opens_at < closes_at),
  unique (shop_id, weekday)
);

-- One-off closures & holidays.
create table if not exists public.shop_closures (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  during tstzrange not null check (not isempty(during) and lower_inc(during) and not upper_inc(during)),
  reason text not null default '',
  created_by uuid null references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists shop_closures_shop_id_idx on public.shop_closures (shop_id);
create index if not exists shop_closures_during_gix on public.shop_closures using gist (during);

-- Generic resource types (staff, chair, wash_basin, fitting_room, etc.).
-- Display labels are per-shop data; never hardcoded in application logic.
create table if not exists public.resource_types (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  code text not null check (code ~ '^[a-z][a-z0-9_]*$'),
  display_label text not null check (char_length(trim(display_label)) >= 1),
  is_staff boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (shop_id, code)
);
create index if not exists resource_types_shop_id_idx on public.resource_types (shop_id);

-- Generic bookable resources (includes one row per employee with type is_staff = true).
create table if not exists public.resources (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  resource_type_id uuid not null references public.resource_types (id) on delete restrict,
  name text not null check (char_length(trim(name)) >= 1),
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, name)
);
create index if not exists resources_shop_id_idx on public.resources (shop_id);
create index if not exists resources_type_id_idx on public.resources (resource_type_id);

-- Staff records linked to a staff-typed row in resources.
create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  profile_id uuid null references public.profiles (id) on delete set null,
  resource_id uuid not null unique references public.resources (id) on delete restrict,
  default_resource_id uuid null references public.resources (id) on delete set null,
  name text not null check (char_length(trim(name)) >= 1),
  phone text not null default '',
  email text not null default '',
  bio text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists staff_shop_id_idx on public.staff (shop_id);

-- Staff weekly working hours.
create table if not exists public.staff_hours (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  starts_at time not null default '09:00',
  ends_at time not null default '21:00',
  is_off boolean not null default false,
  check (is_off = true or starts_at < ends_at),
  unique (staff_id, weekday)
);

-- Staff recurring breaks (e.g. lunch break).
create table if not exists public.staff_breaks (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  starts_at time not null,
  ends_at time not null,
  label text not null default 'Break',
  check (starts_at < ends_at)
);
create index if not exists staff_breaks_staff_id_idx on public.staff_breaks (staff_id);

-- Staff leave / time-off date-time ranges.
create table if not exists public.staff_time_off (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff (id) on delete cascade,
  during tstzrange not null check (not isempty(during) and lower_inc(during) and not upper_inc(during)),
  reason text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists staff_time_off_staff_id_idx on public.staff_time_off (staff_id);
create index if not exists staff_time_off_during_gix on public.staff_time_off using gist (during);

-- Services & combos catalog (money in integer paise).
create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  category text not null default 'General',
  name text not null check (char_length(trim(name)) >= 1),
  description text not null default '',
  price_paise integer not null check (price_paise >= 0),
  duration_minutes integer not null check (duration_minutes between 5 and 480),
  buffer_after_minutes integer not null default 0 check (buffer_after_minutes between 0 and 120),
  required_resource_type_id uuid not null references public.resource_types (id) on delete restrict,
  is_combo boolean not null default false,
  combo_service_ids uuid[] not null default '{}',
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists services_shop_id_idx on public.services (shop_id);
create index if not exists services_active_idx on public.services (shop_id, active);

-- Eligible staff per service with optional price/duration overrides.
create table if not exists public.service_staff (
  service_id uuid not null references public.services (id) on delete cascade,
  staff_id uuid not null references public.staff (id) on delete cascade,
  price_override_paise integer null check (price_override_paise is null or price_override_paise >= 0),
  duration_override_minutes integer null check (duration_override_minutes is null or duration_override_minutes between 5 and 480),
  primary key (service_id, staff_id)
);

-- Automatic status history across shops, resources, and (in Phase 2+) bookings.
create table if not exists public.status_history (
  id bigserial primary key,
  shop_id uuid not null references public.shops (id) on delete cascade,
  entity_type text not null,
  entity_id text not null,
  from_status text null,
  to_status text not null,
  actor_id uuid null references public.profiles (id) on delete set null,
  reason text null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists status_history_shop_entity_idx on public.status_history (shop_id, entity_type, entity_id, created_at desc);

-- Updated-at triggers on new tables.
drop trigger if exists resources_set_updated_at on public.resources;
create trigger resources_set_updated_at
  before update on public.resources
  for each row execute function public.set_updated_at();

drop trigger if exists staff_set_updated_at on public.staff;
create trigger staff_set_updated_at
  before update on public.staff
  for each row execute function public.set_updated_at();

drop trigger if exists services_set_updated_at on public.services;
create trigger services_set_updated_at
  before update on public.services
  for each row execute function public.set_updated_at();

-- Recreate dedicated public views (strictly approved shops only).
drop view if exists public.public_approved_services;
drop view if exists public.public_approved_staff;
drop view if exists public.public_approved_shop_hours;
drop view if exists public.public_approved_shops;

create view public.public_approved_shops
with (security_invoker = false)
as
select
  s.id,
  s.slug,
  s.name,
  s.category,
  s.description,
  s.phone,
  s.address_line,
  s.city,
  s.state,
  s.postal_code,
  s.photos,
  s.timezone,
  s.location,
  s.slot_interval_minutes,
  s.payment_mode,
  s.deposit_type,
  s.deposit_value,
  s.created_at
from public.shops s
where s.status = 'approved';

create view public.public_approved_shop_hours
with (security_invoker = false)
as
select
  h.shop_id,
  h.weekday,
  h.opens_at,
  h.closes_at,
  h.is_closed
from public.shop_hours h
join public.shops s on s.id = h.shop_id
where s.status = 'approved';

create view public.public_approved_services
with (security_invoker = false)
as
select
  sv.id,
  sv.shop_id,
  sv.category,
  sv.name,
  sv.description,
  sv.price_paise,
  sv.duration_minutes,
  sv.buffer_after_minutes,
  sv.required_resource_type_id,
  rt.code as required_resource_type_code,
  rt.display_label as required_resource_type_label,
  sv.is_combo,
  sv.sort_order
from public.services sv
join public.shops s on s.id = sv.shop_id
join public.resource_types rt on rt.id = sv.required_resource_type_id
where s.status = 'approved'
  and sv.active = true;

create view public.public_approved_staff
with (security_invoker = false)
as
select
  st.id,
  st.shop_id,
  st.name,
  st.bio
from public.staff st
join public.shops s on s.id = st.shop_id
where s.status = 'approved'
  and st.active = true;

grant select on public.public_approved_shops to anon, authenticated, service_role;
grant select on public.public_approved_shop_hours to anon, authenticated, service_role;
grant select on public.public_approved_services to anon, authenticated, service_role;
grant select on public.public_approved_staff to anon, authenticated, service_role;

