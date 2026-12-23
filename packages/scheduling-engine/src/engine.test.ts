import { describe, expect, it } from 'vitest';
import { findAvailableSlots, findSlotForStartTime } from './engine.js';
import type {
  ActiveAllocation,
  CapacityRule,
  EngineInput,
  SchedulableResource,
  SchedulableService,
  SchedulableStaff,
} from './types.js';

const SHOP_ID = 'shop-1';
const RT_STAFF = 'rt-staff';
const RT_STATION = 'rt-station';
const RT_BASIN = 'rt-basin';
const TZ = 'Asia/Kolkata';

// Fixed Monday in IST: 2026-12-21.
// 09:00 IST = 03:30 UTC; 10:00 IST = 04:30 UTC; 11:00 IST = 05:30 UTC.
const DATE = '2026-12-21';
const WEEKDAY_MON = 1;
const NOW_EARLY = '2026-12-21T02:00:00.000Z'; // 07:30 IST

function makeBaseInput(overrides: Partial<EngineInput> = {}): EngineInput {
  const haircut: SchedulableService = {
    id: 'svc-cut',
    name: 'Haircut',
    pricePaise: 25000,
    durationMinutes: 20,
    bufferAfterMinutes: 0,
    requiredResourceTypeId: RT_STATION,
    eligibleStaff: [{ staffId: 'staff-1' }],
  };
  const shave: SchedulableService = {
    id: 'svc-shave',
    name: 'Shave',
    pricePaise: 15000,
    durationMinutes: 15,
    bufferAfterMinutes: 0,
    requiredResourceTypeId: RT_STATION,
    eligibleStaff: [{ staffId: 'staff-1' }],
  };
  const wash: SchedulableService = {
    id: 'svc-wash',
    name: 'Wash',
    pricePaise: 10000,
    durationMinutes: 10,
    bufferAfterMinutes: 0,
    requiredResourceTypeId: RT_STATION,
    eligibleStaff: [{ staffId: 'staff-1' }],
  };

  const resources: SchedulableResource[] = [
    { id: 'res-staff-1', shopId: SHOP_ID, resourceTypeId: RT_STAFF, name: 'Staff 1', active: true },
    { id: 'res-st-1', shopId: SHOP_ID, resourceTypeId: RT_STATION, name: 'Station 1', active: true },
  ];

  const staff: SchedulableStaff[] = [
    {
      id: 'staff-1',
      resourceId: 'res-staff-1',
      defaultResourceId: 'res-st-1',
      name: 'Vikram',
      active: true,
      hours: [{ weekday: WEEKDAY_MON, startsAt: '10:00', endsAt: '11:00', isOff: false }],
      breaks: [],
      timeOff: [],
    },
  ];

  return {
    now: NOW_EARLY,
    source: 'online',
    policy: {
      timezone: TZ,
      slotIntervalMinutes: 15,
      bufferBetweenMinutes: 0,
      minNoticeMinutes: 30,
      maxAdvanceDays: 30,
      multiServiceMode: 'single_staff_sequence',
    },
    selectedServices: [haircut, shave, wash],
    preferredStaffId: 'any',
    dateRange: { fromDate: DATE, toDate: DATE },
    shopHours: [{ weekday: WEEKDAY_MON, opensAt: '10:00', closesAt: '11:00', isClosed: false }],
    shopClosures: [],
    resources,
    staff,
    resourceBlocks: [],
    activeAllocations: [],
    capacityRules: [],
    ...overrides,
  };
}

describe('Scheduling engine (written test-first per Working Rule 5)', () => {
  it('offers 10:00-10:45 IST for Haircut 20 + Shave 15 + Wash 10 when staff free 10:00-11:00', () => {
    const input = makeBaseInput();
    const result = findAvailableSlots(input);

    expect(result.totalDurationMinutes).toBe(45);
    expect(result.totalPricePaise).toBe(50000);
    expect(result.slots.length).toBeGreaterThanOrEqual(1);

    const slot10 = result.slots.find((s) => s.startsAt === '2026-12-21T04:30:00.000Z');
    expect(slot10).toBeDefined();
    expect(slot10!.endsAt).toBe('2026-12-21T05:15:00.000Z'); // 10:45 IST
    expect(slot10!.items).toHaveLength(3);
    expect(slot10!.items[0]!.resourceId).toBe('res-st-1');
    expect(slot10!.items[1]!.resourceId).toBe('res-st-1');
    expect(slot10!.items[2]!.resourceId).toBe('res-st-1');
  });

  it('rejects 10:00 when staff has a break from 10:30 to 10:45', () => {
    const input = makeBaseInput();
    input.staff[0]!.breaks = [{ weekday: WEEKDAY_MON, startsAt: '10:30', endsAt: '10:45' }];

    const result = findAvailableSlots(input);
    const slot10 = result.slots.find((s) => s.startsAt === '2026-12-21T04:30:00.000Z');
    expect(slot10).toBeUndefined();

    const rejected = result.rejected.find((r) => r.startsAt === '2026-12-21T04:30:00.000Z');
    expect(rejected?.reasons).toContain('BREAK_CONFLICT');
  });

  it('returns no slots during 15:00-17:00 IST when every physical resource is blocked', () => {
    const input = makeBaseInput({
      shopHours: [{ weekday: WEEKDAY_MON, opensAt: '14:00', closesAt: '18:00', isClosed: false }],
      staff: [
        {
          id: 'staff-1',
          resourceId: 'res-staff-1',
          defaultResourceId: 'res-st-1',
          name: 'Vikram',
          active: true,
          hours: [{ weekday: WEEKDAY_MON, startsAt: '14:00', endsAt: '18:00', isOff: false }],
          breaks: [],
          timeOff: [],
        },
      ],
      selectedServices: [
        {
          id: 'svc-cut',
          name: 'Haircut',
          pricePaise: 25000,
          durationMinutes: 30,
          bufferAfterMinutes: 0,
          requiredResourceTypeId: RT_STATION,
          eligibleStaff: [{ staffId: 'staff-1' }],
        },
      ],
      resourceBlocks: [
        {
          id: 'blk-1',
          resourceId: 'res-st-1',
          // 15:00-17:00 IST = 09:30-11:30 UTC
          during: { start: '2026-12-21T09:30:00.000Z', end: '2026-12-21T11:30:00.000Z' },
        },
      ],
    });

    const result = findAvailableSlots(input);
    const insideBlock = result.slots.filter(
      (s) => s.startsAt >= '2026-12-21T09:30:00.000Z' && s.startsAt < '2026-12-21T11:30:00.000Z',
    );
    expect(insideBlock).toHaveLength(0);
    const rejectedAt15 = result.rejected.find((r) => r.startsAt === '2026-12-21T09:30:00.000Z');
    expect(rejectedAt15?.reasons).toContain('RESOURCE_BLOCKED');
  });

  it('returns no slots when physical resource is free but staff is on leave', () => {
    const input = makeBaseInput();
    input.staff[0]!.timeOff = [
      { start: '2026-12-21T00:00:00.000Z', end: '2026-12-22T00:00:00.000Z' },
    ];

    const result = findAvailableSlots(input);
    expect(result.slots).toHaveLength(0);
    expect(result.rejected.some((r) => r.reasons.includes('STAFF_UNAVAILABLE'))).toBe(true);
  });

  it('rejects a 4th online booking when 1 of 4 resources is protected, while still allowing a walk-in', () => {
    const resources: SchedulableResource[] = [
      { id: 'r-st-1', shopId: SHOP_ID, resourceTypeId: RT_STATION, name: 'Unit 1', active: true },
      { id: 'r-st-2', shopId: SHOP_ID, resourceTypeId: RT_STATION, name: 'Unit 2', active: true },
      { id: 'r-st-3', shopId: SHOP_ID, resourceTypeId: RT_STATION, name: 'Unit 3', active: true },
      { id: 'r-st-4', shopId: SHOP_ID, resourceTypeId: RT_STATION, name: 'Unit 4', active: true },
      { id: 'r-sf-1', shopId: SHOP_ID, resourceTypeId: RT_STAFF, name: 'Staff 1', active: true },
      { id: 'r-sf-2', shopId: SHOP_ID, resourceTypeId: RT_STAFF, name: 'Staff 2', active: true },
      { id: 'r-sf-3', shopId: SHOP_ID, resourceTypeId: RT_STAFF, name: 'Staff 3', active: true },
      { id: 'r-sf-4', shopId: SHOP_ID, resourceTypeId: RT_STAFF, name: 'Staff 4', active: true },
    ];

    const staff: SchedulableStaff[] = [1, 2, 3, 4].map((i) => ({
      id: `staff-${i}`,
      resourceId: `r-sf-${i}`,
      defaultResourceId: `r-st-${i}`,
      name: `Staff ${i}`,
      active: true,
      hours: [{ weekday: WEEKDAY_MON, startsAt: '10:00', endsAt: '12:00', isOff: false }],
      breaks: [],
      timeOff: [],
    }));

    const existing: ActiveAllocation[] = [1, 2, 3].flatMap((i) => [
      {
        id: `al-st-${i}`,
        resourceId: `r-st-${i}`,
        during: { start: '2026-12-21T04:30:00.000Z', end: '2026-12-21T05:00:00.000Z' },
        active: true,
        isOnline: true,
      },
      {
        id: `al-sf-${i}`,
        resourceId: `r-sf-${i}`,
        during: { start: '2026-12-21T04:30:00.000Z', end: '2026-12-21T05:00:00.000Z' },
        active: true,
        isOnline: true,
      },
    ]);

    const rule: CapacityRule = {
      id: 'cap-1',
      resourceTypeId: RT_STATION,
      weekday: WEEKDAY_MON,
      startsAt: '10:00',
      endsAt: '12:00',
      protectedUnits: 1,
    };

    const service: SchedulableService = {
      id: 'svc-cut',
      name: 'Cut',
      pricePaise: 20000,
      durationMinutes: 30,
      bufferAfterMinutes: 0,
      requiredResourceTypeId: RT_STATION,
      eligibleStaff: staff.map((s) => ({ staffId: s.id })),
    };

    const onlineInput = makeBaseInput({
      source: 'online',
      resources,
      staff,
      selectedServices: [service],
      shopHours: [{ weekday: WEEKDAY_MON, opensAt: '10:00', closesAt: '12:00', isClosed: false }],
      activeAllocations: existing,
      capacityRules: [rule],
    });

    const onlineRes = findAvailableSlots(onlineInput);
    expect(onlineRes.slots.find((s) => s.startsAt === '2026-12-21T04:30:00.000Z')).toBeUndefined();
    expect(
      onlineRes.rejected.find((r) => r.startsAt === '2026-12-21T04:30:00.000Z')?.reasons,
    ).toContain('CAPACITY_PROTECTED');

    // Walk-in ignores online protected pool and gets Unit 4 + Staff 4!
    const walkinSlot = findSlotForStartTime(
      { ...onlineInput, source: 'walkin' },
      '2026-12-21T04:30:00.000Z',
    );
    expect(walkinSlot).not.toBeNull();
    expect(walkinSlot!.items[0]!.resourceId).toBe('r-st-4');
    expect(walkinSlot!.items[0]!.staffId).toBe('staff-4');
  });

  it('rejects requests inside the minimum notice window', () => {
    const input = makeBaseInput({
      now: '2026-12-21T04:15:00.000Z', // 09:45 IST, min notice 30 min -> earliest 10:15 IST
    });
    const result = findAvailableSlots(input);
    expect(result.slots.find((s) => s.startsAt === '2026-12-21T04:30:00.000Z')).toBeUndefined();
    expect(
      result.rejected.find((r) => r.startsAt === '2026-12-21T04:30:00.000Z')?.reasons,
    ).toContain('BEFORE_MIN_NOTICE');
  });

  it('rejects preferred staff who cannot perform all selected services with STAFF_INELIGIBLE', () => {
    const input = makeBaseInput({
      preferredStaffId: 'staff-2',
      resources: [
        { id: 'res-staff-1', shopId: SHOP_ID, resourceTypeId: RT_STAFF, name: 'S1', active: true },
        { id: 'res-staff-2', shopId: SHOP_ID, resourceTypeId: RT_STAFF, name: 'S2', active: true },
        { id: 'res-st-1', shopId: SHOP_ID, resourceTypeId: RT_STATION, name: 'Unit 1', active: true },
      ],
      staff: [
        {
          id: 'staff-1',
          resourceId: 'res-staff-1',
          defaultResourceId: 'res-st-1',
          name: 'Vikram',
          active: true,
          hours: [{ weekday: WEEKDAY_MON, startsAt: '10:00', endsAt: '11:00', isOff: false }],
          breaks: [],
          timeOff: [],
        },
        {
          id: 'staff-2',
          resourceId: 'res-staff-2',
          defaultResourceId: 'res-st-1',
          name: 'Arjun',
          active: true,
          hours: [{ weekday: WEEKDAY_MON, startsAt: '10:00', endsAt: '11:00', isOff: false }],
          breaks: [],
          timeOff: [],
        },
      ],
    });
    // staff-2 can only do haircut, NOT shave/wash.
    input.selectedServices[0]!.eligibleStaff.push({ staffId: 'staff-2' });

    const result = findAvailableSlots(input);
    expect(result.slots).toHaveLength(0);
    expect(result.rejected.some((r) => r.reasons.includes('STAFF_INELIGIBLE'))).toBe(true);
  });

  it('applies per-staff price/duration overrides, service buffer, and shop buffer between items', () => {
    const input = makeBaseInput({
      policy: {
        timezone: TZ,
        slotIntervalMinutes: 15,
        bufferBetweenMinutes: 5,
        minNoticeMinutes: 0,
        maxAdvanceDays: 30,
        multiServiceMode: 'single_staff_sequence',
      },
      selectedServices: [
        {
          id: 's1',
          name: 'Cut',
          pricePaise: 25000,
          durationMinutes: 20,
          bufferAfterMinutes: 5,
          requiredResourceTypeId: RT_STATION,
          eligibleStaff: [{ staffId: 'staff-1', priceOverridePaise: 30000, durationOverrideMinutes: 25 }],
        },
        {
          id: 's2',
          name: 'Wash',
          pricePaise: 10000,
          durationMinutes: 10,
          bufferAfterMinutes: 0,
          requiredResourceTypeId: RT_BASIN,
          eligibleStaff: [{ staffId: 'staff-1' }],
        },
      ],
      resources: [
        { id: 'res-staff-1', shopId: SHOP_ID, resourceTypeId: RT_STAFF, name: 'S1', active: true },
        { id: 'res-st-1', shopId: SHOP_ID, resourceTypeId: RT_STATION, name: 'Unit 1', active: true },
        { id: 'res-bs-1', shopId: SHOP_ID, resourceTypeId: RT_BASIN, name: 'Basin 1', active: true },
      ],
    });

    const slot = findSlotForStartTime(input, '2026-12-21T04:30:00.000Z');
    expect(slot).not.toBeNull();
    // 25 (override) + 5 (service buffer) + 5 (between items) + 10 (wash) = 45 min
    expect(slot!.totalDurationMinutes).toBe(45);
    expect(slot!.totalPricePaise).toBe(40000);
    expect(slot!.items[0]!.resourceId).toBe('res-st-1');
    expect(slot!.items[1]!.resourceId).toBe('res-bs-1');
  });

  it('guarantees zero overlapping active allocations across randomized booking attempts (property test)', () => {
    // Deterministic LCG PRNG for reproducible property testing.
    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };

    const resources: SchedulableResource[] = [
      { id: 'r-sf-1', shopId: SHOP_ID, resourceTypeId: RT_STAFF, name: 'S1', active: true },
      { id: 'r-sf-2', shopId: SHOP_ID, resourceTypeId: RT_STAFF, name: 'S2', active: true },
      { id: 'r-st-1', shopId: SHOP_ID, resourceTypeId: RT_STATION, name: 'U1', active: true },
      { id: 'r-st-2', shopId: SHOP_ID, resourceTypeId: RT_STATION, name: 'U2', active: true },
    ];
    const staff: SchedulableStaff[] = [1, 2].map((i) => ({
      id: `staff-${i}`,
      resourceId: `r-sf-${i}`,
      defaultResourceId: `r-st-${i}`,
      name: `S${i}`,
      active: true,
      hours: [{ weekday: WEEKDAY_MON, startsAt: '09:00', endsAt: '21:00', isOff: false }],
      breaks: [],
      timeOff: [],
    }));
    const service: SchedulableService = {
      id: 'svc-1',
      name: 'Session',
      pricePaise: 20000,
      durationMinutes: 30,
      bufferAfterMinutes: 0,
      requiredResourceTypeId: RT_STATION,
      eligibleStaff: staff.map((s) => ({ staffId: s.id })),
    };

    const allocations: ActiveAllocation[] = [];
    const baseMs = Date.parse('2026-12-21T03:30:00.000Z'); // 09:00 IST

    for (let i = 0; i < 120; i++) {
      const slotIndex = Math.floor(rand() * 44); // 11 hours * 4 slots/hr
      const startIso = new Date(baseMs + slotIndex * 15 * 60_000).toISOString();
      const chosen = findSlotForStartTime(
        makeBaseInput({
          now: '2026-12-20T00:00:00.000Z',
          resources,
          staff,
          selectedServices: [service],
          shopHours: [{ weekday: WEEKDAY_MON, opensAt: '09:00', closesAt: '21:00', isClosed: false }],
          activeAllocations: allocations,
        }),
        startIso,
      );

      if (chosen) {
        for (const item of chosen.items) {
          allocations.push(
            {
              id: `al-sf-${allocations.length}`,
              resourceId: item.staffResourceId,
              during: { start: item.start, end: item.end },
              active: true,
              isOnline: true,
            },
            {
              id: `al-st-${allocations.length + 1}`,
              resourceId: item.resourceId,
              during: { start: item.start, end: item.end },
              active: true,
              isOnline: true,
            },
          );
        }
      }
    }

    // Invariant: for every resource, NO two active allocations ever overlap.
    const byResource = new Map<string, Array<[number, number]>>();
    for (const al of allocations) {
      const arr = byResource.get(al.resourceId) ?? [];
      arr.push([Date.parse(al.during.start), Date.parse(al.during.end)]);
      byResource.set(al.resourceId, arr);
    }

    for (const [, intervals] of byResource) {
      intervals.sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < intervals.length; i++) {
        expect(intervals[i]![0]).toBeGreaterThanOrEqual(intervals[i - 1]![1]);
      }
    }
  });

  it('is deterministic: identical input always returns identical output', () => {
    const input = makeBaseInput();
    expect(findAvailableSlots(input)).toEqual(findAvailableSlots(input));
  });

  it('benchmarks a 30-day search across 10 resources in under 300 ms', () => {
    const resources: SchedulableResource[] = [];
    const staff: SchedulableStaff[] = [];
    for (let i = 1; i <= 5; i++) {
      resources.push(
        { id: `r-st-${i}`, shopId: SHOP_ID, resourceTypeId: RT_STATION, name: `Unit ${i}`, active: true },
        { id: `r-sf-${i}`, shopId: SHOP_ID, resourceTypeId: RT_STAFF, name: `Staff ${i}`, active: true },
      );
      staff.push({
        id: `staff-${i}`,
        resourceId: `r-sf-${i}`,
        defaultResourceId: `r-st-${i}`,
        name: `Staff ${i}`,
        active: true,
        hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
          weekday,
          startsAt: '09:00',
          endsAt: '21:00',
          isOff: false,
        })),
        breaks: [{ weekday: 1, startsAt: '13:30', endsAt: '14:00' }],
        timeOff: [],
      });
    }

    const input = makeBaseInput({
      now: '2026-12-20T00:00:00.000Z',
      dateRange: { fromDate: '2026-12-21', toDate: '2027-01-19' }, // 30 days
      shopHours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
        weekday,
        opensAt: '09:00',
        closesAt: '21:00',
        isClosed: false,
      })),
      resources,
      staff,
      selectedServices: [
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
    });

    const t0 = performance.now();
    const res = findAvailableSlots(input);
    const elapsedMs = performance.now() - t0;

    expect(res.slots.length).toBeGreaterThan(1000);
    expect(elapsedMs).toBeLessThan(300);
  });
});
