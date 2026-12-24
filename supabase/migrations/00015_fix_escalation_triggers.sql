-- Migration 15: Make role-escalation and shop-approval guard triggers SECURITY INVOKER
-- so `current_user` reflects the actual caller (e.g. 'authenticated') rather than the
-- function owner ('postgres').

create or replace function public.prevent_profile_role_escalation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  jwt_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), ''),
    ''
  );
begin
  if new.role is distinct from old.role then
    if jwt_role = 'service_role' or current_user in ('postgres', 'supabase_admin') then
      return new;
    end if;

    if not public.is_admin() then
      raise exception 'Role escalation is not permitted' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.prevent_shop_self_approval()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  jwt_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), ''),
    ''
  );
begin
  if new.status is distinct from old.status then
    if jwt_role = 'service_role' or current_user in ('postgres', 'supabase_admin') then
      return new;
    end if;

    if not public.is_admin() then
      raise exception 'Only platform admins can change shop approval status' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

