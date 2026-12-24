import type {
  AdminShopReviewInput,
  ResourceCreateInput,
  ResourceTypeCreateInput,
  ResourceUpdateInput,
  ServiceCreateInput,
  ServiceUpdateInput,
  ShopClosureCreateInput,
  ShopCreateInput,
  ShopHoursUpdateInput,
  ShopStatus,
  StaffCreateInput,
  StaffUpdateInput,
} from '@slotsync/shared';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface ShopSummary {
  id: string;
  ownerId: string;
  slug: string;
  name: string;
  category: string;
  description: string;
  phone: string;
  addressLine: string;
  city: string;
  state: string;
  postalCode: string;
  status: ShopStatus;
  timezone: string;
  reviewNote: string | null;
  createdAt: string;
}

export interface PublicShopDetail {
  id: string;
  slug: string;
  name: string;
  category: string;
  description: string;
  phone: string;
  addressLine: string;
  city: string;
  state: string;
  postalCode: string;
  timezone: string;
  hours: Array<{ weekday: number; opensAt: string; closesAt: string; isClosed: boolean }>;
  services: Array<{
    id: string;
    category: string;
    name: string;
    description: string;
    pricePaise: number;
    durationMinutes: number;
    bufferAfterMinutes: number;
    requiredResourceTypeCode: string;
    requiredResourceTypeLabel: string;
    isCombo: boolean;
  }>;
  staff: Array<{ id: string; name: string; bio: string }>;
}

export interface ResourceTypeRow {
  id: string;
  shopId: string;
  code: string;
  displayLabel: string;
  isStaff: boolean;
  active: boolean;
}

export interface ResourceRow {
  id: string;
  shopId: string;
  resourceTypeId: string;
  name: string;
  sortOrder: number;
  active: boolean;
}

export interface StaffRow {
  id: string;
  shopId: string;
  resourceId: string;
  defaultResourceId: string | null;
  name: string;
  phone: string;
  email: string;
  bio: string;
  active: boolean;
}

export interface ServiceRow {
  id: string;
  shopId: string;
  category: string;
  name: string;
  description: string;
  pricePaise: number;
  durationMinutes: number;
  bufferAfterMinutes: number;
  requiredResourceTypeId: string;
  isCombo: boolean;
  active: boolean;
}

export interface SetupChecklist {
  approved: boolean;
  hasServices: boolean;
  hasStaff: boolean;
  hasPhysicalResources: boolean;
  qrPath: string | null;
}

export interface CatalogRepository {
  listPublicApprovedShops(filters: { category?: string; city?: string }): Promise<
    Array<{
      id: string;
      slug: string;
      name: string;
      category: string;
      city: string;
      timezone: string;
    }>
  >;
  getPublicApprovedShopBySlug(slug: string): Promise<PublicShopDetail | null>;

  getShopById(shopId: string): Promise<ShopSummary | null>;
  listShopsForOwner(ownerId: string): Promise<ShopSummary[]>;
  listShopsForStaff(profileId: string): Promise<ShopSummary[]>;
  createPendingShop(ownerId: string, input: ShopCreateInput): Promise<ShopSummary>;
  getSetupChecklist(shopId: string): Promise<SetupChecklist>;

  upsertShopHours(shopId: string, input: ShopHoursUpdateInput): Promise<void>;
  createShopClosure(shopId: string, actorId: string, input: ShopClosureCreateInput): Promise<{ id: string }>;

  listResourceTypes(shopId: string): Promise<ResourceTypeRow[]>;
  createResourceType(shopId: string, input: ResourceTypeCreateInput): Promise<ResourceTypeRow>;

  listResources(shopId: string): Promise<ResourceRow[]>;
  createResource(shopId: string, input: ResourceCreateInput): Promise<ResourceRow>;
  updateResource(shopId: string, resourceId: string, input: ResourceUpdateInput): Promise<ResourceRow | null>;

  listStaff(shopId: string): Promise<StaffRow[]>;
  createStaff(shopId: string, input: StaffCreateInput): Promise<StaffRow>;
  updateStaff(shopId: string, staffId: string, input: StaffUpdateInput): Promise<StaffRow | null>;

  listServices(shopId: string): Promise<ServiceRow[]>;
  createService(shopId: string, input: ServiceCreateInput): Promise<ServiceRow>;
  updateService(shopId: string, serviceId: string, input: ServiceUpdateInput): Promise<ServiceRow | null>;

  listAdminShops(status?: ShopStatus): Promise<ShopSummary[]>;
  reviewShop(
    shopId: string,
    adminId: string,
    input: AdminShopReviewInput,
  ): Promise<ShopSummary | null>;
}

function mapShopRow(row: Record<string, unknown>): ShopSummary {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    slug: String(row.slug),
    name: String(row.name),
    category: String(row.category ?? 'salon'),
    description: String(row.description ?? ''),
    phone: String(row.phone ?? ''),
    addressLine: String(row.address_line ?? ''),
    city: String(row.city ?? ''),
    state: String(row.state ?? ''),
    postalCode: String(row.postal_code ?? ''),
    status: row.status as ShopStatus,
    timezone: String(row.timezone ?? 'Asia/Kolkata'),
    reviewNote: (row.review_note as string | null) ?? null,
    createdAt: String(row.created_at),
  };
}

export function createSupabaseCatalogRepository(supabase: SupabaseClient): CatalogRepository {
  return {
    async listPublicApprovedShops(filters) {
      let query = supabase
        .from('public_approved_shops')
        .select('id, slug, name, category, city, timezone')
        .order('name');
      if (filters.category) {
        query = query.ilike('category', filters.category);
      }
      if (filters.city) {
        query = query.ilike('city', `%${filters.city}%`);
      }
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as Array<{
        id: string;
        slug: string;
        name: string;
        category: string;
        city: string;
        timezone: string;
      }>;
    },

    async getPublicApprovedShopBySlug(slug) {
      const { data: shop, error } = await supabase
        .from('public_approved_shops')
        .select(
          'id, slug, name, category, description, phone, address_line, city, state, postal_code, timezone',
        )
        .eq('slug', slug)
        .maybeSingle();

      if (error) throw error;
      if (!shop) return null;

      const [hoursRes, servicesRes, staffRes] = await Promise.all([
        supabase
          .from('public_approved_shop_hours')
          .select('weekday, opens_at, closes_at, is_closed')
          .eq('shop_id', shop.id)
          .order('weekday'),
        supabase
          .from('public_approved_services')
          .select(
            'id, category, name, description, price_paise, duration_minutes, buffer_after_minutes, required_resource_type_code, required_resource_type_label, is_combo',
          )
          .eq('shop_id', shop.id)
          .order('sort_order'),
        supabase
          .from('public_approved_staff')
          .select('id, name, bio')
          .eq('shop_id', shop.id)
          .order('name'),
      ]);

      if (hoursRes.error) throw hoursRes.error;
      if (servicesRes.error) throw servicesRes.error;
      if (staffRes.error) throw staffRes.error;

      return {
        id: String(shop.id),
        slug: String(shop.slug),
        name: String(shop.name),
        category: String(shop.category),
        description: String(shop.description ?? ''),
        phone: String(shop.phone ?? ''),
        addressLine: String(shop.address_line ?? ''),
        city: String(shop.city ?? ''),
        state: String(shop.state ?? ''),
        postalCode: String(shop.postal_code ?? ''),
        timezone: String(shop.timezone),
        hours: (hoursRes.data ?? []).map((h) => ({
          weekday: Number(h.weekday),
          opensAt: String(h.opens_at),
          closesAt: String(h.closes_at),
          isClosed: Boolean(h.is_closed),
        })),
        services: (servicesRes.data ?? []).map((s) => ({
          id: String(s.id),
          category: String(s.category),
          name: String(s.name),
          description: String(s.description ?? ''),
          pricePaise: Number(s.price_paise),
          durationMinutes: Number(s.duration_minutes),
          bufferAfterMinutes: Number(s.buffer_after_minutes),
          requiredResourceTypeCode: String(s.required_resource_type_code),
          requiredResourceTypeLabel: String(s.required_resource_type_label),
          isCombo: Boolean(s.is_combo),
        })),
        staff: (staffRes.data ?? []).map((st) => ({
          id: String(st.id),
          name: String(st.name),
          bio: String(st.bio ?? ''),
        })),
      };
    },

    async getShopById(shopId) {
      const { data, error } = await supabase.from('shops').select('*').eq('id', shopId).maybeSingle();
      if (error) throw error;
      return data ? mapShopRow(data as Record<string, unknown>) : null;
    },

    async listShopsForOwner(ownerId) {
      const { data, error } = await supabase
        .from('shops')
        .select('*')
        .eq('owner_id', ownerId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []).map((r) => mapShopRow(r as Record<string, unknown>));
    },

    async listShopsForStaff(profileId) {
      const { data, error } = await supabase
        .from('shop_members')
        .select('shop:shops(*)')
        .eq('profile_id', profileId)
        .eq('active', true);
      if (error) throw error;
      return (data ?? [])
        .map((row) => (Array.isArray(row.shop) ? row.shop[0] : row.shop))
        .filter(Boolean)
        .map((r) => mapShopRow(r as unknown as Record<string, unknown>));
    },

    async createPendingShop(ownerId, input) {
      // Force status = 'pending' regardless of client payload.
      const insertPayload: Record<string, unknown> = {
        owner_id: ownerId,
        slug: input.slug,
        name: input.name,
        category: input.category,
        audience: input.audience ?? 'unisex',
        description: input.description,
        phone: input.phone,
        address_line: input.addressLine,
        city: input.city,
        state: input.state,
        postal_code: input.postalCode,
        timezone: input.timezone,
        status: 'pending',
      };
      if (typeof input.latitude === 'number' && typeof input.longitude === 'number') {
        insertPayload.location = `POINT(${input.longitude} ${input.latitude})`;
      }

      const { data: created, error } = await supabase
        .from('shops')
        .insert(insertPayload)
        .select('*')
        .single();
      if (error) throw error;

      const shop = mapShopRow(created as Record<string, unknown>);

      // Default resource types: staff + shop's configured primary station type (generic!)
      const { data: types, error: rtErr } = await supabase
        .from('resource_types')
        .insert([
          { shop_id: shop.id, code: 'staff', display_label: 'Staff', is_staff: true },
          {
            shop_id: shop.id,
            code: input.primaryResourceCode,
            display_label: input.primaryResourceLabel,
            is_staff: false,
          },
        ])
        .select('*');
      if (rtErr) throw rtErr;

      const primaryType = (types ?? []).find((t) => !t.is_staff);
      if (primaryType && input.initialResourceCount > 0) {
        const resourceRows = Array.from({ length: input.initialResourceCount }, (_, i) => ({
          shop_id: shop.id,
          resource_type_id: primaryType.id,
          name: `${input.primaryResourceLabel} ${i + 1}`,
          sort_order: i + 1,
        }));
        const { error: resErr } = await supabase.from('resources').insert(resourceRows);
        if (resErr) throw resErr;
      }

      const defaultHours =
        input.hours ??
        Array.from({ length: 7 }, (_, weekday) => ({
          weekday,
          opensAt: weekday === 0 ? '10:00' : '09:00',
          closesAt: weekday === 0 ? '18:00' : '21:00',
          isClosed: false,
        }));

      const { error: hrsErr } = await supabase.from('shop_hours').insert(
        defaultHours.map((h) => ({
          shop_id: shop.id,
          weekday: h.weekday,
          opens_at: h.opensAt,
          closes_at: h.closesAt,
          is_closed: h.isClosed,
        })),
      );
      if (hrsErr) throw hrsErr;

      return shop;
    },

    async getSetupChecklist(shopId) {
      const [shop, servicesRes, staffRes, typesRes, resourcesRes] = await Promise.all([
        this.getShopById(shopId),
        supabase.from('services').select('id', { count: 'exact', head: true }).eq('shop_id', shopId).eq('active', true),
        supabase.from('staff').select('id', { count: 'exact', head: true }).eq('shop_id', shopId).eq('active', true),
        supabase.from('resource_types').select('id, is_staff').eq('shop_id', shopId),
        supabase.from('resources').select('id, resource_type_id').eq('shop_id', shopId).eq('active', true),
      ]);

      const nonStaffTypeIds = new Set(
        (typesRes.data ?? []).filter((t) => !t.is_staff).map((t) => String(t.id)),
      );
      const hasPhysicalResources = (resourcesRes.data ?? []).some((r) =>
        nonStaffTypeIds.has(String(r.resource_type_id)),
      );
      const approved = shop?.status === 'approved';
      return {
        approved,
        hasServices: (servicesRes.count ?? 0) > 0,
        hasStaff: (staffRes.count ?? 0) > 0,
        hasPhysicalResources,
        qrPath: approved && shop ? `/s/${shop.slug}` : null,
      };
    },

    async upsertShopHours(shopId, input) {
      const { error } = await supabase.from('shop_hours').upsert(
        input.hours.map((h) => ({
          shop_id: shopId,
          weekday: h.weekday,
          opens_at: h.opensAt,
          closes_at: h.closesAt,
          is_closed: h.isClosed,
        })),
        { onConflict: 'shop_id,weekday' },
      );
      if (error) throw error;
    },

    async createShopClosure(shopId, actorId, input) {
      const { data, error } = await supabase
        .from('shop_closures')
        .insert({
          shop_id: shopId,
          during: `[${input.startsAt},${input.endsAt})`,
          reason: input.reason,
          created_by: actorId,
        })
        .select('id')
        .single();
      if (error) throw error;
      return { id: String(data.id) };
    },

    async listResourceTypes(shopId) {
      const { data, error } = await supabase
        .from('resource_types')
        .select('id, shop_id, code, display_label, is_staff, active')
        .eq('shop_id', shopId)
        .order('display_label');
      if (error) throw error;
      return (data ?? []).map((r) => ({
        id: String(r.id),
        shopId: String(r.shop_id),
        code: String(r.code),
        displayLabel: String(r.display_label),
        isStaff: Boolean(r.is_staff),
        active: Boolean(r.active),
      }));
    },

    async createResourceType(shopId, input) {
      const { data, error } = await supabase
        .from('resource_types')
        .insert({
          shop_id: shopId,
          code: input.code,
          display_label: input.displayLabel,
          is_staff: input.isStaff,
        })
        .select('id, shop_id, code, display_label, is_staff, active')
        .single();
      if (error) throw error;
      return {
        id: String(data.id),
        shopId: String(data.shop_id),
        code: String(data.code),
        displayLabel: String(data.display_label),
        isStaff: Boolean(data.is_staff),
        active: Boolean(data.active),
      };
    },

    async listResources(shopId) {
      const { data, error } = await supabase
        .from('resources')
        .select('id, shop_id, resource_type_id, name, sort_order, active')
        .eq('shop_id', shopId)
        .order('sort_order');
      if (error) throw error;
      return (data ?? []).map((r) => ({
        id: String(r.id),
        shopId: String(r.shop_id),
        resourceTypeId: String(r.resource_type_id),
        name: String(r.name),
        sortOrder: Number(r.sort_order),
        active: Boolean(r.active),
      }));
    },

    async createResource(shopId, input) {
      const { data, error } = await supabase
        .from('resources')
        .insert({
          shop_id: shopId,
          resource_type_id: input.resourceTypeId,
          name: input.name,
          sort_order: input.sortOrder,
        })
        .select('id, shop_id, resource_type_id, name, sort_order, active')
        .single();
      if (error) throw error;
      return {
        id: String(data.id),
        shopId: String(data.shop_id),
        resourceTypeId: String(data.resource_type_id),
        name: String(data.name),
        sortOrder: Number(data.sort_order),
        active: Boolean(data.active),
      };
    },

    async updateResource(shopId, resourceId, input) {
      const updates: Record<string, unknown> = {};
      if (input.name !== undefined) updates.name = input.name;
      if (input.active !== undefined) updates.active = input.active;
      if (input.sortOrder !== undefined) updates.sort_order = input.sortOrder;

      const { data, error } = await supabase
        .from('resources')
        .update(updates)
        .eq('id', resourceId)
        .eq('shop_id', shopId)
        .select('id, shop_id, resource_type_id, name, sort_order, active')
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return {
        id: String(data.id),
        shopId: String(data.shop_id),
        resourceTypeId: String(data.resource_type_id),
        name: String(data.name),
        sortOrder: Number(data.sort_order),
        active: Boolean(data.active),
      };
    },

    async listStaff(shopId) {
      const { data, error } = await supabase
        .from('staff')
        .select('id, shop_id, resource_id, default_resource_id, name, phone, email, bio, active')
        .eq('shop_id', shopId)
        .order('name');
      if (error) throw error;
      return (data ?? []).map((r) => ({
        id: String(r.id),
        shopId: String(r.shop_id),
        resourceId: String(r.resource_id),
        defaultResourceId: (r.default_resource_id as string | null) ?? null,
        name: String(r.name),
        phone: String(r.phone ?? ''),
        email: String(r.email ?? ''),
        bio: String(r.bio ?? ''),
        active: Boolean(r.active),
      }));
    },

    async createStaff(shopId, input) {
      // Every staff member automatically gets a linked row in generic `resources` with is_staff = true.
      const { data: staffType, error: rtError } = await supabase
        .from('resource_types')
        .select('id')
        .eq('shop_id', shopId)
        .eq('is_staff', true)
        .single();
      if (rtError || !staffType) {
        throw rtError ?? new Error('Staff resource type missing for shop');
      }

      const { data: resourceRow, error: resError } = await supabase
        .from('resources')
        .insert({
          shop_id: shopId,
          resource_type_id: staffType.id,
          name: input.name,
          sort_order: 100,
        })
        .select('id')
        .single();
      if (resError || !resourceRow) {
        throw resError ?? new Error('Could not create staff resource');
      }

      const { data, error } = await supabase
        .from('staff')
        .insert({
          shop_id: shopId,
          resource_id: resourceRow.id,
          default_resource_id: input.defaultResourceId ?? null,
          name: input.name,
          phone: input.phone,
          email: input.email,
          bio: input.bio,
        })
        .select('id, shop_id, resource_id, default_resource_id, name, phone, email, bio, active')
        .single();
      if (error) throw error;

      return {
        id: String(data.id),
        shopId: String(data.shop_id),
        resourceId: String(data.resource_id),
        defaultResourceId: (data.default_resource_id as string | null) ?? null,
        name: String(data.name),
        phone: String(data.phone ?? ''),
        email: String(data.email ?? ''),
        bio: String(data.bio ?? ''),
        active: Boolean(data.active),
      };
    },

    async updateStaff(shopId, staffId, input) {
      const updates: Record<string, unknown> = {};
      if (input.name !== undefined) updates.name = input.name;
      if (input.phone !== undefined) updates.phone = input.phone;
      if (input.email !== undefined) updates.email = input.email;
      if (input.bio !== undefined) updates.bio = input.bio;
      if (input.defaultResourceId !== undefined) updates.default_resource_id = input.defaultResourceId;
      if (input.active !== undefined) updates.active = input.active;

      const { data, error } = await supabase
        .from('staff')
        .update(updates)
        .eq('id', staffId)
        .eq('shop_id', shopId)
        .select('id, shop_id, resource_id, default_resource_id, name, phone, email, bio, active')
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return {
        id: String(data.id),
        shopId: String(data.shop_id),
        resourceId: String(data.resource_id),
        defaultResourceId: (data.default_resource_id as string | null) ?? null,
        name: String(data.name),
        phone: String(data.phone ?? ''),
        email: String(data.email ?? ''),
        bio: String(data.bio ?? ''),
        active: Boolean(data.active),
      };
    },

    async listServices(shopId) {
      const { data, error } = await supabase
        .from('services')
        .select(
          'id, shop_id, category, name, description, price_paise, duration_minutes, buffer_after_minutes, required_resource_type_id, is_combo, active',
        )
        .eq('shop_id', shopId)
        .order('sort_order');
      if (error) throw error;
      return (data ?? []).map((r) => ({
        id: String(r.id),
        shopId: String(r.shop_id),
        category: String(r.category),
        name: String(r.name),
        description: String(r.description ?? ''),
        pricePaise: Number(r.price_paise),
        durationMinutes: Number(r.duration_minutes),
        bufferAfterMinutes: Number(r.buffer_after_minutes),
        requiredResourceTypeId: String(r.required_resource_type_id),
        isCombo: Boolean(r.is_combo),
        active: Boolean(r.active),
      }));
    },

    async createService(shopId, input) {
      const { data, error } = await supabase
        .from('services')
        .insert({
          shop_id: shopId,
          category: input.category,
          name: input.name,
          description: input.description,
          price_paise: input.pricePaise,
          duration_minutes: input.durationMinutes,
          buffer_after_minutes: input.bufferAfterMinutes,
          required_resource_type_id: input.requiredResourceTypeId,
          is_combo: input.isCombo,
          combo_service_ids: input.comboServiceIds,
        })
        .select(
          'id, shop_id, category, name, description, price_paise, duration_minutes, buffer_after_minutes, required_resource_type_id, is_combo, active',
        )
        .single();
      if (error) throw error;

      if (input.staffAssignments.length > 0) {
        const { error: saErr } = await supabase.from('service_staff').insert(
          input.staffAssignments.map((a) => ({
            service_id: data.id,
            staff_id: a.staffId,
            price_override_paise: a.priceOverridePaise ?? null,
            duration_override_minutes: a.durationOverrideMinutes ?? null,
          })),
        );
        if (saErr) throw saErr;
      }

      return {
        id: String(data.id),
        shopId: String(data.shop_id),
        category: String(data.category),
        name: String(data.name),
        description: String(data.description ?? ''),
        pricePaise: Number(data.price_paise),
        durationMinutes: Number(data.duration_minutes),
        bufferAfterMinutes: Number(data.buffer_after_minutes),
        requiredResourceTypeId: String(data.required_resource_type_id),
        isCombo: Boolean(data.is_combo),
        active: Boolean(data.active),
      };
    },

    async updateService(shopId, serviceId, input) {
      const updates: Record<string, unknown> = {};
      if (input.category !== undefined) updates.category = input.category;
      if (input.name !== undefined) updates.name = input.name;
      if (input.description !== undefined) updates.description = input.description;
      if (input.pricePaise !== undefined) updates.price_paise = input.pricePaise;
      if (input.durationMinutes !== undefined) updates.duration_minutes = input.durationMinutes;
      if (input.bufferAfterMinutes !== undefined)
        updates.buffer_after_minutes = input.bufferAfterMinutes;
      if (input.requiredResourceTypeId !== undefined)
        updates.required_resource_type_id = input.requiredResourceTypeId;
      if (input.isCombo !== undefined) updates.is_combo = input.isCombo;
      if (input.comboServiceIds !== undefined) updates.combo_service_ids = input.comboServiceIds;
      if (input.active !== undefined) updates.active = input.active;

      const { data, error } = await supabase
        .from('services')
        .update(updates)
        .eq('id', serviceId)
        .eq('shop_id', shopId)
        .select(
          'id, shop_id, category, name, description, price_paise, duration_minutes, buffer_after_minutes, required_resource_type_id, is_combo, active',
        )
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return {
        id: String(data.id),
        shopId: String(data.shop_id),
        category: String(data.category),
        name: String(data.name),
        description: String(data.description ?? ''),
        pricePaise: Number(data.price_paise),
        durationMinutes: Number(data.duration_minutes),
        bufferAfterMinutes: Number(data.buffer_after_minutes),
        requiredResourceTypeId: String(data.required_resource_type_id),
        isCombo: Boolean(data.is_combo),
        active: Boolean(data.active),
      };
    },

    async listAdminShops(status) {
      let query = supabase.from('shops').select('*').order('created_at', { ascending: false });
      if (status) {
        query = query.eq('status', status);
      }
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []).map((r) => mapShopRow(r as Record<string, unknown>));
    },

    async reviewShop(shopId, adminId, input) {
      const nextStatus: ShopStatus =
        input.action === 'approve'
          ? 'approved'
          : input.action === 'reject'
            ? 'rejected'
            : 'pending';

      const updates: Record<string, unknown> = {
        status: nextStatus,
        review_note: input.reason || null,
      };
      if (nextStatus === 'approved') {
        updates.approved_at = new Date().toISOString();
        updates.approved_by = adminId;
      }

      const { data, error } = await supabase
        .from('shops')
        .update(updates)
        .eq('id', shopId)
        .select('*')
        .maybeSingle();
      if (error) throw error;
      return data ? mapShopRow(data as Record<string, unknown>) : null;
    },
  };
}

