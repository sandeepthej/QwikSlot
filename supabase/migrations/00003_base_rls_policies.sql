-- Phase 0 Migration 3: Helper authorization functions and strict Row Level Security policies.

create or replace function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_user_role() = 'admin', false);
$$;

create or replace function public.owns_shop(target_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.shops s
    where s.id = target_shop_id
      and s.owner_id = auth.uid()
  );
$$;

create or replace function public.is_shop_member(target_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.shop_members sm
    where sm.shop_id = target_shop_id
      and sm.profile_id = auth.uid()
      and sm.active = true
  ) or public.owns_shop(target_shop_id);
$$;

-- Enable RLS on EVERY table in public.
alter table public.profiles enable row level security;
alter table public.shops enable row level security;
alter table public.shop_members enable row level security;
alter table public.audit_log enable row level security;

-- Force RLS even for table owners where appropriate (except superuser/service_role).
alter table public.profiles force row level security;
alter table public.shops force row level security;
alter table public.shop_members force row level security;
alter table public.audit_log force row level security;

-- =============================================================================
-- profiles policies
-- =============================================================================
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- =============================================================================
-- shops policies (strict shop isolation)
-- =============================================================================
drop policy if exists "shops_select_public_approved" on public.shops;
create policy "shops_select_public_approved"
  on public.shops for select
  to anon
  using (status = 'approved');

drop policy if exists "shops_select_authenticated" on public.shops;
create policy "shops_select_authenticated"
  on public.shops for select
  to authenticated
  using (
    public.is_admin()
    or owner_id = auth.uid()
    or public.is_shop_member(id)
    or (public.current_user_role() = 'customer' and status = 'approved')
  );

drop policy if exists "shops_insert_owner_or_admin" on public.shops;
create policy "shops_insert_owner_or_admin"
  on public.shops for insert
  to authenticated
  with check (
    public.is_admin()
    or (
      public.current_user_role() = 'owner'
      and owner_id = auth.uid()
      and status = 'pending'
    )
  );

create or replace function public.current_shop_status(target_shop_id uuid)
returns public.shop_status
language sql
stable
security definer
set search_path = ''
as $$
  select s.status
  from public.shops s
  where s.id = target_shop_id;
$$;

drop policy if exists "shops_update_owner_or_admin" on public.shops;
create policy "shops_update_owner_or_admin"
  on public.shops for update
  to authenticated
  using (public.is_admin() or owner_id = auth.uid())
  with check (
    public.is_admin()
    or (
      owner_id = auth.uid()
      and status = public.current_shop_status(id)
    )
  );

-- =============================================================================
-- shop_members policies
-- =============================================================================
drop policy if exists "shop_members_select" on public.shop_members;
create policy "shop_members_select"
  on public.shop_members for select
  to authenticated
  using (
    public.is_admin()
    or profile_id = auth.uid()
    or public.owns_shop(shop_id)
  );

drop policy if exists "shop_members_manage_owner_or_admin" on public.shop_members;
create policy "shop_members_manage_owner_or_admin"
  on public.shop_members for all
  to authenticated
  using (public.is_admin() or public.owns_shop(shop_id))
  with check (public.is_admin() or public.owns_shop(shop_id));

-- =============================================================================
-- audit_log policies (read-only for owner/admin; immutable)
-- =============================================================================
drop policy if exists "audit_log_select" on public.audit_log;
create policy "audit_log_select"
  on public.audit_log for select
  to authenticated
  using (
    public.is_admin()
    or (shop_id is not null and public.owns_shop(shop_id))
  );

drop policy if exists "audit_log_insert_authenticated" on public.audit_log;
create policy "audit_log_insert_authenticated"
  on public.audit_log for insert
  to authenticated
  with check (
    public.is_admin()
    or actor_id = auth.uid()
  );

-- Ensure anon has no write privileges anywhere in public.
revoke insert, update, delete on public.profiles, public.shops, public.shop_members, public.audit_log from anon;
revoke update, delete on public.audit_log from authenticated;
