-- Phase 0 Migration 1: Required extensions and core enum types.
-- Database invariants are enforced in PostgreSQL (Section 3).

create extension if not exists "pgcrypto";
create extension if not exists "btree_gist";
create extension if not exists "postgis";

-- Role hierarchy for platform RBAC.
do $$
begin
  if not exists (select 1 from pg_type where typname = 'user_role') then
    create type public.user_role as enum ('customer', 'staff', 'owner', 'admin');
  end if;

  if not exists (select 1 from pg_type where typname = 'shop_status') then
    create type public.shop_status as enum ('pending', 'approved', 'rejected', 'suspended');
  end if;
end $$;

