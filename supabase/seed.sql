-- Phase 1 Seed Data (Section 11):
--   3 APPROVED demo shops:
--     1) Classic Cuts Studio (classic-cuts-hyd)  — 4-chair barber + 1 wash basin, 3 staff, combos
--     2) Glow Salon & Spa (glow-salon-hyd)       — 2-chair salon + 1 wash basin, 2 staff, combos
--     3) Quick Trim Express (quick-trim-express) — 1-chair express shop, 1 staff
--   1 PENDING shop for Admin Approval Queue & unapproved-isolation testing:
--     4) Velvet Boutique Studio (velvet-boutique-hyd) — fitting_room resource type (non-salon demo!)
--
-- Deterministic UUIDs make pgTAP assertions and local logins repeatable.

do $$
declare
  v_admin_id      uuid := '00000000-0000-4000-8000-000000000001';
  v_owner1_id     uuid := '00000000-0000-4000-8000-000000000002';
  v_owner2_id     uuid := '00000000-0000-4000-8000-000000000003';
  v_staff1_id     uuid := '00000000-0000-4000-8000-000000000004';
  v_customer_id   uuid := '00000000-0000-4000-8000-000000000005';
  v_owner3_id     uuid := '00000000-0000-4000-8000-000000000006';

  v_shop_a_id     uuid := '10000000-0000-4000-8000-000000000001'; -- Classic Cuts (4 chairs, approved)
  v_shop_b_id     uuid := '10000000-0000-4000-8000-000000000002'; -- Glow Salon (2 chairs, approved)
  v_shop_c_id     uuid := '10000000-0000-4000-8000-000000000003'; -- Quick Trim (1 chair, approved)
  v_shop_d_id     uuid := '10000000-0000-4000-8000-000000000004'; -- Velvet Boutique (pending)

  -- Resource types
  v_a_rt_staff    uuid := '20000000-0000-4000-8000-000000000001';
  v_a_rt_chair    uuid := '20000000-0000-4000-8000-000000000002';
  v_a_rt_basin    uuid := '20000000-0000-4000-8000-000000000003';

  v_b_rt_staff    uuid := '20000000-0000-4000-8000-000000000011';
  v_b_rt_chair    uuid := '20000000-0000-4000-8000-000000000012';
  v_b_rt_basin    uuid := '20000000-0000-4000-8000-000000000013';

  v_c_rt_staff    uuid := '20000000-0000-4000-8000-000000000021';
  v_c_rt_chair    uuid := '20000000-0000-4000-8000-000000000022';

  v_d_rt_staff    uuid := '20000000-0000-4000-8000-000000000031';
  v_d_rt_fitting  uuid := '20000000-0000-4000-8000-000000000032';

  -- Shop A resources & staff
  v_a_chair1      uuid := '30000000-0000-4000-8000-000000000001';
  v_a_chair2      uuid := '30000000-0000-4000-8000-000000000002';
  v_a_chair3      uuid := '30000000-0000-4000-8000-000000000003';
  v_a_chair4      uuid := '30000000-0000-4000-8000-000000000004';
  v_a_basin1      uuid := '30000000-0000-4000-8000-000000000005';
  v_a_st_res1     uuid := '30000000-0000-4000-8000-000000000011';
  v_a_st_res2     uuid := '30000000-0000-4000-8000-000000000012';
  v_a_st_res3     uuid := '30000000-0000-4000-8000-000000000013';
  v_a_staff1      uuid := '40000000-0000-4000-8000-000000000001';
  v_a_staff2      uuid := '40000000-0000-4000-8000-000000000002';
  v_a_staff3      uuid := '40000000-0000-4000-8000-000000000003';
  v_a_svc_cut     uuid := '50000000-0000-4000-8000-000000000001';
  v_a_svc_shave   uuid := '50000000-0000-4000-8000-000000000002';
  v_a_svc_wash    uuid := '50000000-0000-4000-8000-000000000003';
  v_a_svc_combo   uuid := '50000000-0000-4000-8000-000000000004';

  -- Shop B resources & staff
  v_b_chair1      uuid := '30000000-0000-4000-8000-000000000021';
  v_b_chair2      uuid := '30000000-0000-4000-8000-000000000022';
  v_b_basin1      uuid := '30000000-0000-4000-8000-000000000023';
  v_b_st_res1     uuid := '30000000-0000-4000-8000-000000000031';
  v_b_st_res2     uuid := '30000000-0000-4000-8000-000000000032';
  v_b_staff1      uuid := '40000000-0000-4000-8000-000000000011';
  v_b_staff2      uuid := '40000000-0000-4000-8000-000000000012';
  v_b_svc_style   uuid := '50000000-0000-4000-8000-000000000011';
  v_b_svc_spa     uuid := '50000000-0000-4000-8000-000000000012';
  v_b_svc_combo   uuid := '50000000-0000-4000-8000-000000000013';

  -- Shop C resources & staff
  v_c_chair1      uuid := '30000000-0000-4000-8000-000000000041';
  v_c_st_res1     uuid := '30000000-0000-4000-8000-000000000051';
  v_c_staff1      uuid := '40000000-0000-4000-8000-000000000021';
  v_c_svc_trim    uuid := '50000000-0000-4000-8000-000000000021';

  -- Shop D (pending boutique)
  v_d_fit1        uuid := '30000000-0000-4000-8000-000000000061';
  v_d_st_res1     uuid := '30000000-0000-4000-8000-000000000071';
  v_d_staff1      uuid := '40000000-0000-4000-8000-000000000031';
  v_d_svc_fit     uuid := '50000000-0000-4000-8000-000000000031';

  d smallint;
begin
  -- Auth users
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token
  ) values
    ('00000000-0000-0000-0000-000000000000', v_admin_id,    'authenticated', 'authenticated', 'admin@slotsync.local',     extensions.crypt('AdminPass123!', extensions.gen_salt('bf')),    now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Platform Admin"}', now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', v_owner1_id,   'authenticated', 'authenticated', 'owner1@slotsync.local',    extensions.crypt('OwnerPass123!', extensions.gen_salt('bf')),    now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Ravi Kumar"}',     now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', v_owner2_id,   'authenticated', 'authenticated', 'owner2@slotsync.local',    extensions.crypt('OwnerPass123!', extensions.gen_salt('bf')),    now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Priya Reddy"}',    now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', v_staff1_id,   'authenticated', 'authenticated', 'staff1@slotsync.local',    extensions.crypt('StaffPass123!', extensions.gen_salt('bf')),    now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Vikram Singh"}',   now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', v_customer_id, 'authenticated', 'authenticated', 'customer1@slotsync.local', extensions.crypt('CustomerPass123!', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Aarav Sharma"}',   now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', v_owner3_id,   'authenticated', 'authenticated', 'owner3@slotsync.local',    extensions.crypt('OwnerPass123!', extensions.gen_salt('bf')),    now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Kiran Rao"}',      now(), now(), '', '', '', '')
  on conflict (id) do nothing;

  insert into auth.identities (
    id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
  ) values
    (v_admin_id,    v_admin_id,    'admin@slotsync.local',     jsonb_build_object('sub', v_admin_id, 'email', 'admin@slotsync.local'),         'email', now(), now(), now()),
    (v_owner1_id,   v_owner1_id,   'owner1@slotsync.local',    jsonb_build_object('sub', v_owner1_id, 'email', 'owner1@slotsync.local'),       'email', now(), now(), now()),
    (v_owner2_id,   v_owner2_id,   'owner2@slotsync.local',    jsonb_build_object('sub', v_owner2_id, 'email', 'owner2@slotsync.local'),       'email', now(), now(), now()),
    (v_staff1_id,   v_staff1_id,   'staff1@slotsync.local',    jsonb_build_object('sub', v_staff1_id, 'email', 'staff1@slotsync.local'),       'email', now(), now(), now()),
    (v_customer_id, v_customer_id, 'customer1@slotsync.local', jsonb_build_object('sub', v_customer_id, 'email', 'customer1@slotsync.local'),  'email', now(), now(), now()),
    (v_owner3_id,   v_owner3_id,   'owner3@slotsync.local',    jsonb_build_object('sub', v_owner3_id, 'email', 'owner3@slotsync.local'),       'email', now(), now(), now())
  on conflict (provider, provider_id) do nothing;

  insert into public.profiles (id, role, full_name, phone) values
    (v_admin_id,    'admin',    'Platform Admin', '+919000000001'),
    (v_owner1_id,   'owner',    'Ravi Kumar',     '+919000000002'),
    (v_owner2_id,   'owner',    'Priya Reddy',    '+919000000003'),
    (v_staff1_id,   'staff',    'Vikram Singh',   '+919000000004'),
    (v_customer_id, 'customer', 'Aarav Sharma',   '+919876543210'),
    (v_owner3_id,   'owner',    'Kiran Rao',      '+919000000006')
  on conflict (id) do update
    set role = excluded.role,
        full_name = excluded.full_name,
        phone = excluded.phone;

  -- Shops: 3 approved demos + 1 pending boutique
  insert into public.shops (
    id, owner_id, slug, name, category, description, phone,
    address_line, city, state, postal_code, status, timezone, location,
    approved_at, approved_by
  ) values
    (
      v_shop_a_id, v_owner1_id, 'classic-cuts-hyd', 'Classic Cuts Studio', 'barber',
      'Four-station precision barber shop specializing in fades, classic shaves, and grooming combos.',
      '+919000000002', 'Road No 12, Banjara Hills', 'Hyderabad', 'Telangana', '500034',
      'approved', 'Asia/Kolkata',
      public.ST_SetSRID(public.ST_MakePoint(78.4482, 17.4156), 4326)::public.geography,
      now(), v_admin_id
    ),
    (
      v_shop_b_id, v_owner2_id, 'glow-salon-hyd', 'Glow Salon & Spa', 'salon',
      'Modern two-station salon offering hair styling, coloring, and relaxing spa treatments.',
      '+919000000003', 'Plot 42, Jubilee Hills', 'Hyderabad', 'Telangana', '500033',
      'approved', 'Asia/Kolkata',
      public.ST_SetSRID(public.ST_MakePoint(78.4071, 17.4319), 4326)::public.geography,
      now(), v_admin_id
    ),
    (
      v_shop_c_id, v_owner3_id, 'quick-trim-express', 'Quick Trim Express', 'barber',
      'Single-station express grooming booth for fast, sharp trims near Madhapur.',
      '+919000000006', 'Hitech City Main Rd, Madhapur', 'Hyderabad', 'Telangana', '500081',
      'approved', 'Asia/Kolkata',
      public.ST_SetSRID(public.ST_MakePoint(78.3826, 17.4483), 4326)::public.geography,
      now(), v_admin_id
    ),
    (
      v_shop_d_id, v_owner2_id, 'velvet-boutique-hyd', 'Velvet Boutique Studio', 'boutique',
      'Custom bridal and ethnic tailoring consultations with private fitting rooms.',
      '+919000000003', 'Gachibowli Central Ave', 'Hyderabad', 'Telangana', '500032',
      'pending', 'Asia/Kolkata',
      public.ST_SetSRID(public.ST_MakePoint(78.3489, 17.4401), 4326)::public.geography,
      null, null
    )
  on conflict (id) do nothing;

  insert into public.shop_members (shop_id, profile_id, member_role, active) values
    (v_shop_a_id, v_staff1_id, 'staff', true)
  on conflict (shop_id, profile_id) do nothing;

  -- Weekly hours for all 4 shops (Mon-Sat 09:00-21:00, Sun 10:00-18:00; Shop C closed Sunday)
  for d in 0..6 loop
    insert into public.shop_hours (shop_id, weekday, opens_at, closes_at, is_closed) values
      (v_shop_a_id, d, case when d = 0 then '10:00'::time else '09:00'::time end, case when d = 0 then '18:00'::time else '21:00'::time end, false),
      (v_shop_b_id, d, '10:00'::time, '20:30'::time, false),
      (v_shop_c_id, d, '09:00'::time, '21:00'::time, d = 0),
      (v_shop_d_id, d, '11:00'::time, '20:00'::time, d = 1)
    on conflict (shop_id, weekday) do nothing;
  end loop;

  -- Generic resource types (data-driven labels!)
  insert into public.resource_types (id, shop_id, code, display_label, is_staff) values
    (v_a_rt_staff,   v_shop_a_id, 'staff',        'Barber',       true),
    (v_a_rt_chair,   v_shop_a_id, 'chair',        'Chair',        false),
    (v_a_rt_basin,   v_shop_a_id, 'wash_basin',   'Wash Basin',   false),
    (v_b_rt_staff,   v_shop_b_id, 'staff',        'Stylist',      true),
    (v_b_rt_chair,   v_shop_b_id, 'chair',        'Styling Seat', false),
    (v_b_rt_basin,   v_shop_b_id, 'wash_basin',   'Wash Basin',   false),
    (v_c_rt_staff,   v_shop_c_id, 'staff',        'Barber',       true),
    (v_c_rt_chair,   v_shop_c_id, 'chair',        'Chair',        false),
    (v_d_rt_staff,   v_shop_d_id, 'staff',        'Designer',     true),
    (v_d_rt_fitting, v_shop_d_id, 'fitting_room', 'Fitting Room', false)
  on conflict (id) do nothing;

  -- Physical & staff resources
  insert into public.resources (id, shop_id, resource_type_id, name, sort_order) values
    -- Shop A (4 chairs, 1 basin, 3 staff)
    (v_a_chair1,  v_shop_a_id, v_a_rt_chair, 'Chair 1', 1),
    (v_a_chair2,  v_shop_a_id, v_a_rt_chair, 'Chair 2', 2),
    (v_a_chair3,  v_shop_a_id, v_a_rt_chair, 'Chair 3', 3),
    (v_a_chair4,  v_shop_a_id, v_a_rt_chair, 'Chair 4', 4),
    (v_a_basin1,  v_shop_a_id, v_a_rt_basin, 'Wash Basin 1', 5),
    (v_a_st_res1, v_shop_a_id, v_a_rt_staff, 'Vikram Singh', 10),
    (v_a_st_res2, v_shop_a_id, v_a_rt_staff, 'Arjun Nair', 11),
    (v_a_st_res3, v_shop_a_id, v_a_rt_staff, 'Imran Khan', 12),
    -- Shop B (2 chairs, 1 basin, 2 staff)
    (v_b_chair1,  v_shop_b_id, v_b_rt_chair, 'Station 1', 1),
    (v_b_chair2,  v_shop_b_id, v_b_rt_chair, 'Station 2', 2),
    (v_b_basin1,  v_shop_b_id, v_b_rt_basin, 'Wash Basin 1', 3),
    (v_b_st_res1, v_shop_b_id, v_b_rt_staff, 'Meera Joshi', 10),
    (v_b_st_res2, v_shop_b_id, v_b_rt_staff, 'Sneha Patel', 11),
    -- Shop C (1 chair, 1 staff)
    (v_c_chair1,  v_shop_c_id, v_c_rt_chair, 'Chair 1', 1),
    (v_c_st_res1, v_shop_c_id, v_c_rt_staff, 'Kiran Rao', 10),
    -- Shop D (1 fitting room, 1 designer — pending)
    (v_d_fit1,    v_shop_d_id, v_d_rt_fitting, 'Fitting Room 1', 1),
    (v_d_st_res1, v_shop_d_id, v_d_rt_staff, 'Ananya Verma', 10)
  on conflict (id) do nothing;

  -- Staff records
  insert into public.staff (id, shop_id, profile_id, resource_id, default_resource_id, name, phone, bio) values
    (v_a_staff1, v_shop_a_id, v_staff1_id, v_a_st_res1, v_a_chair1, 'Vikram Singh', '+919000000004', 'Senior barber specializing in skin fades and classic shaves.'),
    (v_a_staff2, v_shop_a_id, null,        v_a_st_res2, v_a_chair2, 'Arjun Nair',   '+919000000012', 'Expert in scissor cuts and beard sculpting.'),
    (v_a_staff3, v_shop_a_id, null,        v_a_st_res3, v_a_chair3, 'Imran Khan',   '+919000000013', 'Grooming & hair wash specialist.'),
    (v_b_staff1, v_shop_b_id, null,        v_b_st_res1, v_b_chair1, 'Meera Joshi',  '+919000000021', 'Lead hair stylist & color consultant.'),
    (v_b_staff2, v_shop_b_id, null,        v_b_st_res2, v_b_chair2, 'Sneha Patel',  '+919000000022', 'Hair spa & smoothing specialist.'),
    (v_c_staff1, v_shop_c_id, v_owner3_id, v_c_st_res1, v_c_chair1, 'Kiran Rao',    '+919000000006', 'Fast, clean cuts with zero fuss.'),
    (v_d_staff1, v_shop_d_id, null,        v_d_st_res1, v_d_fit1,   'Ananya Verma', '+919000000031', 'Bridal & custom fitting designer.')
  on conflict (id) do nothing;

  -- Staff breaks (lunch break 13:30-14:00 daily for Shop A staff 1)
  for d in 0..6 loop
    insert into public.staff_hours (staff_id, weekday, starts_at, ends_at, is_off) values
      (v_a_staff1, d, '09:00', '20:00', d = 2),
      (v_a_staff2, d, '10:00', '21:00', d = 3),
      (v_a_staff3, d, '09:00', '21:00', false),
      (v_b_staff1, d, '10:00', '20:00', false),
      (v_b_staff2, d, '11:00', '20:30', d = 1),
      (v_c_staff1, d, '09:00', '21:00', d = 0)
    on conflict (staff_id, weekday) do nothing;
  end loop;

  insert into public.staff_breaks (staff_id, weekday, starts_at, ends_at, label) values
    (v_a_staff1, 1, '13:30', '14:00', 'Lunch'),
    (v_a_staff1, 3, '13:30', '14:00', 'Lunch'),
    (v_a_staff2, 1, '14:00', '14:30', 'Lunch'),
    (v_b_staff1, 5, '13:00', '13:45', 'Lunch')
  on conflict do nothing;

  -- Services & combos (money in integer paise: 25000 = ₹250)
  insert into public.services (
    id, shop_id, category, name, description, price_paise, duration_minutes,
    buffer_after_minutes, required_resource_type_id, is_combo, combo_service_ids, sort_order
  ) values
    -- Shop A
    (v_a_svc_cut,   v_shop_a_id, 'Hair',   'Classic Haircut',       'Tailored scissor or clipper cut with styling finish.', 25000, 20, 5, v_a_rt_chair, false, '{}', 1),
    (v_a_svc_shave, v_shop_a_id, 'Beard',  'Hot Towel Shave',       'Precision beard trim with warm towel finish.',         15000, 15, 0, v_a_rt_chair, false, '{}', 2),
    (v_a_svc_wash,  v_shop_a_id, 'Wash',   'Hair Wash & Scalp Rub', 'Deep cleanse shampoo and relaxing scalp massage.',     10000, 10, 0, v_a_rt_basin, false, '{}', 3),
    (v_a_svc_combo, v_shop_a_id, 'Combos', 'Haircut + Wash Combo',  'Our signature haircut followed by a refreshing wash.', 32000, 30, 5, v_a_rt_chair, true, array[v_a_svc_cut, v_a_svc_wash], 4),
    -- Shop B
    (v_b_svc_style, v_shop_b_id, 'Hair',   'Haircut & Blowdry',     'Layered haircut with smooth blowdry styling.',         60000, 40, 5, v_b_rt_chair, false, '{}', 1),
    (v_b_svc_spa,   v_shop_b_id, 'Spa',    'Nourishing Hair Spa',   'Deep conditioning treatment at the wash basin.',       90000, 45, 5, v_b_rt_basin, false, '{}', 2),
    (v_b_svc_combo, v_shop_b_id, 'Combos', 'Style + Spa Ritual',    'Complete styling and nourishing spa combo.',          135000, 85, 5, v_b_rt_chair, true, array[v_b_svc_style, v_b_svc_spa], 3),
    -- Shop C
    (v_c_svc_trim,  v_shop_c_id, 'Express', 'Express Trim',         'Quick, sharp haircut for busy schedules.',             18000, 15, 0, v_c_rt_chair, false, '{}', 1),
    -- Shop D (pending boutique — hidden from public views!)
    (v_d_svc_fit,   v_shop_d_id, 'Fittings', 'Bridal Fitting Session', 'Private 45-minute boutique fitting room appointment.', 50000, 45, 10, v_d_rt_fitting, false, '{}', 1)
  on conflict (id) do nothing;

  -- Service eligibility & per-staff overrides
  insert into public.service_staff (service_id, staff_id, price_override_paise, duration_override_minutes) values
    (v_a_svc_cut,   v_a_staff1, null,  null),
    (v_a_svc_cut,   v_a_staff2, 30000, 25),
    (v_a_svc_cut,   v_a_staff3, null,  null),
    (v_a_svc_shave, v_a_staff1, null,  null),
    (v_a_svc_shave, v_a_staff2, null,  null),
    (v_a_svc_wash,  v_a_staff1, null,  null),
    (v_a_svc_wash,  v_a_staff3, null,  null),
    (v_a_svc_combo, v_a_staff1, null,  null),
    (v_a_svc_combo, v_a_staff3, null,  null),
    (v_b_svc_style, v_b_staff1, null,  null),
    (v_b_svc_spa,   v_b_staff2, null,  null),
    (v_b_svc_combo, v_b_staff1, null,  null),
    (v_b_svc_combo, v_b_staff2, null,  null),
    (v_c_svc_trim,  v_c_staff1, null,  null),
    (v_d_svc_fit,   v_d_staff1, null,  null)
  on conflict (service_id, staff_id) do nothing;
end $$;
