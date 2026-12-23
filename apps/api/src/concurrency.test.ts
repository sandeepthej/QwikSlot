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

const SECRET = 'test-secret-key-for-hmac-signing-12345';
const SHOP_ID = 'shop-classic';
const RT_STAFF = 'rt-staff';
const RT_STATION = 'rt-station';

function makeShop(): SchedulableShopSnapshot {
  return {
    id: SHOP_ID,
    slug: 'classic-cuts-hyd',
    name: 'Classic Cuts Studio',
    category: 'barber',
    addressLine: 'Road No 12, Banjara Hills',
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
    shopHours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      weekday,
      opensAt: '09:00',
      closesAt: '21:00',
      isClosed: false,
    })),
    shopClosures: [],
    resources: [
      { id: 'res-staff-1', shopId: SHOP_ID, resourceTypeId: RT_STAFF, name: 'Vikram', active: true },
      { id: 'res-unit-1', shopId: SHOP_ID, resourceTypeId: RT_STATION, name: 'Unit 1', active: true },
    ],
    staff: [
      {
        id: 'staff-1',
        resourceId: 'res-staff-1',
        defaultResourceId: 'res-unit-1',
        name: 'Vikram',
        active: true,
        hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
          weekday,
          startsAt: '09:00',
          endsAt: '21:00',
          isOff: false,
        })),
        breaks: [],
        timeOff: [],
      },
    ],
    services: [
      {
        id: 'svc-cut',
        name: 'Classic Haircut',
        pricePaise: 25000,
        durationMinutes: 30,
        bufferAfterMinutes: 0,
        requiredResourceTypeId: RT_STATION,
        eligibleStaff: [{ staffId: 'staff-1' }],
      },
      {
        id: 'svc-shave',
        name: 'Hot Towel Shave',
        pricePaise: 15000,
        durationMinutes: 20,
        bufferAfterMinutes: 0,
        requiredResourceTypeId: RT_STATION,
        eligibleStaff: [{ staffId: 'staff-1' }],
      },
    ],
    resourceBlocks: [],
    capacityRules: [],
  };
}

function makeTestHarness() {
  const bookingService = createInMemoryBookingService([makeShop()], SECRET);
  const config = loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'error', MANAGE_LINK_SECRET: SECRET });
  const authVerifier: AuthVerifier = {
    async verifyToken(token) {
      if (token === 'owner-token') {
        return { id: 'owner-1', email: 'o@local', phone: null, role: 'owner', fullName: 'Ravi' };
      }
      return null;
    },
  };
  const app = createApp({
    config,
    logger: createLogger('error'),
    supabase: {} as SupabaseClient,
    authVerifier,
    otpProvider: new MockOtpProvider('123456', 300),
    bookingService,
  });
  return { app, bookingService };
}

describe('Phase 2 Required Concurrency & Booking Core Tests', () => {
  it('50 parallel hold requests for the SAME slot yield exactly 1 success and 49 SLOT_TAKEN', async () => {
    const { bookingService } = makeTestHarness();
    const startsAt = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 11) + '04:30:00.000Z';

    const results = await Promise.all(
      Array.from({ length: 50 }, (_, idx) =>
        bookingService.holdBooking({
          shopSlug: 'classic-cuts-hyd',
          serviceIds: ['svc-cut'],
          staffId: 'any',
          startsAt,
          customerName: `Customer ${idx}`,
          customerPhone: `+9198765${String(10000 + idx)}`,
          consentAccepted: true,
          notes: '',
        }),
      ),
    );

    const winners = results.filter((r) => r.status === 201);
    const taken = results.filter((r) => r.status === 409 && (r.body.error as { code: string }).code === 'SLOT_TAKEN');

    expect(winners).toHaveLength(1);
    expect(taken).toHaveLength(49);
    expect((taken[0]!.body.alternatives as unknown[]).length).toBeGreaterThan(0);
    expect((taken[0]!.body.alternatives as unknown[]).length).toBeLessThanOrEqual(3);
  });

  it('50 parallel hold requests with DIFFERENT services needing the same resource yield exactly 1 success and 49 SLOT_TAKEN', async () => {
    const { bookingService } = makeTestHarness();
    const startsAt = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 11) + '05:00:00.000Z';

    const results = await Promise.all(
      Array.from({ length: 50 }, (_, idx) =>
        bookingService.holdBooking({
          shopSlug: 'classic-cuts-hyd',
          serviceIds: [idx % 2 === 0 ? 'svc-cut' : 'svc-shave'],
          staffId: 'any',
          startsAt,
          customerName: `Customer ${idx}`,
          customerPhone: `+9198764${String(10000 + idx)}`,
          consentAccepted: true,
          notes: '',
        }),
      ),
    );

    const winners = results.filter((r) => r.status === 201);
    const taken = results.filter((r) => r.status === 409);

    expect(winners).toHaveLength(1);
    expect(taken).toHaveLength(49);
  });

  it('handles multi-service hold -> confirm -> idempotency -> owner view -> atomic reschedule -> cancel', async () => {
    const { app } = makeTestHarness();
    const day = new Date(Date.now() + 4 * 86_400_000).toISOString().slice(0, 11);
    const startsAt = `${day}04:30:00.000Z`;
    const newStartsAt = `${day}06:30:00.000Z`;

    // Idempotent hold
    const hold1 = await request(app)
      .post('/api/v1/bookings/hold')
      .set('Idempotency-Key', 'idem-1')
      .send({
        shopSlug: 'classic-cuts-hyd',
        serviceIds: ['svc-cut', 'svc-shave'],
        staffId: 'any',
        startsAt,
        customerName: 'Aarav Sharma',
        customerPhone: '9876543210',
        consentAccepted: true,
      });
    expect(hold1.status).toBe(201);
    expect(hold1.body.booking.totalPricePaise).toBe(40000);
    expect(hold1.body.booking.totalDurationMinutes).toBe(50);

    const holdReplay = await request(app)
      .post('/api/v1/bookings/hold')
      .set('Idempotency-Key', 'idem-1')
      .send({
        shopSlug: 'classic-cuts-hyd',
        serviceIds: ['svc-cut', 'svc-shave'],
        staffId: 'any',
        startsAt,
        customerName: 'Aarav Sharma',
        customerPhone: '9876543210',
        consentAccepted: true,
      });
    expect(holdReplay.status).toBe(201);
    expect(holdReplay.body.booking.bookingCode).toBe(hold1.body.booking.bookingCode);

    const bookingId = hold1.body.booking.id as string;
    const bookingCode = hold1.body.booking.bookingCode as string;
    const token = hold1.body.manageToken as string;

    // Confirm
    const confirmed = await request(app).post(`/api/v1/bookings/${bookingId}/confirm`).send({});
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.booking.status).toBe('confirmed');

    // Booking appears in owner's view!
    const ownerView = await request(app)
      .get(`/api/v1/owner/shops/${SHOP_ID}/bookings`)
      .set('Authorization', 'Bearer owner-token');
    expect(ownerView.status).toBe(200);
    expect(ownerView.body.bookings).toHaveLength(1);
    expect(ownerView.body.bookings[0].bookingCode).toBe(bookingCode);

    // Invalid token denied
    expect((await request(app).get(`/api/v1/bookings/manage/${bookingCode}?t=bad`)).status).toBe(404);

    // Atomic reschedule to valid slot succeeds
    const resched = await request(app)
      .post(`/api/v1/bookings/manage/${bookingCode}/reschedule?t=${encodeURIComponent(token)}`)
      .send({ startsAt: newStartsAt });
    expect(resched.status).toBe(200);
    expect(resched.body.booking.startsAt).toBe(newStartsAt);

    // Cancel via signed manage link
    const cancelled = await request(app)
      .post(`/api/v1/bookings/manage/${bookingCode}/cancel?t=${encodeURIComponent(token)}`)
      .send({ reason: 'Schedule conflict' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.booking.status).toBe('cancelled');
  });
});

