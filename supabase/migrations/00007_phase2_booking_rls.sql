-- Phase 2 Migration 7: Row Level Security for booking, allocation, customer,
-- block, capacity rule, and idempotency tables.

alter table public.customers enable row level security;
alter table public.resource_blocks enable row level security;
alter table public.capacity_rules enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_items enable row level security;
alter table public.allocations enable row level security;
alter table public.idempotency_keys enable row level security;

alter table public.customers force row level security;
alter table public.resource_blocks force row level security;
alter table public.capacity_rules force row level security;
alter table public.bookings force row level security;
alter table public.booking_items force row level security;
alter table public.allocations force row level security;
alter table public.idempotency_keys force row level security;

-- Customers: users read own row; admins read all; owners see customers who booked with their shop.
drop policy if exists "customers_select" on public.customers;
create policy "customers_select" on public.customers for select to authenticated
  using (
    public.is_admin()
    or profile_id = auth.uid()
    or exists (
      select 1 from public.bookings b
      where b.customer_id = customers.id
        and public.is_shop_member(b.shop_id)
    )
  );
revoke all on public.customers from anon;

-- Resource blocks & capacity rules: shop-scoped.
drop policy if exists "resource_blocks_select" on public.resource_blocks;
create policy "resource_blocks_select" on public.resource_blocks for select to authenticated
  using (public.is_admin() or public.is_shop_member(shop_id));

drop policy if exists "resource_blocks_manage" on public.resource_blocks;
create policy "resource_blocks_manage" on public.resource_blocks for all to authenticated
  using (public.is_admin() or public.owns_shop(shop_id))
  with check (public.is_admin() or public.owns_shop(shop_id));
revoke all on public.resource_blocks from anon;

drop policy if exists "capacity_rules_select" on public.capacity_rules;
create policy "capacity_rules_select" on public.capacity_rules for select to authenticated
  using (public.is_admin() or public.is_shop_member(shop_id));

drop policy if exists "capacity_rules_manage" on public.capacity_rules;
create policy "capacity_rules_manage" on public.capacity_rules for all to authenticated
  using (public.is_admin() or public.owns_shop(shop_id))
  with check (public.is_admin() or public.owns_shop(shop_id));
revoke all on public.capacity_rules from anon;

-- Bookings: strict shop isolation + customer sees own only.
drop policy if exists "bookings_select" on public.bookings;
create policy "bookings_select" on public.bookings for select to authenticated
  using (
    public.is_admin()
    or public.is_shop_member(shop_id)
    or exists (
      select 1 from public.customers c
      where c.id = bookings.customer_id and c.profile_id = auth.uid()
    )
  );
revoke all on public.bookings from anon;

drop policy if exists "booking_items_select" on public.booking_items;
create policy "booking_items_select" on public.booking_items for select to authenticated
  using (
    exists (
      select 1 from public.bookings b
      where b.id = booking_items.booking_id
        and (
          public.is_admin()
          or public.is_shop_member(b.shop_id)
          or exists (
            select 1 from public.customers c
            where c.id = b.customer_id and c.profile_id = auth.uid()
          )
        )
    )
  );
revoke all on public.booking_items from anon;

drop policy if exists "allocations_select" on public.allocations;
create policy "allocations_select" on public.allocations for select to authenticated
  using (public.is_admin() or public.is_shop_member(shop_id));
revoke all on public.allocations from anon;

-- idempotency_keys: API service-role only.
revoke all on public.idempotency_keys from anon, authenticated;

