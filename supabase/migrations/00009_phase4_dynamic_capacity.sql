-- Phase 4 Migration 9: Smart release columns, idempotent capacity release job,
-- and guarded pg_cron schedule (every minute where pg_cron is installed).

alter table public.capacity_rules
  add column if not exists released_from timestamptz null,
  add column if not exists last_evaluated_at timestamptz null;

-- Idempotent smart release function (Section 6).
-- Never moves or alters existing allocations!
-- Running it twice at the same timestamp produces the exact same state.
create or replace function public.run_smart_capacity_release(p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rule record;
  v_waiting_walkins integer;
  v_recent_walkins integer;
  v_new_effective integer;
  v_new_released_from timestamptz;
  v_released_count integer := 0;
  v_protected_count integer := 0;
begin
  for v_rule in
    select *
    from public.capacity_rules
    where active = true
      and mode = 'auto_release'
    order by id
  loop
    -- Check if any walk-in is currently waiting/in_service OR arrived inside release_after_minutes.
    select count(*)::integer into v_waiting_walkins
    from public.bookings b
    where b.shop_id = v_rule.shop_id
      and b.source = 'walkin'
      and b.status in ('confirmed', 'checked_in', 'in_service')
      and b.ends_at > p_now;

    select count(*)::integer into v_recent_walkins
    from public.bookings b
    where b.shop_id = v_rule.shop_id
      and b.source = 'walkin'
      and b.created_at > (p_now - make_interval(mins => v_rule.release_after_minutes))
      and b.status <> 'cancelled';

    if v_waiting_walkins = 0 and v_recent_walkins = 0 then
      v_new_effective := 0;
      v_new_released_from := p_now + make_interval(mins => v_rule.min_notice_for_release_minutes);
      v_released_count := v_released_count + 1;
    else
      v_new_effective := v_rule.protected_units;
      v_new_released_from := null;
      v_protected_count := v_protected_count + 1;
    end if;

    update public.capacity_rules
    set effective_protected_units = v_new_effective,
        released_from = v_new_released_from,
        last_evaluated_at = p_now
    where id = v_rule.id
      and (
        effective_protected_units is distinct from v_new_effective
        or released_from is distinct from v_new_released_from
      );
  end loop;

  return jsonb_build_object(
    'evaluatedAt', p_now,
    'releasedRules', v_released_count,
    'protectedRules', v_protected_count
  );
end;
$$;

-- Schedule pg_cron every minute when available (Supabase Cloud / supported local stacks).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'slotsync-expire-holds',
      '* * * * *',
      $job$select public.release_expired_holds();$job$
    );
    perform cron.schedule(
      'slotsync-smart-capacity-release',
      '* * * * *',
      $job$select public.run_smart_capacity_release(now());$job$
    );
  end if;
exception when others then
  -- Ignore scheduling failures on restricted dev environments without cron permissions.
  null;
end $$;

