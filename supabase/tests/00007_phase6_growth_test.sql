-- Phase 6 pgTAP Suite: Proves plans & feature flags seeded, complaint isolation,
-- and admin-only management of feature_flags.

begin;

select plan(4);

-- 1. Free and Pro plans are seeded.
select is(
  (select count(*)::int from public.plans where code in ('free', 'pro')),
  2,
  'Default free and pro plans are seeded'
);

-- 2. Pro-only feature flag exists.
select is(
  (select min_plan_code from public.feature_flags where key = 'csv_reports'),
  'pro',
  'csv_reports requires pro plan'
);

-- 3. Non-admin owner cannot modify feature_flags.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

with attempt as (
  update public.feature_flags set min_plan_code = 'free' where key = 'csv_reports' returning key
)
select is(
  (select count(*)::int from attempt),
  0,
  'Owner cannot downgrade Pro feature flag requirement'
);

-- 4. Anonymous cannot read complaints.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select is(
  (select count(*)::int from public.complaints),
  0,
  'anon cannot read support complaints'
);

select * from finish();

rollback;

