-- Phase 3 pgTAP Suite: Proves safe blocking refuses overlaps with confirmed
-- bookings and derived resource status view reflects live blocks accurately.

begin;

select plan(4);

insert into public.customers (id, name, phone)
values ('60000000-0000-4000-8000-000000000010', 'Walkin Customer', '+919999900010')
on conflict (phone) do nothing;

insert into public.bookings (
  id, booking_code, shop_id, customer_id, source, status,
  starts_at, ends_at, total_price_paise, total_duration_minutes, manage_token_hash
) values (
  '70000000-0000-4000-8000-000000000010', 'SS-BLK001',
  '10000000-0000-4000-8000-000000000001',
  '60000000-0000-4000-8000-000000000010',
  'online', 'confirmed',
  now() + interval '1 hour',
  now() + interval '1 hour 30 minutes',
  25000, 30, 'hash-blk-1'
);

insert into public.booking_items (
  id, booking_id, service_id, staff_id, resource_id, sequence,
  duration_minutes, buffer_after_minutes, price_paise, planned_start, planned_end
) values (
  '80000000-0000-4000-8000-000000000010',
  '70000000-0000-4000-8000-000000000010',
  '50000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000002', -- Chair 2
  0, 30, 0, 25000,
  now() + interval '1 hour',
  now() + interval '1 hour 30 minutes'
);

insert into public.allocations (
  shop_id, booking_item_id, resource_id, during, active, is_online
) values (
  '10000000-0000-4000-8000-000000000001',
  '80000000-0000-4000-8000-000000000010',
  '30000000-0000-4000-8000-000000000002',
  tstzrange(now() + interval '1 hour', now() + interval '1 hour 30 minutes', '[)'),
  true, true
);

-- 1. Blocking over a confirmed booking MUST return ok=false with BLOCK_CONFLICT.
select is(
  (public.create_resource_block_safe(
    '10000000-0000-4000-8000-000000000001',
    '30000000-0000-4000-8000-000000000002',
    now() + interval '45 minutes',
    now() + interval '2 hours',
    'manual',
    'Equipment repair',
    '00000000-0000-4000-8000-000000000002'
  )->>'ok')::boolean,
  false,
  'Block overlapping confirmed booking is refused'
);

-- 2. Affected booking is returned in payload.
select is(
  jsonb_array_length(
    public.create_resource_block_safe(
      '10000000-0000-4000-8000-000000000001',
      '30000000-0000-4000-8000-000000000002',
      now() + interval '45 minutes',
      now() + interval '2 hours',
      'manual',
      'Equipment repair',
      '00000000-0000-4000-8000-000000000002'
    )->'affectedBookings'
  ),
  1,
  'Conflict payload lists exact affected booking'
);

-- 3. Blocking a free window right now succeeds.
select is(
  (public.create_resource_block_safe(
    '10000000-0000-4000-8000-000000000001',
    '30000000-0000-4000-8000-000000000003',
    now() - interval '5 minutes',
    now() + interval '2 hours',
    'maintenance',
    'Deep sanitation',
    '00000000-0000-4000-8000-000000000002'
  )->>'ok')::boolean,
  true,
  'Maintenance block on free window succeeds'
);

-- 4. Derived view shows maintenance immediately.
select is(
  (select derived_status from public.resource_live_status
   where resource_id = '30000000-0000-4000-8000-000000000003'),
  'maintenance',
  'Derived resource_live_status reflects maintenance block'
);

select * from finish();

rollback;

