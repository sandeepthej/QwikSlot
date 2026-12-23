-- Phase 5 Migration 10: Payments ledger, refunds, idempotent webhook_events,
-- notifications outbox, and reconciliation_issues.
-- Never store card details. Money is always integer paise.

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete restrict,
  booking_id uuid not null references public.bookings (id) on delete restrict,
  provider text not null default 'razorpay',
  provider_order_id text not null unique,
  provider_payment_id text null unique,
  amount_paise integer not null check (amount_paise > 0),
  currency text not null default 'INR',
  kind text not null check (kind in ('deposit', 'full')),
  status text not null default 'created' check (status in ('created', 'authorized', 'captured', 'failed', 'refunded')),
  failure_reason text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payments_shop_id_idx on public.payments (shop_id, created_at desc);
create index if not exists payments_booking_id_idx on public.payments (booking_id);

create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments (id) on delete restrict,
  booking_id uuid not null references public.bookings (id) on delete restrict,
  shop_id uuid not null references public.shops (id) on delete restrict,
  provider_refund_id text null unique,
  amount_paise integer not null check (amount_paise > 0),
  reason text not null default '',
  status text not null default 'pending' check (status in ('pending', 'processed', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists refunds_shop_id_idx on public.refunds (shop_id, created_at desc);

-- Idempotent webhook event log: duplicate provider_event_id is strictly rejected.
create table if not exists public.webhook_events (
  id bigserial primary key,
  provider text not null default 'razorpay',
  provider_event_id text not null unique,
  event_type text not null,
  payload jsonb not null,
  processing_status text not null default 'received' check (processing_status in ('received', 'processed', 'ignored', 'failed')),
  received_at timestamptz not null default now(),
  processed_at timestamptz null
);

-- Outbox table for notifications (email, in_app, web_push, whatsapp_link).
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid null references public.shops (id) on delete set null,
  booking_id uuid null references public.bookings (id) on delete set null,
  channel text not null check (channel in ('email', 'in_app', 'web_push', 'whatsapp_link')),
  event_type text not null,
  locale text not null default 'en' check (locale in ('en', 'te', 'hi')),
  recipient text not null,
  template_key text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempts integer not null default 0,
  send_at timestamptz not null default now(),
  next_retry_at timestamptz null,
  sent_at timestamptz null,
  last_error text null,
  created_at timestamptz not null default now()
);
create index if not exists notifications_due_idx on public.notifications (status, send_at) where status = 'pending';

create table if not exists public.reconciliation_issues (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid null references public.payments (id) on delete set null,
  provider_payment_id text null,
  issue_type text not null,
  local_amount_paise integer null,
  gateway_amount_paise integer null,
  details text not null default '',
  resolved boolean not null default false,
  detected_at timestamptz not null default now()
);

drop trigger if exists payments_set_updated_at on public.payments;
create trigger payments_set_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();

drop trigger if exists refunds_set_updated_at on public.refunds;
create trigger refunds_set_updated_at
  before update on public.refunds
  for each row execute function public.set_updated_at();

-- Enable & force RLS on every Phase 5 table.
alter table public.payments enable row level security;
alter table public.refunds enable row level security;
alter table public.webhook_events enable row level security;
alter table public.notifications enable row level security;
alter table public.reconciliation_issues enable row level security;

alter table public.payments force row level security;
alter table public.refunds force row level security;
alter table public.webhook_events force row level security;
alter table public.notifications force row level security;
alter table public.reconciliation_issues force row level security;

drop policy if exists "payments_select" on public.payments;
create policy "payments_select" on public.payments for select to authenticated
  using (public.is_admin() or public.owns_shop(shop_id));

drop policy if exists "refunds_select" on public.refunds;
create policy "refunds_select" on public.refunds for select to authenticated
  using (public.is_admin() or public.owns_shop(shop_id));

drop policy if exists "webhook_events_admin" on public.webhook_events;
create policy "webhook_events_admin" on public.webhook_events for select to authenticated
  using (public.is_admin());

drop policy if exists "notifications_select" on public.notifications;
create policy "notifications_select" on public.notifications for select to authenticated
  using (public.is_admin() or (shop_id is not null and public.owns_shop(shop_id)));

drop policy if exists "reconciliation_admin" on public.reconciliation_issues;
create policy "reconciliation_admin" on public.reconciliation_issues for select to authenticated
  using (public.is_admin());

revoke all on public.payments, public.refunds, public.webhook_events, public.notifications, public.reconciliation_issues from anon;

