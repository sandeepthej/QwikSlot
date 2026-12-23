import { performance } from 'node:perf_hooks';
import { findAvailableSlots } from '../packages/scheduling-engine/dist/index.js';

function percentile(sorted, p) {
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

function makeInput(days = 1) {
  const resources = [];
  const staff = [];
  for (let i = 1; i <= 5; i++) {
    resources.push(
      { id: `u-${i}`, shopId: 's1', resourceTypeId: 'rt-station', name: `Unit ${i}`, active: true },
      { id: `sf-${i}`, shopId: 's1', resourceTypeId: 'rt-staff', name: `Staff ${i}`, active: true },
    );
    staff.push({
      id: `st-${i}`,
      resourceId: `sf-${i}`,
      defaultResourceId: `u-${i}`,
      name: `Staff ${i}`,
      active: true,
      hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startsAt: '09:00', endsAt: '21:00', isOff: false })),
      breaks: [{ weekday: 1, startsAt: '13:30', endsAt: '14:00' }],
      timeOff: [],
    });
  }

  const end = new Date(Date.UTC(2026, 11, 21 + days - 1)).toISOString().slice(0, 10);
  return {
    now: '2026-12-20T00:00:00.000Z',
    source: 'online',
    policy: {
      timezone: 'Asia/Kolkata',
      slotIntervalMinutes: 15,
      bufferBetweenMinutes: 0,
      minNoticeMinutes: 30,
      maxAdvanceDays: 30,
      multiServiceMode: 'single_staff_sequence',
    },
    selectedServices: [
      {
        id: 'svc-1',
        name: 'Haircut',
        pricePaise: 25000,
        durationMinutes: 30,
        bufferAfterMinutes: 0,
        requiredResourceTypeId: 'rt-station',
        eligibleStaff: staff.map((s) => ({ staffId: s.id })),
      },
    ],
    preferredStaffId: 'any',
    dateRange: { fromDate: '2026-12-21', toDate: end },
    shopHours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opensAt: '09:00', closesAt: '21:00', isClosed: false })),
    shopClosures: [],
    resources,
    staff,
    resourceBlocks: [],
    activeAllocations: [],
    capacityRules: [],
  };
}

// Warmup JIT
findAvailableSlots(makeInput(1));
findAvailableSlots(makeInput(30));

// 1) 100 single-day slot searches (target: p95 < 500 ms)
const dayInput = makeInput(1);
const dayLatencies = [];
for (let i = 0; i < 100; i++) {
  const t0 = performance.now();
  findAvailableSlots(dayInput);
  dayLatencies.push(performance.now() - t0);
}
dayLatencies.sort((a, b) => a - b);

// 2) 10 thirty-day searches across 10 resources (target: < 300 ms)
const monthInput = makeInput(30);
const monthLatencies = [];
let monthSlotCount = 0;
for (let i = 0; i < 10; i++) {
  const t0 = performance.now();
  const out = findAvailableSlots(monthInput);
  monthSlotCount = out.slots.length;
  monthLatencies.push(performance.now() - t0);
}
monthLatencies.sort((a, b) => a - b);

const report = {
  singleDaySearch100Runs: {
    p50Ms: Number(percentile(dayLatencies, 50).toFixed(2)),
    p95Ms: Number(percentile(dayLatencies, 95).toFixed(2)),
    p99Ms: Number(percentile(dayLatencies, 99).toFixed(2)),
    targetP95Ms: 500,
    pass: percentile(dayLatencies, 95) < 500,
  },
  thirtyDayTenResources10Runs: {
    slotsGenerated: monthSlotCount,
    p50Ms: Number(percentile(monthLatencies, 50).toFixed(2)),
    p95Ms: Number(percentile(monthLatencies, 95).toFixed(2)),
    maxMs: Number(monthLatencies[monthLatencies.length - 1].toFixed(2)),
    targetMs: 300,
    pass: percentile(monthLatencies, 95) < 300,
  },
};

console.log(JSON.stringify(report, null, 2));
if (!report.singleDaySearch100Runs.pass || !report.thirtyDayTenResources10Runs.pass) {
  process.exit(1);
}

