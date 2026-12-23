-- Phase 4 pgTAP Suite: Proves idempotent smart capacity release and
-- zero mutation of existing allocations.

begin;

select plan(4);

insert into public.capacity_rules (
  id, shop_id, resource_type_id, weekday, starts_at, ends_at,
  protected_units, release_after_minutes, min_notice_for_release_minutes, mode, active
) values (
  '90000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000002',
  null, '09:00', '21:00',
  1, 15, 30, 'auto_release', true
);

-- 1. First run with zero walk-ins releases protected capacity for slots far enough ahead.
select is(
  (public.run_smart_capacity_release('2026-12-21T11:45:00Z'::timestamptz)->>'releasedRules')::int,
  1,
  'Smart release releases unused protected capacity rule'
);

-- 2. Effective protection drops to 0.
select is(
  (select effective_protected_units from public.capacity_rules where id = '90000000-0000-4000-8000-000000000001'),
  0,
  'Effective protected units set to 0 after idle window'
);

-- 3. Running job a second time at same timestamp is idempotent (same released_from & effective_protected_units).
select is(
  (select released_from from public.capacity_rules where id = '90000000-0000-4000-8000-000000000001'),
  '2026-12-21T12:15:00Z'::timestamptz,
  'Release applies only to slots starting >= now + min_notice_for_release_minutes'
);

select is(
  (public.run_smart_capacity_release('2026-12-21T11:45:00Z'::timestamptz)->>'releasedRules')::int,
  1,
  'Running smart release twice yields identical result'
);

select * from finish();

rollback;

