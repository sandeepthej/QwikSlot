import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { rangesOverlap } from '@slotsync/scheduling-engine';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { AvailabilityBroadcaster, type AvailabilityChangedEvent } from './lib/realtime.js';
import type { AuthVerifier } from './lib/supabase.js';
import { createLogger } from './logger.js';
import { MockOtpProvider } from './providers/otp.js';
import {
  createInMemoryBookingService,
  type SchedulableShopSnapshot,
} from './repositories/bookings.js';

const SECRET = 'test-secret-key-for-ops-1234567890';
const SHOP_ID = 'shop-ops';
const RT_STAFF = 'rt-staff';
const RT_STATION = 'rt-station';
const NOW = '2026-12-21T03:30:00.000Z'; // 09:00 IST Monday

function makeShop(singleUnit = false): SchedulableShopSnapshot {
  const resources = [
    { id: 'r-sf-1', shopId: SHOP_ID, resourceTypeId: RT_STAFF, name: 'Vikram', active: true },
    { id: 'r-u-1', shopId: SHOP_ID, resourceTypeId: RT_STATION, name: 'Unit 1', active: true },
  ];
  const staff = [
    {
      id: 's-1',
      resourceId: 'r-sf-1',
      defaultResourceId: 'r-u-1',
      name: 'Vikram',
      active: true,
      hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startsAt: '09:00', endsAt: '21:00', isOff: false })),
      breaks: [],
      timeOff: [],
    },
  ];
  if (!singleUnit) {
    resources.push(
      { id: 'r-sf-2', shopId: SHOP_ID, resourceTypeId: RT_STAFF, name: 'Arjun', active: true },
      { id: 'r-u-2', shopId: SHOP_ID, resourceTypeId: RT_STATION, name: 'Unit 2', active: true },
    );
    staff.push({
      id: 's-2',
      resourceId: 'r-sf-2',
      defaultResourceId: 'r-u-2',
      name: 'Arjun',
      active: true,
      hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startsAt: '09:00', endsAt: '21:00', isOff: false })),
      breaks: [],
      timeOff: [],
    });
  }
  return {
    id: SHOP_ID,
    slug: 'classic-cuts-hyd',
    name: 'Classic Cuts Studio',
    category: 'barber',
    addressLine: 'Banjara Hills',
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
    resources,
    staff,
    services: [
      {
        id: 'svc-cut',
        name: 'Haircut',
        pricePaise: 25000,
        durationMinutes: 30,
        bufferAfterMinutes: 0,
        requiredResourceTypeId: RT_STATION,
        eligibleStaff: staff.map((s) => ({ staffId: s.id })),
      },
    ],
    resourceBlocks: [],
    capacityRules: [],
  };
}

function makeHarness(singleUnit = false) {
  const events: AvailabilityChangedEvent[] = [];
  const broadcaster = new AvailabilityBroadcaster();
  broadcaster.subscribe((e) => events.push(e));
  const bookingService = createInMemoryBookingService([makeShop(singleUnit)], SECRET, broadcaster);
  const config = loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'error', MANAGE_LINK_SECRET: SECRET });
  const authVerifier: AuthVerifier = {
    async verifyToken(token) {
      if (token === 'owner') return { id: 'o1', email: 'o@l', phone: null, role: 'owner', fullName: 'Ravi' };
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
  return { app, bookingService, events };
}

describe('Phase 3 Owner Operations (blocks, walk-ins, trim, overrun resolver)', () => {
  it('blocking the only resource from 15:00-17:00 IST removes those slots immediately and emits content-free event', async () => {
    const { app, bookingService, events } = makeHarness(true);

    // 15:00-17:00 IST = 09:30-11:30 UTC
    const blockRes = await request(app)
      .post(`/api/v1/owner/shops/${SHOP_ID}/blocks`)
      .set('Authorization', 'Bearer owner')
      .send({
        resourceId: 'r-u-1',
        startsAt: '2026-12-21T09:30:00.000Z',
        endsAt: '2026-12-21T11:30:00.000Z',
        kind: 'manual',
        reason: 'Equipment maintenance',
      });
    expect(blockRes.status).toBe(201);
    expect(events).toHaveLength(1);
    expect(Object.keys(events[0]!).sort()).toEqual(['date', 'shopId', 'shopSlug']);

    const search = await bookingService.searchSlots(
      'classic-cuts-hyd',
      { serviceIds: ['svc-cut'], staffId: 'any', fromDate: '2026-12-21', toDate: '2026-12-21' },
      NOW,
    );
    const blockedSlots = search!.result.slots.filter(
      (s) => s.startsAt >= '2026-12-21T09:30:00.000Z' && s.startsAt < '2026-12-21T11:30:00.000Z',
    );
    expect(blockedSlots).toHaveLength(0);
  });

  it('refuses a block over a confirmed booking and returns affected bookings until resolved', async () => {
    const { bookingService } = makeHarness(true);
    const held = await bookingService.holdBooking(
      {
        shopSlug: 'classic-cuts-hyd',
        serviceIds: ['svc-cut'],
        staffId: 'any',
        startsAt: '2026-12-21T09:30:00.000Z',
        customerName: 'Aarav',
        customerPhone: '9876543210',
        consentAccepted: true,
        notes: '',
      },
      { nowIso: NOW },
    );
    expect(held.status).toBe(201);
    const bookingId = (held.body.booking as { id: string }).id;
    await bookingService.confirmBooking(bookingId, { nowIso: NOW });

    const conflict = await bookingService.createResourceBlockSafe(SHOP_ID, {
      resourceId: 'r-u-1',
      startsAt: '2026-12-21T09:00:00.000Z',
      endsAt: '2026-12-21T11:00:00.000Z',
      kind: 'manual',
      reason: 'Emergency repair',
    });
    expect(conflict.status).toBe(409);
    expect((conflict.body.error as { code: string }).code).toBe('BLOCK_CONFLICT');
    expect((conflict.body.affectedBookings as Array<{ bookingId: string }>)[0]!.bookingId).toBe(bookingId);
  });

  it('ensures walk-in and online customer NEVER share the same staff or resource', async () => {
    const { bookingService } = makeHarness(true);
    // Online booking takes 09:00-09:30 IST (03:30-04:00 UTC).
    await bookingService.holdBooking(
      {
        shopSlug: 'classic-cuts-hyd',
        serviceIds: ['svc-cut'],
        staffId: 'any',
        startsAt: '2026-12-21T03:30:00.000Z',
        customerName: 'Online User',
        customerPhone: '9876543210',
        consentAccepted: true,
        notes: '',
      },
      { nowIso: NOW },
    );

    // Walk-in arrives at 09:00 IST -> MUST be placed at 09:30 IST (04:00 UTC), NOT overlapping!
    const walkin = await bookingService.registerWalkin(
      SHOP_ID,
      { customerName: 'Walk-in Guest', customerPhone: '', serviceIds: ['svc-cut'], preferredStaffId: 'any', notes: '' },
      NOW,
    );
    expect(walkin.status).toBe(201);
    expect((walkin.body.booking as { startsAt: string }).startsAt).toBe('2026-12-21T04:00:00.000Z');

    const active = bookingService.getActiveAllocationsDebug!(SHOP_ID);
    const byRes = new Map<string, Array<[number, number]>>();
    for (const al of active) {
      const list = byRes.get(al.resourceId) ?? [];
      list.push([Date.parse(al.during.start), Date.parse(al.during.end)]);
      byRes.set(al.resourceId, list);
    }
    for (const [, intervals] of byRes) {
      for (let i = 0; i < intervals.length; i++) {
        for (let j = i + 1; j < intervals.length; j++) {
          expect(rangesOverlap(intervals[i]![0], intervals[i]![1], intervals[j]![0], intervals[j]![1])).toBe(false);
        }
      }
    }
  });

  it('trims allocation on early complete and runs 3-step overrun resolver on extend', async () => {
    const { bookingService } = makeHarness(false);
    // Booking 1: 09:00-09:30 IST with s-1 on r-u-1
    const b1Res = await bookingService.holdBooking(
      {
        shopSlug: 'classic-cuts-hyd',
        serviceIds: ['svc-cut'],
        staffId: 's-1',
        startsAt: '2026-12-21T03:30:00.000Z',
        customerName: 'First',
        customerPhone: '9876543211',
        consentAccepted: true,
        notes: '',
      },
      { nowIso: NOW },
    );
    const b1Id = (b1Res.body.booking as { id: string }).id;
    await bookingService.confirmBooking(b1Id, { nowIso: NOW });
    await bookingService.startService(SHOP_ID, b1Id, NOW);

    // Booking 2 (auto-assigned 'any'): 09:30-10:00 IST with s-1 or s-2
    const b2Res = await bookingService.holdBooking(
      {
        shopSlug: 'classic-cuts-hyd',
        serviceIds: ['svc-cut'],
        staffId: 'any',
        startsAt: '2026-12-21T04:00:00.000Z',
        customerName: 'Second',
        customerPhone: '9876543212',
        consentAccepted: true,
        notes: '',
      },
      { nowIso: NOW },
    );
    const b2Id = (b2Res.body.booking as { id: string }).id;
    await bookingService.confirmBooking(b2Id, { nowIso: NOW });

    // Extend b1 by 15 min -> succeeds cleanly via overrun resolver (reassigns/shifts if needed).
    const ext = await bookingService.extendService(SHOP_ID, b1Id, 15, NOW);
    expect(ext.status).toBe(200);
    expect((ext.body.booking as { totalDurationMinutes: number }).totalDurationMinutes).toBe(45);

    // Complete b1 early at 09:20 IST -> trims allocation to 03:50 UTC!
    const done = await bookingService.completeService(SHOP_ID, b1Id, '2026-12-21T03:50:00.000Z');
    expect(done.status).toBe(200);
    const board = await bookingService.getLiveResourceBoard(SHOP_ID, '2026-12-21T03:55:00.000Z');
    expect(board.every((r) => r.derivedStatus !== 'occupied')).toBe(true);
  });
});

