-- Phase 2 pgTAP Suite: Proves PostgreSQL GiST exclusion constraint blocks
-- double-bookings, adjacent half-open ranges succeed, expired hold release frees
-- resources, and cross-shop booking isolation holds.

begin;

select plan(6);

-- Seed a customer + held booking + allocation directly as superuser.
insert into public.customers (id, name, phone)
values ('60000000-0000-4000-8000-000000000001', 'Test Customer', '+919999900001');

insert into public.bookings (
  id, booking_code, shop_id, customer_id, source, status,
  starts_at, ends_at, total_price_paise, total_duration_minutes,
  hold_expires_at, manage_token_hash
) values (
  '70000000-0000-4000-8000-000000000001', 'SS-TEST01',
  '10000000-0000-4000-8000-000000000001',
  '60000000-0000-4000-8000-000000000001',
  'online', 'held',
  '2026-12-22T04:30:00Z', '2026-12-22T05:00:00Z',
  25000, 30,
  now() - interval '2 minutes', -- already expired!
  'hash-1'
);

insert into public.booking_items (
  id, booking_id, service_id, staff_id, resource_id, sequence,
  duration_minutes, buffer_after_minutes, price_paise, planned_start, planned_end
) values (
  '80000000-0000-4000-8000-000000000001',
  '70000000-0000-4000-8000-000000000001',
  '50000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000001',
  0, 30, 0, 25000,
  '2026-12-22T04:30:00Z', '2026-12-22T05:00:00Z'
);

insert into public.allocations (
  shop_id, booking_item_id, resource_id, during, active, is_online
) values (
  '10000000-0000-4000-8000-000000000001',
  '80000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000001',
  tstzrange('2026-12-22T04:30:00Z', '2026-12-22T05:00:00Z', '[)'),
  true, true
);

-- 1. Overlapping active allocation MUST fail with exclusion_violation (23P01).
select throws_ok(
  $$insert into public.allocations (shop_id, booking_item_id, resource_id, during, active, is_online)
    values (
      '10000000-0000-4000-8000-000000000001',
      '80000000-0000-4000-8000-000000000001',
      '30000000-0000-4000-8000-000000000001',
      tstzrange('2026-12-22T04:45:00Z', '2026-12-22T05:15:00Z', '[)'),
      true, true
    )$$,
  '23P01',
  null,
  'GiST exclusion constraint rejects overlapping active allocation on same resource'
);

-- 2. Adjacent half-open range [05:00, 05:30) MUST succeed.
select lives_ok(
  $$insert into public.allocations (shop_id, booking_item_id, resource_id, during, active, is_online)
    values (
      '10000000-0000-4000-8000-000000000001',
      '80000000-0000-4000-8000-000000000001',
      '30000000-0000-4000-8000-000000000001',
      tstzrange('2026-12-22T05:00:00Z', '2026-12-22T05:30:00Z', '[)'),
      true, true
    )$$,
  'Adjacent half-open allocation succeeds without conflict'
);

-- 3. status_history recorded initial booking creation.
select is(
  (select count(*)::int from public.status_history
   where entity_type = 'booking'
     and entity_id = '70000000-0000-4000-8000-000000000001'
     and to_status = 'held'),
  1,
  'Booking creation writes status_history automatically'
);

-- 4. release_expired_holds expires stale booking and deactivates its allocations.
select is(
  public.release_expired_holds('10000000-0000-4000-8000-000000000001'),
  1,
  'release_expired_holds expires 1 stale hold'
);

select is(
  (select count(*)::int from public.allocations
   where booking_item_id = '80000000-0000-4000-8000-000000000001'
     and active = true),
  0,
  'Expired hold allocations are deactivated automatically'
);

-- 5. Cross-shop isolation: Owner 2 CANNOT read Shop A booking.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000003', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select is(
  (select count(*)::int from public.bookings where shop_id = '10000000-0000-4000-8000-000000000001'),
  0,
  'Owner 2 cannot read Shop A bookings'
);

select * from finish();

rollback;

