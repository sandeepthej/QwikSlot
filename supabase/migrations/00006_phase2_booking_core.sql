-- Phase 2 Migration 6: Customers, bookings, booking_items, allocations (with
-- GiST exclusion constraint), resource_blocks, capacity_rules, idempotency_keys,
-- hold expiry helper, and PostGIS nearby discovery RPC.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'booking_source') then
    create type public.booking_source as enum ('online', 'walkin', 'owner');
  end if;

  if not exists (select 1 from pg_type where typname = 'booking_status') then
    create type public.booking_status as enum (
      'held',
      'confirmed',
      'checked_in',
      'in_service',
      'completed',
      'cancelled',
      'no_show',
      'expired'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'payment_status') then
    create type public.payment_status as enum (
      'unpaid',
      'pending',
      'paid',
      'partially_refunded',
      'refunded'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'block_kind') then
    create type public.block_kind as enum ('manual', 'maintenance');
  end if;
end $$;

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid null references public.profiles (id) on delete set null,
  name text not null check (char_length(trim(name)) >= 1),
  phone text not null,
  consent_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (phone)
);

create index if not exists customers_profile_id_idx on public.customers (profile_id);

-- Minimal resource_blocks table (owner UI & conflict resolver arrive in Phase 3).
create table if not exists public.resource_blocks (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  resource_id uuid not null references public.resources (id) on delete cascade,
  during tstzrange not null check (not isempty(during) and lower_inc(during) and not upper_inc(during)),
  kind public.block_kind not null default 'manual',
  reason text not null check (char_length(trim(reason)) >= 1),
  created_by uuid null references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists resource_blocks_shop_id_idx on public.resource_blocks (shop_id);
create index if not exists resource_blocks_resource_during_gix on public.resource_blocks using gist (resource_id, during);

-- Minimal capacity_rules table (quick control & smart release job arrive in Phase 4).
create table if not exists public.capacity_rules (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  resource_type_id uuid not null references public.resource_types (id) on delete cascade,
  weekday smallint null check (weekday is null or weekday between 0 and 6),
  starts_at time null,
  ends_at time null,
  during tstzrange null,
  protected_units integer not null default 0 check (protected_units >= 0),
  release_after_minutes integer not null default 15 check (release_after_minutes >= 0),
  min_notice_for_release_minutes integer not null default 30 check (min_notice_for_release_minutes >= 0),
  mode text not null default 'auto_release' check (mode in ('fixed', 'auto_release')),
  effective_protected_units integer null check (effective_protected_units is null or effective_protected_units >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists capacity_rules_shop_id_idx on public.capacity_rules (shop_id);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  booking_code text not null unique,
  shop_id uuid not null references public.shops (id) on delete restrict,
  customer_id uuid not null references public.customers (id) on delete restrict,
  source public.booking_source not null default 'online',
  status public.booking_status not null default 'held',
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  total_price_paise integer not null check (total_price_paise >= 0),
  total_duration_minutes integer not null check (total_duration_minutes > 0),
  hold_expires_at timestamptz null,
  manage_token_hash text not null,
  payment_status public.payment_status not null default 'unpaid',
  notes text not null default '',
  cancellation_reason text null,
  cancelled_by_role text null,
  preferred_staff_id uuid null references public.staff (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists bookings_shop_starts_idx on public.bookings (shop_id, starts_at);
create index if not exists bookings_customer_idx on public.bookings (customer_id);
create index if not exists bookings_status_hold_idx on public.bookings (status, hold_expires_at) where status = 'held';

create table if not exists public.booking_items (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  service_id uuid not null references public.services (id) on delete restrict,
  staff_id uuid not null references public.staff (id) on delete restrict,
  resource_id uuid not null references public.resources (id) on delete restrict,
  sequence integer not null check (sequence >= 0),
  duration_minutes integer not null check (duration_minutes > 0),
  buffer_after_minutes integer not null default 0 check (buffer_after_minutes >= 0),
  price_paise integer not null check (price_paise >= 0),
  planned_start timestamptz not null,
  planned_end timestamptz not null check (planned_end > planned_start)
);

create index if not exists booking_items_booking_id_idx on public.booking_items (booking_id);

-- CORE INVARIANT (Section 3 Rule 1):
-- NO TWO ACTIVE ALLOCATIONS ON THE SAME RESOURCE MAY EVER OVERLAP.
create table if not exists public.allocations (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  booking_item_id uuid not null references public.booking_items (id) on delete cascade,
  resource_id uuid not null references public.resources (id) on delete restrict,
  during tstzrange not null check (not isempty(during) and lower_inc(during) and not upper_inc(during)),
  active boolean not null default true,
  is_online boolean not null default true,
  created_at timestamptz not null default now(),
  constraint allocations_no_overlap
    exclude using gist (resource_id with =, during with &&)
    where (active = true)
);

create index if not exists allocations_shop_during_gix on public.allocations using gist (shop_id, during) where (active = true);
create index if not exists allocations_booking_item_idx on public.allocations (booking_item_id);

-- Idempotency keys for hold/confirm/cancel/reschedule.
create table if not exists public.idempotency_keys (
  key text not null,
  scope text not null,
  response_status integer not null,
  response_body jsonb not null,
  created_at timestamptz not null default now(),
  primary key (key, scope)
);

-- Updated-at triggers.
drop trigger if exists customers_set_updated_at on public.customers;
create trigger customers_set_updated_at
  before update on public.customers
  for each row execute function public.set_updated_at();

drop trigger if exists bookings_set_updated_at on public.bookings;
create trigger bookings_set_updated_at
  before update on public.bookings
  for each row execute function public.set_updated_at();

-- Automatic status_history trigger on bookings.status transitions.
create or replace function public.log_booking_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.status_history (shop_id, entity_type, entity_id, from_status, to_status, actor_id, reason)
    values (new.shop_id, 'booking', new.id::text, null, new.status::text, auth.uid(), null);
    return new;
  end if;

  if new.status is distinct from old.status then
    insert into public.status_history (shop_id, entity_type, entity_id, from_status, to_status, actor_id, reason)
    values (
      new.shop_id,
      'booking',
      new.id::text,
      old.status::text,
      new.status::text,
      auth.uid(),
      new.cancellation_reason
    );
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_log_status_change on public.bookings;
create trigger bookings_log_status_change
  after insert or update on public.bookings
  for each row execute function public.log_booking_status_change();

-- Release expired holds atomically (callable by pg_cron every minute and inside booking tx).
create or replace function public.release_expired_holds(target_shop_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_released_count integer := 0;
begin
  with expired_bookings as (
    update public.bookings
    set status = 'expired'
    where status = 'held'
      and hold_expires_at is not null
      and hold_expires_at <= now()
      and (target_shop_id is null or shop_id = target_shop_id)
    returning id
  ),
  deactivated as (
    update public.allocations a
    set active = false
    from public.booking_items bi
    join expired_bookings eb on eb.id = bi.booking_id
    where a.booking_item_id = bi.id
      and a.active = true
    returning a.id
  )
  select count(*)::integer into v_released_count from expired_bookings;

  return v_released_count;
end;
$$;

-- PostGIS nearby discovery RPC (strictly approved shops only).
create or replace function public.find_nearby_approved_shops(
  p_lat double precision default null,
  p_lng double precision default null,
  p_radius_km double precision default 25,
  p_category text default null,
  p_city text default null,
  p_max_price_paise integer default null
)
returns table (
  id uuid,
  slug text,
  name text,
  category text,
  description text,
  address_line text,
  city text,
  state text,
  timezone text,
  distance_km double precision,
  min_price_paise integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with origin as (
    select case
      when p_lat is not null and p_lng is not null
      then public.ST_SetSRID(public.ST_MakePoint(p_lng, p_lat), 4326)::public.geography
      else null
    end as pt
  )
  select
    s.id,
    s.slug,
    s.name,
    s.category,
    s.description,
    s.address_line,
    s.city,
    s.state,
    s.timezone,
    case
      when o.pt is not null and s.location is not null
      then round((public.ST_Distance(s.location, o.pt) / 1000.0)::numeric, 2)::double precision
      else null
    end as distance_km,
    (select min(sv.price_paise) from public.services sv where sv.shop_id = s.id and sv.active = true) as min_price_paise
  from public.shops s
  cross join origin o
  where s.status = 'approved'
    and (p_category is null or lower(s.category) = lower(p_category))
    and (p_city is null or lower(s.city) like '%' || lower(p_city) || '%')
    and (
      o.pt is null
      or s.location is null
      or public.ST_DWithin(s.location, o.pt, p_radius_km * 1000.0)
    )
    and (
      p_max_price_paise is null
      or exists (
        select 1 from public.services sv
        where sv.shop_id = s.id and sv.active = true and sv.price_paise <= p_max_price_paise
      )
    )
  order by distance_km asc nulls last, s.name asc;
$$;

grant execute on function public.find_nearby_approved_shops(double precision, double precision, double precision, text, text, integer) to anon, authenticated;

