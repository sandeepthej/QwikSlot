import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import type { AuthVerifier } from './lib/supabase.js';
import { createLogger } from './logger.js';
import { MockOtpProvider } from './providers/otp.js';
import {
  createInMemoryBookingService,
  type SchedulableShopSnapshot,
} from './repositories/bookings.js';
import { csvEscape, type PlanCode } from './routes/growth.js';

const SECRET = 'test-secret-for-phase-6-growth-12345';
const FREE_SHOP = 'shop-free';
const PRO_SHOP = 'shop-pro';

function makeShop(id: string, slug: string): SchedulableShopSnapshot {
  return {
    id,
    slug,
    name: slug,
    category: 'barber',
    addressLine: 'Hyderabad',
    city: 'Hyderabad',
    state: 'Telangana',
    status: 'approved',
    holdMinutes: 8,
    cancellationWindowMinutes: 120,
    paymentMode: 'pay_at_shop',
    policy: {
      timezone: 'Asia/Kolkata',
      slotIntervalMinutes: 15,
      bufferBetweenMinutes: 0,
      minNoticeMinutes: 0,
      maxAdvanceDays: 30,
      multiServiceMode: 'single_staff_sequence',
    },
    shopHours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opensAt: '09:00', closesAt: '21:00', isClosed: false })),
    shopClosures: [],
    resources: [
      { id: `${id}-sf`, shopId: id, resourceTypeId: 'rt-sf', name: 'Staff', active: true },
      { id: `${id}-st`, shopId: id, resourceTypeId: 'rt-st', name: 'Unit', active: true },
    ],
    staff: [
      {
        id: `${id}-s1`,
        resourceId: `${id}-sf`,
        defaultResourceId: `${id}-st`,
        name: 'Staff',
        active: true,
        hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startsAt: '09:00', endsAt: '21:00', isOff: false })),
        breaks: [],
        timeOff: [],
      },
    ],
    services: [
      {
        id: `${id}-cut`,
        name: 'Haircut',
        pricePaise: 25000,
        durationMinutes: 30,
        bufferAfterMinutes: 0,
        requiredResourceTypeId: 'rt-st',
        eligibleStaff: [{ staffId: `${id}-s1` }],
      },
    ],
    resourceBlocks: [],
    capacityRules: [],
  };
}

describe('Phase 6 Platform Growth (analytics, Pro feature gating, CSV export, support)', () => {
  it('blocks free-plan shops from Pro CSV reports, lets Pro export safely, matches analytics totals, and handles support tickets', async () => {
    const bookingService = createInMemoryBookingService(
      [makeShop(FREE_SHOP, 'free-shop'), makeShop(PRO_SHOP, 'pro-shop')],
      SECRET,
    );
    const shopPlans = new Map<string, PlanCode>([
      [FREE_SHOP, 'free'],
      [PRO_SHOP, 'pro'],
    ]);
    const authVerifier: AuthVerifier = {
      async verifyToken(t) {
        if (t === 'owner') return { id: 'o1', email: 'o@l', phone: null, role: 'owner', fullName: 'Owner' };
        if (t === 'admin') return { id: 'a1', email: 'a@l', phone: null, role: 'admin', fullName: 'Admin' };
        return null;
      },
    };
    const app = createApp({
      config: loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'error', MANAGE_LINK_SECRET: SECRET }),
      logger: createLogger('error'),
      supabase: {} as SupabaseClient,
      authVerifier,
      otpProvider: new MockOtpProvider('123456', 300),
      bookingService,
      shopPlans,
      trackedShopIds: [FREE_SHOP, PRO_SHOP],
    });

    // Place 1 online booking on Pro shop & 1 walk-in on Free shop
    const day = new Date(Date.now() + 86_400_000).toISOString().slice(0, 11);
    await bookingService.holdBooking({
      shopSlug: 'pro-shop',
      serviceIds: [`${PRO_SHOP}-cut`],
      staffId: 'any',
      startsAt: `${day}05:00:00.000Z`,
      customerName: '=FormulaAttack',
      customerPhone: '9876543210',
      consentAccepted: true,
      notes: '',
    });
    await bookingService.registerWalkin(
      FREE_SHOP,
      { customerName: 'Walkin Guest', customerPhone: '', serviceIds: [`${FREE_SHOP}-cut`], preferredStaffId: 'any', notes: '' },
      `${day}04:00:00.000Z`,
    );

    // 1. Free-plan shop is BLOCKED from Pro-only CSV report export!
    const blocked = await request(app)
      .get(`/api/v1/owner/shops/${FREE_SHOP}/reports/export.csv`)
      .set('Authorization', 'Bearer owner');
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('FEATURE_NOT_IN_PLAN');

    // 2. Pro-plan shop succeeds & CSV escapes formula injection!
    const csvRes = await request(app)
      .get(`/api/v1/owner/shops/${PRO_SHOP}/reports/export.csv`)
      .set('Authorization', 'Bearer owner');
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain("'=FormulaAttack");
    expect(csvEscape('=SUM(A1)')).toBe("'=SUM(A1)");

    // 3. Support complaint lifecycle
    const ticket = await request(app)
      .post('/api/v1/complaints')
      .set('Authorization', 'Bearer owner')
      .send({ shopId: FREE_SHOP, subject: 'Need help', message: 'Question about onboarding' });
    expect(ticket.status).toBe(201);
    const ticketId = ticket.body.complaint.id as string;

    const reply = await request(app)
      .post(`/api/v1/admin/complaints/${ticketId}/reply`)
      .set('Authorization', 'Bearer admin')
      .send({ message: 'We are looking into this!' });
    expect(reply.status).toBe(200);
    expect(reply.body.complaint.status).toBe('in_progress');

    // 4. Admin analytics match exact underlying state!
    const analytics = await request(app)
      .get('/api/v1/admin/analytics')
      .set('Authorization', 'Bearer admin');
    expect(analytics.status).toBe(200);
    expect(analytics.body.totals).toEqual({
      shops: 2,
      bookings: 2,
      completed: 0,
      cancelled: 0,
      noShow: 0,
      online: 1,
      walkin: 1,
      grossBookedPaise: 50000,
      openComplaints: 1,
    });
  });
});

