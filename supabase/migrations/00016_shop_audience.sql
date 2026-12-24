-- Migration 16: Shop target audience ('men', 'women', 'unisex') for separated customer discovery.

alter table public.shops
  add column if not exists audience text not null default 'unisex'
  check (audience in ('men', 'women', 'unisex'));

update public.shops
set audience = 'men'
where slug in ('classic-cuts-hyd', 'quick-trim-express');

update public.shops
set audience = 'women'
where slug = 'velvet-boutique-hyd';

update public.shops
set audience = 'unisex'
where slug = 'glow-salon-hyd';

drop function if exists public.find_nearby_approved_shops(double precision, double precision, double precision, text, text, integer);

create or replace function public.find_nearby_approved_shops(
  p_lat double precision default null,
  p_lng double precision default null,
  p_radius_km double precision default 25,
  p_category text default null,
  p_city text default null,
  p_max_price_paise integer default null,
  p_audience text default null
)
returns table (
  id uuid,
  slug text,
  name text,
  category text,
  audience text,
  description text,
  address_line text,
  city text,
  state text,
  timezone text,
  latitude double precision,
  longitude double precision,
  distance_km double precision,
  min_price_paise integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with origin as (
    select case
      when p_lat is not null and p_lng is not null
      then public.ST_SetSRID(public.ST_MakePoint(p_lng, p_lat), 4326)::public.geography
      else null
    end as pt
  )
  select
    s.id,
    s.slug,
    s.name,
    s.category,
    s.audience,
    s.description,
    s.address_line,
    s.city,
    s.state,
    s.timezone,
    case when s.location is not null then public.ST_Y(s.location::public.geometry) else null end as latitude,
    case when s.location is not null then public.ST_X(s.location::public.geometry) else null end as longitude,
    case
      when o.pt is not null and s.location is not null
      then round((public.ST_Distance(s.location, o.pt) / 1000.0)::numeric, 2)::double precision
      else null
    end as distance_km,
    (select min(sv.price_paise) from public.services sv where sv.shop_id = s.id and sv.active = true) as min_price_paise
  from public.shops s
  cross join origin o
  where s.status = 'approved'
    and (p_category is null or lower(s.category) = lower(p_category))
    and (p_audience is null or lower(s.audience) = lower(p_audience))
    and (p_city is null or lower(s.city) like '%' || lower(p_city) || '%')
    and (
      o.pt is null
      or s.location is null
      or public.ST_DWithin(s.location, o.pt, p_radius_km * 1000.0)
    )
    and (
      p_max_price_paise is null
      or exists (
        select 1 from public.services sv
        where sv.shop_id = s.id and sv.active = true and sv.price_paise <= p_max_price_paise
      )
    )
  order by distance_km asc nulls last, s.name asc;
$$;

grant execute on function public.find_nearby_approved_shops(double precision, double precision, double precision, text, text, integer, text) to anon, authenticated, service_role;

