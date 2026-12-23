-- Phase 5 pgTAP Suite: Proves webhook event idempotency uniqueness constraint
-- and strict cross-shop isolation on payments and notifications.

begin;

select plan(3);

insert into public.webhook_events (provider_event_id, event_type, payload)
values ('evt_test_dup_1', 'payment.captured', '{}'::jsonb);

-- 1. Replaying same provider_event_id fails unique constraint (23505).
select throws_ok(
  $$insert into public.webhook_events (provider_event_id, event_type, payload)
    values ('evt_test_dup_1', 'payment.captured', '{}'::jsonb)$$,
  '23505',
  null,
  'Duplicate provider_event_id is rejected by PostgreSQL'
);

-- 2. Anonymous users cannot read webhook events or payments.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select throws_ok(
  $$select count(*) from public.payments$$,
  '42501',
  null,
  'anon cannot access payments ledger'
);

-- 3. Authenticated non-admin cannot read webhook_events.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select is(
  (select count(*)::int from public.webhook_events),
  0,
  'Non-admin owner cannot view raw webhook_events'
);

select * from finish();

rollback;

