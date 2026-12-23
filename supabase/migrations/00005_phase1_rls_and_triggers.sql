-- Phase 1 Migration 5: RLS policies for catalog tables and automatic
-- status_history / audit_log triggers.

-- Helper to resolve shop_id for staff-scoped child tables without policy recursion.
create or replace function public.staff_shop_id(target_staff_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select st.shop_id
  from public.staff st
  where st.id = target_staff_id;
$$;

create or replace function public.service_shop_id(target_service_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select sv.shop_id
  from public.services sv
  where sv.id = target_service_id;
$$;

-- Prevent owners from self-approving their own shop (belt-and-suspenders alongside RLS).
create or replace function public.prevent_shop_self_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
begin
  if new.status is distinct from old.status then
    if jwt_role = 'service_role' or current_user in ('postgres', 'supabase_admin') then
      return new;
    end if;

    if not public.is_admin() then
      raise exception 'Only platform admins can change shop approval status' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists shops_prevent_self_approval on public.shops;
create trigger shops_prevent_self_approval
  before update on public.shops
  for each row execute function public.prevent_shop_self_approval();

-- Automatically write status_history + audit_log when shops.status changes.
create or replace function public.log_shop_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.status_history (shop_id, entity_type, entity_id, from_status, to_status, actor_id, reason)
    values (new.id, 'shop', new.id::text, null, new.status::text, auth.uid(), new.review_note);
    return new;
  end if;

  if new.status is distinct from old.status then
    insert into public.status_history (shop_id, entity_type, entity_id, from_status, to_status, actor_id, reason)
    values (new.id, 'shop', new.id::text, old.status::text, new.status::text, auth.uid(), new.review_note);

    insert into public.audit_log (shop_id, actor_id, action, entity_type, entity_id, metadata)
    values (
      new.id,
      auth.uid(),
      'shop.status.' || new.status::text,
      'shop',
      new.id::text,
      jsonb_build_object('from', old.status::text, 'to', new.status::text, 'reason', new.review_note)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists shops_log_status_change on public.shops;
create trigger shops_log_status_change
  after insert or update on public.shops
  for each row execute function public.log_shop_status_change();

-- Automatically write audit_log on services and resources mutations.
create or replace function public.log_catalog_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shop_id uuid;
  v_entity_id text;
  v_payload jsonb;
begin
  if tg_op = 'DELETE' then
    v_shop_id := old.shop_id;
    v_entity_id := old.id::text;
    v_payload := jsonb_build_object('name', old.name);
  else
    v_shop_id := new.shop_id;
    v_entity_id := new.id::text;
    v_payload := jsonb_build_object('name', new.name, 'active', new.active);
  end if;

  insert into public.audit_log (shop_id, actor_id, action, entity_type, entity_id, metadata)
  values (
    v_shop_id,
    auth.uid(),
    tg_table_name || '.' || lower(tg_op),
    tg_table_name,
    v_entity_id,
    v_payload
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists services_audit_trigger on public.services;
create trigger services_audit_trigger
  after insert or update or delete on public.services
  for each row execute function public.log_catalog_audit();

drop trigger if exists resources_audit_trigger on public.resources;
create trigger resources_audit_trigger
  after insert or update or delete on public.resources
  for each row execute function public.log_catalog_audit();

-- Enable and force RLS on every Phase 1 table.
alter table public.shop_hours enable row level security;
alter table public.shop_closures enable row level security;
alter table public.resource_types enable row level security;
alter table public.resources enable row level security;
alter table public.staff enable row level security;
alter table public.staff_hours enable row level security;
alter table public.staff_breaks enable row level security;
alter table public.staff_time_off enable row level security;
alter table public.services enable row level security;
alter table public.service_staff enable row level security;
alter table public.status_history enable row level security;

alter table public.shop_hours force row level security;
alter table public.shop_closures force row level security;
alter table public.resource_types force row level security;
alter table public.resources force row level security;
alter table public.staff force row level security;
alter table public.staff_hours force row level security;
alter table public.staff_breaks force row level security;
alter table public.staff_time_off force row level security;
alter table public.services force row level security;
alter table public.service_staff force row level security;
alter table public.status_history force row level security;

-- Helper policies: shop-scoped tables (readable by shop members/owners/admins; writable by owner/admin).
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'shop_hours', 'shop_closures', 'resource_types', 'resources', 'staff', 'services'
  ] loop
    execute format('drop policy if exists "%1$s_select" on public.%1$I', tbl);
    execute format(
      'create policy "%1$s_select" on public.%1$I for select to authenticated using (public.is_admin() or public.is_shop_member(shop_id))',
      tbl
    );

    execute format('drop policy if exists "%1$s_manage" on public.%1$I', tbl);
    execute format(
      'create policy "%1$s_manage" on public.%1$I for all to authenticated using (public.is_admin() or public.owns_shop(shop_id)) with check (public.is_admin() or public.owns_shop(shop_id))',
      tbl
    );

    execute format('revoke all on public.%1$I from anon', tbl);
  end loop;
end $$;

-- Staff child tables (hours, breaks, time_off).
do $$
declare
  tbl text;
begin
  foreach tbl in array array['staff_hours', 'staff_breaks', 'staff_time_off'] loop
    execute format('drop policy if exists "%1$s_select" on public.%1$I', tbl);
    execute format(
      'create policy "%1$s_select" on public.%1$I for select to authenticated using (public.is_admin() or public.is_shop_member(public.staff_shop_id(staff_id)))',
      tbl
    );

    execute format('drop policy if exists "%1$s_manage" on public.%1$I', tbl);
    execute format(
      'create policy "%1$s_manage" on public.%1$I for all to authenticated using (public.is_admin() or public.owns_shop(public.staff_shop_id(staff_id))) with check (public.is_admin() or public.owns_shop(public.staff_shop_id(staff_id)))',
      tbl
    );

    execute format('revoke all on public.%1$I from anon', tbl);
  end loop;
end $$;

-- service_staff policies.
drop policy if exists "service_staff_select" on public.service_staff;
create policy "service_staff_select" on public.service_staff for select to authenticated
  using (public.is_admin() or public.is_shop_member(public.service_shop_id(service_id)));

drop policy if exists "service_staff_manage" on public.service_staff;
create policy "service_staff_manage" on public.service_staff for all to authenticated
  using (public.is_admin() or public.owns_shop(public.service_shop_id(service_id)))
  with check (public.is_admin() or public.owns_shop(public.service_shop_id(service_id)));

revoke all on public.service_staff from anon;

-- status_history policies (read-only for owner/admin; immutable for app roles).
drop policy if exists "status_history_select" on public.status_history;
create policy "status_history_select" on public.status_history for select to authenticated
  using (public.is_admin() or public.is_shop_member(shop_id));

revoke all on public.status_history from anon;
revoke insert, update, delete on public.status_history from authenticated;

