import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import type { AuthenticatedUser, AuthVerifier } from './lib/supabase.js';
import { createLogger } from './logger.js';
import { MockOtpProvider } from './providers/otp.js';
import type {
  CatalogRepository,
  ResourceRow,
  ResourceTypeRow,
  ServiceRow,
  ShopSummary,
  StaffRow,
} from './repositories/catalog.js';

const USERS: Record<string, AuthenticatedUser> = {
  owner1: { id: 'owner-1', email: 'owner1@local', phone: null, role: 'owner', fullName: 'Ravi' },
  owner2: { id: 'owner-2', email: 'owner2@local', phone: null, role: 'owner', fullName: 'Priya' },
  admin: { id: 'admin-1', email: 'admin@local', phone: null, role: 'admin', fullName: 'Admin' },
  customer: {
    id: 'cust-1',
    email: 'cust@local',
    phone: '+919876543210',
    role: 'customer',
    fullName: 'Aarav',
  },
};

function makeInMemoryCatalogApp() {
  const shops: ShopSummary[] = [];
  const resourceTypes: ResourceTypeRow[] = [];
  const resources: ResourceRow[] = [];
  const staff: StaffRow[] = [];
  const services: ServiceRow[] = [];

  const repo: CatalogRepository = {
    async listPublicApprovedShops() {
      return shops
        .filter((s) => s.status === 'approved')
        .map((s) => ({
          id: s.id,
          slug: s.slug,
          name: s.name,
          category: s.category,
          city: s.city,
          timezone: s.timezone,
        }));
    },
    async getPublicApprovedShopBySlug(slug) {
      const s = shops.find((x) => x.slug === slug && x.status === 'approved');
      if (!s) return null;
      return {
        id: s.id,
        slug: s.slug,
        name: s.name,
        category: s.category,
        description: s.description,
        phone: s.phone,
        addressLine: s.addressLine,
        city: s.city,
        state: s.state,
        postalCode: s.postalCode,
        timezone: s.timezone,
        hours: [],
        services: services
          .filter((sv) => sv.shopId === s.id && sv.active)
          .map((sv) => ({
            id: sv.id,
            category: sv.category,
            name: sv.name,
            description: sv.description,
            pricePaise: sv.pricePaise,
            durationMinutes: sv.durationMinutes,
            bufferAfterMinutes: sv.bufferAfterMinutes,
            requiredResourceTypeCode: 'fitting_room',
            requiredResourceTypeLabel: 'Fitting Room',
            isCombo: sv.isCombo,
          })),
        staff: staff.filter((st) => st.shopId === s.id && st.active).map((st) => ({
          id: st.id,
          name: st.name,
          bio: st.bio,
        })),
      };
    },
    async getShopById(id) {
      return shops.find((s) => s.id === id) ?? null;
    },
    async listShopsForOwner(ownerId) {
      return shops.filter((s) => s.ownerId === ownerId);
    },
    async listShopsForStaff() {
      return [];
    },
    async createPendingShop(ownerId, input) {
      const id = `shop-${shops.length + 1}`;
      const shop: ShopSummary = {
        id,
        ownerId,
        slug: input.slug,
        name: input.name,
        category: input.category,
        description: input.description,
        phone: input.phone,
        addressLine: input.addressLine,
        city: input.city,
        state: input.state,
        postalCode: input.postalCode,
        status: 'pending',
        timezone: input.timezone,
        reviewNote: null,
        createdAt: new Date().toISOString(),
      };
      shops.push(shop);
      resourceTypes.push(
        { id: `20000000-0000-4000-8000-00000000000${shops.length}`, shopId: id, code: 'staff', displayLabel: 'Staff', isStaff: true, active: true },
        { id: `20000000-0000-4000-8000-00000000001${shops.length}`, shopId: id, code: input.primaryResourceCode, displayLabel: input.primaryResourceLabel, isStaff: false, active: true },
      );
      return shop;
    },
    async getSetupChecklist(shopId) {
      const shop = shops.find((s) => s.id === shopId);
      return {
        approved: shop?.status === 'approved',
        hasServices: services.some((sv) => sv.shopId === shopId && sv.active),
        hasStaff: staff.some((st) => st.shopId === shopId && st.active),
        hasPhysicalResources: resources.some((r) => r.shopId === shopId && r.active),
        qrPath: shop?.status === 'approved' ? `/s/${shop.slug}` : null,
      };
    },
    async upsertShopHours() {},
    async createShopClosure() {
      return { id: 'closure-1' };
    },
    async listResourceTypes(shopId) {
      return resourceTypes.filter((t) => t.shopId === shopId);
    },
    async createResourceType(shopId, input) {
      const row: ResourceTypeRow = {
        id: `rt-${resourceTypes.length + 1}`,
        shopId,
        code: input.code,
        displayLabel: input.displayLabel,
        isStaff: input.isStaff,
        active: true,
      };
      resourceTypes.push(row);
      return row;
    },
    async listResources(shopId) {
      return resources.filter((r) => r.shopId === shopId);
    },
    async createResource(shopId, input) {
      const row: ResourceRow = {
        id: `res-${resources.length + 1}`,
        shopId,
        resourceTypeId: input.resourceTypeId,
        name: input.name,
        sortOrder: input.sortOrder,
        active: true,
      };
      resources.push(row);
      return row;
    },
    async updateResource() {
      return null;
    },
    async listStaff(shopId) {
      return staff.filter((st) => st.shopId === shopId);
    },
    async createStaff(shopId, input) {
      const row: StaffRow = {
        id: `st-${staff.length + 1}`,
        shopId,
        resourceId: `res-staff-${staff.length + 1}`,
        defaultResourceId: input.defaultResourceId ?? null,
        name: input.name,
        phone: input.phone,
        email: input.email,
        bio: input.bio,
        active: true,
      };
      staff.push(row);
      return row;
    },
    async updateStaff() {
      return null;
    },
    async listServices(shopId) {
      return services.filter((sv) => sv.shopId === shopId);
    },
    async createService(shopId, input) {
      const row: ServiceRow = {
        id: `sv-${services.length + 1}`,
        shopId,
        category: input.category,
        name: input.name,
        description: input.description,
        pricePaise: input.pricePaise,
        durationMinutes: input.durationMinutes,
        bufferAfterMinutes: input.bufferAfterMinutes,
        requiredResourceTypeId: input.requiredResourceTypeId,
        isCombo: input.isCombo,
        active: true,
      };
      services.push(row);
      return row;
    },
    async updateService() {
      return null;
    },
    async listAdminShops(status) {
      return status ? shops.filter((s) => s.status === status) : shops;
    },
    async reviewShop(shopId, _adminId, input) {
      const s = shops.find((x) => x.id === shopId);
      if (!s) return null;
      s.status = input.action === 'approve' ? 'approved' : input.action === 'reject' ? 'rejected' : 'pending';
      s.reviewNote = input.reason || null;
      return s;
    },
  };

  const config = loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'error' });
  const authVerifier: AuthVerifier = {
    async verifyToken(token) {
      return USERS[token] ?? null;
    },
  };

  return createApp({
    config,
    logger: createLogger('error'),
    supabase: {} as SupabaseClient,
    authVerifier,
    otpProvider: new MockOtpProvider('123456', 300),
    catalogRepo: repo,
    catalogEnabled: true,
  });
}

describe('Phase 1: Shop onboarding, approval, catalog & isolation', () => {
  it('runs the full owner registration -> admin approval -> catalog -> public visibility lifecycle', async () => {
    const app = makeInMemoryCatalogApp();

    // 1. Owner registers a boutique shop (generic resource type: fitting_room). Even if client tries status='approved', API forces pending.
    const createRes = await request(app)
      .post('/api/v1/owner/shops')
      .set('Authorization', 'Bearer owner1')
      .send({
        name: 'Velvet Boutique',
        slug: 'velvet-boutique',
        category: 'boutique',
        phone: '+919000000099',
        addressLine: 'Gachibowli',
        city: 'Hyderabad',
        primaryResourceCode: 'fitting_room',
        primaryResourceLabel: 'Fitting Room',
        initialResourceCount: 2,
        initialStaffCount: 1,
        status: 'approved',
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.shop.status).toBe('pending');
    const shopId = createRes.body.shop.id as string;

    // 2. Pending shop MUST NOT appear publicly.
    expect((await request(app).get('/api/v1/shops/public')).body.shops).toHaveLength(0);
    expect((await request(app).get('/api/v1/shops/public/velvet-boutique')).status).toBe(404);

    // 3. Another owner CANNOT configure Owner 1's shop.
    const crossOwner = await request(app)
      .get(`/api/v1/owner/shops/${shopId}/services`)
      .set('Authorization', 'Bearer owner2');
    expect(crossOwner.status).toBe(403);

    // 4. Reject without reason fails validation; approve succeeds.
    const badReject = await request(app)
      .post(`/api/v1/admin/shops/${shopId}/review`)
      .set('Authorization', 'Bearer admin')
      .send({ action: 'reject', reason: '' });
    expect(badReject.status).toBe(400);

    const approve = await request(app)
      .post(`/api/v1/admin/shops/${shopId}/review`)
      .set('Authorization', 'Bearer admin')
      .send({ action: 'approve', reason: 'Verified' });
    expect(approve.status).toBe(200);
    expect(approve.body.shop.status).toBe('approved');

    // 5. Owner adds a resource, staff member, and service (in paise).
    const types = (
      await request(app)
        .get(`/api/v1/owner/shops/${shopId}/resource-types`)
        .set('Authorization', 'Bearer owner1')
    ).body.resourceTypes as ResourceTypeRow[];
    const fittingType = types.find((t) => !t.isStaff)!;

    expect(
      (
        await request(app)
          .post(`/api/v1/owner/shops/${shopId}/resources`)
          .set('Authorization', 'Bearer owner1')
          .send({ resourceTypeId: fittingType.id, name: 'Fitting Room 1' })
      ).status,
    ).toBe(201);

    expect(
      (
        await request(app)
          .post(`/api/v1/owner/shops/${shopId}/staff`)
          .set('Authorization', 'Bearer owner1')
          .send({ name: 'Ananya Verma', bio: 'Bridal designer' })
      ).status,
    ).toBe(201);

    expect(
      (
        await request(app)
          .post(`/api/v1/owner/shops/${shopId}/services`)
          .set('Authorization', 'Bearer owner1')
          .send({
            category: 'Fittings',
            name: 'Bridal Fitting',
            pricePaise: 50000,
            durationMinutes: 45,
            requiredResourceTypeId: fittingType.id,
          })
      ).status,
    ).toBe(201);

    // 6. Approved shop & catalog now appear publicly!
    const pub = await request(app).get('/api/v1/shops/public/velvet-boutique');
    expect(pub.status).toBe(200);
    expect(pub.body.shop.name).toBe('Velvet Boutique');
    expect(pub.body.shop.services).toHaveLength(1);
    expect(pub.body.shop.services[0].pricePaise).toBe(50000);
    expect(pub.body.shop.staff).toHaveLength(1);

    // 7. Setup checklist reflects completed onboarding.
    const checklist = (
      await request(app)
        .get(`/api/v1/owner/shops/${shopId}/setup-checklist`)
        .set('Authorization', 'Bearer owner1')
    ).body.checklist;
    expect(checklist).toEqual({
      approved: true,
      hasServices: true,
      hasStaff: true,
      hasPhysicalResources: true,
      qrPath: '/s/velvet-boutique',
    });
  });
});

