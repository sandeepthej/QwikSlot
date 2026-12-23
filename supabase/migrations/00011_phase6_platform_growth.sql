-- Phase 6 Migration 11: Plans, subscriptions, feature_flags, and support complaints.

create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code in ('free', 'pro', 'enterprise')),
  name text not null,
  monthly_price_paise integer not null check (monthly_price_paise >= 0),
  features jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null unique references public.shops (id) on delete cascade,
  plan_id uuid not null references public.plans (id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'past_due', 'cancelled')),
  started_at timestamptz not null default now(),
  ends_at timestamptz null,
  updated_at timestamptz not null default now()
);

create table if not exists public.feature_flags (
  key text primary key,
  enabled boolean not null default true,
  min_plan_code text not null default 'free' check (min_plan_code in ('free', 'pro', 'enterprise')),
  description text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.complaints (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid null references public.shops (id) on delete set null,
  reporter_id uuid null references public.profiles (id) on delete set null,
  reporter_contact text not null default '',
  subject text not null check (char_length(trim(subject)) >= 3),
  message text not null check (char_length(trim(message)) >= 5),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'closed')),
  assigned_to uuid null references public.profiles (id) on delete set null,
  replies jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists complaints_status_idx on public.complaints (status, created_at desc);

-- Seed default plans & feature flags safely.
insert into public.plans (code, name, monthly_price_paise, features) values
  ('free', 'Free Starter', 0, '["online_booking","walkin_queue","basic_reports"]'::jsonb),
  ('pro',  'Pro Studio',   99900, '["online_booking","walkin_queue","basic_reports","csv_reports","dynamic_capacity_advanced","gst_receipts","custom_branding"]'::jsonb)
on conflict (code) do nothing;

insert into public.feature_flags (key, enabled, min_plan_code, description) values
  ('online_booking',            true, 'free', 'Public booking wizard and slot search'),
  ('walkin_queue',              true, 'free', 'Walk-in queue and token management'),
  ('csv_reports',               true, 'pro',  'Downloadable CSV analytics reports'),
  ('dynamic_capacity_advanced', true, 'pro',  'Advanced recurring capacity protection rules'),
  ('gst_receipts',              true, 'pro',  'Custom GSTIN line items on PDF receipts')
on conflict (key) do nothing;

drop trigger if exists subscriptions_set_updated_at on public.subscriptions;
create trigger subscriptions_set_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

drop trigger if exists complaints_set_updated_at on public.complaints;
create trigger complaints_set_updated_at
  before update on public.complaints
  for each row execute function public.set_updated_at();

-- Enable & force RLS on all Phase 6 tables.
alter table public.plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.feature_flags enable row level security;
alter table public.complaints enable row level security;

alter table public.plans force row level security;
alter table public.subscriptions force row level security;
alter table public.feature_flags force row level security;
alter table public.complaints force row level security;

drop policy if exists "plans_read_all" on public.plans;
create policy "plans_read_all" on public.plans for select to anon, authenticated using (active = true);

drop policy if exists "feature_flags_read_auth" on public.feature_flags;
create policy "feature_flags_read_auth" on public.feature_flags for select to authenticated using (true);

drop policy if exists "feature_flags_admin_manage" on public.feature_flags;
create policy "feature_flags_admin_manage" on public.feature_flags for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "subscriptions_select" on public.subscriptions;
create policy "subscriptions_select" on public.subscriptions for select to authenticated
  using (public.is_admin() or public.owns_shop(shop_id));

drop policy if exists "complaints_select" on public.complaints;
create policy "complaints_select" on public.complaints for select to authenticated
  using (public.is_admin() or reporter_id = auth.uid() or (shop_id is not null and public.owns_shop(shop_id)));

drop policy if exists "complaints_insert_auth" on public.complaints;
create policy "complaints_insert_auth" on public.complaints for insert to authenticated
  with check (reporter_id = auth.uid());

drop policy if exists "complaints_admin_manage" on public.complaints;
create policy "complaints_admin_manage" on public.complaints for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke insert, update, delete on public.plans, public.subscriptions, public.feature_flags, public.complaints from anon;

