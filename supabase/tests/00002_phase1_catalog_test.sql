-- Phase 1 pgTAP Suite: Proves unapproved shops stay hidden publicly, cross-shop
-- catalog isolation holds, owners cannot self-approve, and audit/status triggers fire.

begin;

select plan(12);

-- 1. Unapproved shop (Velvet Boutique) NEVER appears in public views.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select is(
  (select count(*)::int from public.public_approved_shops),
  3,
  'anon sees exactly 3 approved demo shops'
);

select is(
  (select count(*)::int from public.public_approved_shops where slug = 'velvet-boutique-hyd'),
  0,
  'pending shop never appears in public_approved_shops'
);

select is(
  (select count(*)::int from public.public_approved_services where shop_id = '10000000-0000-4000-8000-000000000004'),
  0,
  'services belonging to a pending shop never appear publicly'
);

select is(
  (select count(*)::int from public.public_approved_staff where shop_id = '10000000-0000-4000-8000-000000000004'),
  0,
  'staff belonging to a pending shop never appear publicly'
);

-- 2. Owner 1 cross-shop isolation on services & resources.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select is(
  (select count(*)::int from public.services where shop_id = '10000000-0000-4000-8000-000000000002'),
  0,
  'Owner 1 cannot read Shop B services'
);

select is(
  (select count(*)::int from public.resources where shop_id = '10000000-0000-4000-8000-000000000002'),
  0,
  'Owner 1 cannot read Shop B resources'
);

-- 3. Owner 2 cannot self-approve pending Shop D.
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000003', true);

select throws_ok(
  $$update public.shops set status = 'approved' where id = '10000000-0000-4000-8000-000000000004'$$,
  '42501',
  null,
  'Owner 2 cannot self-approve their pending shop'
);

-- 4. Owner 1 adding a service writes an audit_log entry automatically.
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);

insert into public.services (
  shop_id, category, name, price_paise, duration_minutes, required_resource_type_id
) values (
  '10000000-0000-4000-8000-000000000001',
  'Beard',
  'Beard Color Test',
  20000,
  20,
  '20000000-0000-4000-8000-000000000002'
);

select is(
  (select count(*)::int from public.audit_log
   where shop_id = '10000000-0000-4000-8000-000000000001'
     and entity_type = 'services'
     and action = 'services.insert'
     and metadata->>'name' = 'Beard Color Test'),
  1,
  'Inserting a service automatically writes audit_log'
);

-- 5. Admin approves Shop D -> status_history and audit_log automatically written & becomes visible publicly.
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);

update public.shops
set status = 'approved',
    review_note = 'Verified details and location',
    approved_at = now(),
    approved_by = '00000000-0000-4000-8000-000000000001'
where id = '10000000-0000-4000-8000-000000000004';

select is(
  (select count(*)::int from public.status_history
   where shop_id = '10000000-0000-4000-8000-000000000004'
     and from_status = 'pending'
     and to_status = 'approved'),
  1,
  'Admin approval writes status_history transition row'
);

select is(
  (select count(*)::int from public.audit_log
   where shop_id = '10000000-0000-4000-8000-000000000004'
     and action = 'shop.status.approved'),
  1,
  'Admin approval writes audit_log entry'
);

select is(
  (select count(*)::int from public.public_approved_shops where slug = 'velvet-boutique-hyd'),
  1,
  'Approved boutique becomes visible in public_approved_shops'
);

-- 6. Verify status_history cannot be deleted by authenticated users.
with deleted as (
  delete from public.status_history
  returning id
)
select is(
  (select count(*)::int from deleted),
  0,
  'status_history is immutable for authenticated roles'
);

select * from finish();

rollback;

