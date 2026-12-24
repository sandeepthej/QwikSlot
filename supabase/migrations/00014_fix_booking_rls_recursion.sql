-- Migration 14: Break mutual RLS recursion between customers and bookings/booking_items
-- by using a SECURITY DEFINER helper with locked search_path.

create or replace function public.is_own_customer(p_customer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.customers c
    where c.id = p_customer_id
      and c.profile_id = auth.uid()
  );
$$;

grant execute on function public.is_own_customer(uuid) to authenticated;

drop policy if exists "bookings_select" on public.bookings;
create policy "bookings_select" on public.bookings for select to authenticated
  using (
    public.is_admin()
    or public.is_shop_member(shop_id)
    or public.is_own_customer(customer_id)
  );

drop policy if exists "booking_items_select" on public.booking_items;
create policy "booking_items_select" on public.booking_items for select to authenticated
  using (
    exists (
      select 1 from public.bookings b
      where b.id = booking_items.booking_id
        and (
          public.is_admin()
          or public.is_shop_member(b.shop_id)
          or public.is_own_customer(b.customer_id)
        )
    )
  );

