-- Phase 3 Migration 8: queue_entries, derived resource_live_status view,
-- safe resource block RPC (blocks NEVER cancel bookings), RLS, and Realtime publication.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'queue_state') then
    create type public.queue_state as enum ('waiting', 'called', 'in_service', 'completed', 'no_show');
  end if;
end $$;

create table if not exists public.queue_entries (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  booking_id uuid not null unique references public.bookings (id) on delete cascade,
  token_number integer not null check (token_number > 0),
  queue_date date not null default current_date,
  state public.queue_state not null default 'waiting',
  arrived_at timestamptz not null default now(),
  actual_started_at timestamptz null,
  actual_ended_at timestamptz null,
  estimated_start timestamptz null,
  unique (shop_id, queue_date, token_number)
);
create index if not exists queue_entries_shop_date_idx on public.queue_entries (shop_id, queue_date, token_number);

alter table public.queue_entries enable row level security;
alter table public.queue_entries force row level security;

drop policy if exists "queue_entries_select" on public.queue_entries;
create policy "queue_entries_select" on public.queue_entries for select to authenticated
  using (public.is_admin() or public.is_shop_member(shop_id));

drop policy if exists "queue_entries_manage" on public.queue_entries;
create policy "queue_entries_manage" on public.queue_entries for all to authenticated
  using (public.is_admin() or public.is_shop_member(shop_id))
  with check (public.is_admin() or public.is_shop_member(shop_id));

revoke all on public.queue_entries from anon;

-- Section 3 Rule 6: Derived resource status (NOT a stored column).
-- Priority: maintenance > blocked > occupied (in_service now) > booked (active now/upcoming today) > available.
create or replace view public.resource_live_status
with (security_invoker = true)
as
select
  r.id as resource_id,
  r.shop_id,
  r.resource_type_id,
  rt.code as resource_type_code,
  rt.display_label as resource_type_label,
  rt.is_staff,
  r.name,
  r.active,
  case
    when exists (
      select 1 from public.resource_blocks rb
      where rb.resource_id = r.id
        and rb.kind = 'maintenance'
        and rb.during @> now()
    ) then 'maintenance'
    when exists (
      select 1 from public.resource_blocks rb
      where rb.resource_id = r.id
        and rb.kind = 'manual'
        and rb.during @> now()
    ) then 'blocked'
    when exists (
      select 1 from public.allocations a
      join public.booking_items bi on bi.id = a.booking_item_id
      join public.bookings b on b.id = bi.booking_id
      where a.resource_id = r.id
        and a.active = true
        and b.status = 'in_service'
        and a.during @> now()
    ) then 'occupied'
    when exists (
      select 1 from public.allocations a
      join public.booking_items bi on bi.id = a.booking_item_id
      join public.bookings b on b.id = bi.booking_id
      where a.resource_id = r.id
        and a.active = true
        and b.status in ('held', 'confirmed', 'checked_in')
        and upper(a.during) > now()
        and lower(a.during) < (date_trunc('day', now()) + interval '1 day')
    ) then 'booked'
    else 'available'
  end as derived_status
from public.resources r
join public.resource_types rt on rt.id = r.resource_type_id;

grant select on public.resource_live_status to authenticated;

-- Section 3 Rule 3: Creating a block NEVER silently cancels bookings.
-- Returns JSON { ok: false, affected_bookings: [...] } if any active allocation overlaps.
create or replace function public.create_resource_block_safe(
  p_shop_id uuid,
  p_resource_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_kind public.block_kind,
  p_reason text,
  p_actor_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_range tstzrange := tstzrange(p_starts_at, p_ends_at, '[)');
  v_conflicts jsonb;
  v_block_id uuid;
begin
  if p_starts_at >= p_ends_at then
    raise exception 'Block start must be before end' using errcode = '22023';
  end if;

  if char_length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'A reason is required to block a resource' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_shop_id::text));

  select jsonb_agg(distinct jsonb_build_object(
    'bookingId', b.id,
    'bookingCode', b.booking_code,
    'status', b.status,
    'startsAt', b.starts_at,
    'endsAt', b.ends_at
  ))
  into v_conflicts
  from public.allocations a
  join public.booking_items bi on bi.id = a.booking_item_id
  join public.bookings b on b.id = bi.booking_id
  where a.shop_id = p_shop_id
    and a.resource_id = p_resource_id
    and a.active = true
    and b.status in ('held', 'confirmed', 'checked_in', 'in_service')
    and a.during && v_range;

  if v_conflicts is not null and jsonb_array_length(v_conflicts) > 0 then
    return jsonb_build_object(
      'ok', false,
      'code', 'BLOCK_CONFLICT',
      'affectedBookings', v_conflicts
    );
  end if;

  insert into public.resource_blocks (shop_id, resource_id, during, kind, reason, created_by)
  values (p_shop_id, p_resource_id, v_range, p_kind, trim(p_reason), p_actor_id)
  returning id into v_block_id;

  return jsonb_build_object('ok', true, 'blockId', v_block_id);
end;
$$;

-- Enable Realtime replication for owner dashboard tables where publication exists.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.bookings;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.allocations;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.resource_blocks;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.queue_entries;
    exception when duplicate_object then null;
    end;
  end if;
end $$;

