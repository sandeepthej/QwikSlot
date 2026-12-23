-- Phase 0 pgTAP Suite: Proves strict RLS, cross-shop isolation, role boundaries,
-- privilege-escalation prevention, and audit_log immutability.

begin;

select plan(16);

-- 1. Verify RLS is enabled on all core tables.
select is(
  (select count(*)::int from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname in ('profiles', 'shops', 'shop_members', 'audit_log')
     and c.relrowsecurity = true),
  4,
  'RLS is enabled on profiles, shops, shop_members, and audit_log'
);

-- =============================================================================
-- Anonymous visitor checks
-- =============================================================================
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select is(
  (select count(*)::int from public.shops),
  3,
  'anon sees only the 3 approved shops'
);

select is(
  (select count(*)::int from public.shops where slug = 'velvet-boutique-hyd'),
  0,
  'anon cannot see pending shop velvet-boutique-hyd'
);

select is(
  (select count(*)::int from public.profiles),
  0,
  'anon cannot read profiles'
);

-- =============================================================================
-- Owner 1 checks (must NOT read or mutate Shop B)
-- =============================================================================
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select is(
  (select count(*)::int from public.shops),
  1,
  'Owner 1 sees only 1 shop (their own)'
);

select is(
  (select count(*)::int from public.shops where id = '10000000-0000-4000-8000-000000000002'),
  0,
  'Owner 1 cannot read Owner 2 shop (cross-shop read blocked)'
);

with updated as (
  update public.shops
  set name = 'Hacked Shop B'
  where id = '10000000-0000-4000-8000-000000000002'
  returning id
)
select is(
  (select count(*)::int from updated),
  0,
  'Owner 1 cannot update Owner 2 shop (cross-shop write blocked)'
);

-- Owner 1 cannot escalate their own role to admin.
select throws_ok(
  $$update public.profiles set role = 'admin' where id = '00000000-0000-4000-8000-000000000002'$$,
  '42501',
  'Role escalation is not permitted',
  'Owner 1 cannot self-escalate role to admin'
);

-- =============================================================================
-- Owner 2 checks (owns pending Shop B; must NOT see Shop A)
-- =============================================================================
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000003', true);

select is(
  (select count(*)::int from public.shops where id = '10000000-0000-4000-8000-000000000001'),
  0,
  'Owner 2 cannot read Owner 1 shop'
);

select is(
  (select count(*)::int from public.shops where owner_id = '00000000-0000-4000-8000-000000000003' and slug = 'velvet-boutique-hyd'),
  1,
  'Owner 2 can see their own pending shop'
);

-- =============================================================================
-- Staff 1 checks (member of Shop A)
-- =============================================================================
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000004', true);

select is(
  (select count(*)::int from public.shops where id = '10000000-0000-4000-8000-000000000001'),
  1,
  'Staff 1 can read assigned Shop A'
);

select is(
  (select count(*)::int from public.shops where id = '10000000-0000-4000-8000-000000000002'),
  0,
  'Staff 1 cannot read unassigned Shop B'
);

-- =============================================================================
-- Customer checks
-- =============================================================================
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000005', true);

select is(
  (select count(*)::int from public.shops),
  3,
  'Customer sees only approved shops (unapproved Shop D hidden)'
);

select is(
  (select count(*)::int from public.profiles),
  1,
  'Customer sees only their own profile row'
);

-- =============================================================================
-- Admin checks & audit_log immutability
-- =============================================================================
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);

select is(
  (select count(*)::int from public.shops),
  4,
  'Admin sees all 4 shops across the platform'
);

with deleted as (
  delete from public.audit_log
  returning id
)
select is(
  (select count(*)::int from deleted),
  0,
  'audit_log rows cannot be deleted even by admin'
);

select * from finish();

rollback;

