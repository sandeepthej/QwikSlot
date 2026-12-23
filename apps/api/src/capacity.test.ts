import { describe, expect, it } from 'vitest';
import {
  createInMemoryBookingService,
  type SchedulableShopSnapshot,
} from './repositories/bookings.js';

const SECRET = 'test-secret-for-phase-4-capacity-12345';
const SHOP_ID = 'shop-cap';
const RT_STAFF = 'rt-staff';
const RT_STATION = 'rt-station';

// 2026-12-21 Monday IST: 17:00 IST = 11:30 UTC; 17:15 IST = 11:45 UTC; 17:45 IST = 12:15 UTC
const T_1700 = '2026-12-21T11:30:00.000Z';
const T_1715 = '2026-12-21T11:45:00.000Z';
const T_1730 = '2026-12-21T12:00:00.000Z';
const T_1745 = '2026-12-21T12:15:00.000Z';

function makeFourUnitShop(): SchedulableShopSnapshot {
  return {
    id: SHOP_ID,
    slug: 'four-unit-shop',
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
    resources: [1, 2, 3, 4].flatMap((i) => [
      { id: `u-${i}`, shopId: SHOP_ID, resourceTypeId: RT_STATION, name: `Unit ${i}`, active: true },
      { id: `sf-${i}`, shopId: SHOP_ID, resourceTypeId: RT_STAFF, name: `Staff ${i}`, active: true },
    ]),
    staff: [1, 2, 3, 4].map((i) => ({
      id: `st-${i}`,
      resourceId: `sf-${i}`,
      defaultResourceId: `u-${i}`,
      name: `Staff ${i}`,
      active: true,
      hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startsAt: '09:00', endsAt: '21:00', isOff: false })),
      breaks: [],
      timeOff: [],
    })),
    services: [
      {
        id: 'svc-cut',
        name: 'Quick Trim',
        pricePaise: 25000,
        durationMinutes: 15,
        bufferAfterMinutes: 0,
        requiredResourceTypeId: RT_STATION,
        eligibleStaff: [1, 2, 3, 4].map((i) => ({ staffId: `st-${i}` })),
      },
    ],
    resourceBlocks: [],
    capacityRules: [],
  };
}

describe('Phase 4 Dynamic Capacity & Idempotent Smart Release', () => {
  it('protects 1 of 4 units at 17:00, releases unused capacity at 17:15 for far-ahead slots only, leaves allocations untouched, and is idempotent', async () => {
    const svc = createInMemoryBookingService([makeFourUnitShop()], SECRET);

    // 1. Protect 1 of 4 units at 5:00 PM IST -> online capacity becomes 3!
    const quick = await svc.setQuickOnlineCapacity(
      SHOP_ID,
      { resourceTypeId: RT_STATION, onlineCapacity: 3, duration: '4h', mode: 'auto_release' },
      T_1700,
    );
    expect(quick.status).toBe(200);
    expect((quick.body.summary as { onlineCapacity: number }).onlineCapacity).toBe(3);

    // Fill 3 online bookings at 17:30 and 17:45 IST
    for (const startIso of [T_1730, T_1745]) {
      for (let i = 1; i <= 3; i++) {
        const res = await svc.holdBooking(
          {
            shopSlug: 'four-unit-shop',
            serviceIds: ['svc-cut'],
            staffId: 'any',
            startsAt: startIso,
            customerName: `C${i}`,
            customerPhone: `+91987600${startIso === T_1730 ? '1' : '2'}00${i}`,
            consentAccepted: true,
            notes: '',
          },
          { nowIso: T_1700 },
        );
        expect(res.status).toBe(201);
        await svc.confirmBooking((res.body.booking as { id: string }).id, { nowIso: T_1700 });
      }
      // 4th online booking MUST be rejected while protected!
      const fourth = await svc.holdBooking(
        {
          shopSlug: 'four-unit-shop',
          serviceIds: ['svc-cut'],
          staffId: 'any',
          startsAt: startIso,
          customerName: 'Blocked',
          customerPhone: `+91987699${startIso === T_1730 ? '1' : '2'}000`,
          consentAccepted: true,
          notes: '',
        },
        { nowIso: T_1700 },
      );
      expect(fourth.status).toBe(409);
    }

    const beforeRelease = svc.getActiveAllocationsDebug!(SHOP_ID).map((a) => ({
      id: a.id,
      resourceId: a.resourceId,
      start: a.during.start,
      end: a.during.end,
    }));

    // 2. No walk-in by 17:15 IST -> run smart release job!
    const run1 = await svc.runSmartCapacityRelease(T_1715);
    expect(run1.releasedRules).toBe(1);
    expect(run1.changedRules).toBe(1);

    // 3. Running job a second time is strictly IDEMPOTENT (zero changes!).
    const run2 = await svc.runSmartCapacityRelease(T_1715);
    expect(run2.releasedRules).toBe(1);
    expect(run2.changedRules).toBe(0);

    // Existing allocations MUST remain completely unchanged!
    const afterRelease = svc.getActiveAllocationsDebug!(SHOP_ID).map((a) => ({
      id: a.id,
      resourceId: a.resourceId,
      start: a.during.start,
      end: a.during.end,
    }));
    expect(afterRelease).toEqual(beforeRelease);

    // 17:30 IST (only 15m ahead, < 30m min_notice_for_release) stays PROTECTED!
    const nearOnline = await svc.holdBooking(
      {
        shopSlug: 'four-unit-shop',
        serviceIds: ['svc-cut'],
        staffId: 'any',
        startsAt: T_1730,
        customerName: 'TooSoon',
        customerPhone: '9876543299',
        consentAccepted: true,
        notes: '',
      },
      { nowIso: T_1715 },
    );
    expect(nearOnline.status).toBe(409);

    // 17:45 IST (30m ahead, >= min_notice_for_release) IS NOW BOOKABLE ONLINE!
    const farOnline = await svc.holdBooking(
      {
        shopSlug: 'four-unit-shop',
        serviceIds: ['svc-cut'],
        staffId: 'any',
        startsAt: T_1745,
        customerName: 'FarEnough',
        customerPhone: '9876543298',
        consentAccepted: true,
        notes: '',
      },
      { nowIso: T_1715 },
    );
    expect(farOnline.status).toBe(201);
  });
});

