import {
  enumerateDates,
  localToUtcMs,
  rangesOverlap,
  weekdayOfDate,
} from './time.js';
import type {
  CapacityRule,
  EngineInput,
  EngineOutput,
  ProposedItemAssignment,
  ProposedSlot,
  RejectionCode,
  SchedulableResource,
  SchedulableService,
  SchedulableStaff,
  SlotRejection,
} from './types.js';

interface NumericRange {
  start: number;
  end: number;
}

interface IndexedContext {
  nowMs: number;
  minStartMs: number;
  maxStartMs: number;
  allocsByResource: Map<string, NumericRange[]>;
  onlineAllocsByResource: Map<string, NumericRange[]>;
  blocksByResource: Map<string, NumericRange[]>;
  staffLoadMinutes: Map<string, number>;
  resourcesByType: Map<string, SchedulableResource[]>;
  closures: NumericRange[];
  activeResourceIds: Set<string>;
}

function buildContext(input: EngineInput): IndexedContext {
  const nowMs = Date.parse(input.now);
  const minStartMs =
    input.source === 'walkin'
      ? nowMs
      : nowMs + input.policy.minNoticeMinutes * 60_000;
  const maxStartMs = nowMs + input.policy.maxAdvanceDays * 86_400_000;

  const allocsByResource = new Map<string, NumericRange[]>();
  const onlineAllocsByResource = new Map<string, NumericRange[]>();
  const staffLoadMinutes = new Map<string, number>();

  for (const al of input.activeAllocations) {
    if (!al.active) continue;
    const range: NumericRange = { start: Date.parse(al.during.start), end: Date.parse(al.during.end) };
    const list = allocsByResource.get(al.resourceId) ?? [];
    list.push(range);
    allocsByResource.set(al.resourceId, list);

    if (al.isOnline) {
      const onlineList = onlineAllocsByResource.get(al.resourceId) ?? [];
      onlineList.push(range);
      onlineAllocsByResource.set(al.resourceId, onlineList);
    }

    const minutes = Math.max(0, (range.end - range.start) / 60_000);
    staffLoadMinutes.set(al.resourceId, (staffLoadMinutes.get(al.resourceId) ?? 0) + minutes);
  }

  const blocksByResource = new Map<string, NumericRange[]>();
  for (const blk of input.resourceBlocks) {
    const list = blocksByResource.get(blk.resourceId) ?? [];
    list.push({ start: Date.parse(blk.during.start), end: Date.parse(blk.during.end) });
    blocksByResource.set(blk.resourceId, list);
  }

  const resourcesByType = new Map<string, SchedulableResource[]>();
  const activeResourceIds = new Set<string>();
  for (const r of input.resources) {
    if (!r.active) continue;
    activeResourceIds.add(r.id);
    const list = resourcesByType.get(r.resourceTypeId) ?? [];
    list.push(r);
    resourcesByType.set(r.resourceTypeId, list);
  }
  for (const list of resourcesByType.values()) {
    list.sort((a, b) => a.id.localeCompare(b.id));
  }

  const closures = input.shopClosures.map((c) => ({
    start: Date.parse(c.start),
    end: Date.parse(c.end),
  }));

  return {
    nowMs,
    minStartMs,
    maxStartMs,
    allocsByResource,
    onlineAllocsByResource,
    blocksByResource,
    staffLoadMinutes,
    resourcesByType,
    closures,
    activeResourceIds,
  };
}

function hasOverlap(ranges: NumericRange[] | undefined, start: number, end: number): boolean {
  if (!ranges || ranges.length === 0) return false;
  for (const r of ranges) {
    if (rangesOverlap(start, end, r.start, r.end)) return true;
  }
  return false;
}

function nearestGapPenalty(ranges: NumericRange[] | undefined, start: number, end: number): number {
  if (!ranges || ranges.length === 0) return 0;
  let minGap = Number.MAX_SAFE_INTEGER;
  for (const r of ranges) {
    if (r.end <= start) minGap = Math.min(minGap, start - r.end);
    if (r.start >= end) minGap = Math.min(minGap, r.start - end);
  }
  return minGap === Number.MAX_SAFE_INTEGER ? 0 : minGap;
}

function getEffectiveTotals(services: SchedulableService[], bufferBetween: number, staffId?: string) {
  let totalPricePaise = 0;
  let totalDurationMinutes = 0;
  for (let i = 0; i < services.length; i++) {
    const svc = services[i]!;
    const override = staffId ? svc.eligibleStaff.find((e) => e.staffId === staffId) : undefined;
    totalPricePaise += override?.priceOverridePaise ?? svc.pricePaise;
    totalDurationMinutes += (override?.durationOverrideMinutes ?? svc.durationMinutes) + svc.bufferAfterMinutes;
    if (i < services.length - 1) {
      totalDurationMinutes += bufferBetween;
    }
  }
  return { totalPricePaise, totalDurationMinutes };
}

function violatesCapacityRules(
  input: EngineInput,
  ctx: IndexedContext,
  resourceTypeId: string,
  itemStart: number,
  itemEnd: number,
  dateStr: string,
  weekday: number,
): boolean {
  if (input.source !== 'online') return false;

  const matchingRules: CapacityRule[] = [];
  for (const rule of input.capacityRules) {
    if (rule.resourceTypeId !== resourceTypeId) continue;
    if (rule.weekday !== null && rule.weekday !== weekday) continue;
    const effective =
      rule.effectiveProtectedUnits !== null &&
      rule.effectiveProtectedUnits !== undefined &&
      (!rule.releasedFromIso || itemStart >= Date.parse(rule.releasedFromIso))
        ? rule.effectiveProtectedUnits
        : rule.protectedUnits;
    if (effective <= 0) continue;

    let winStart = itemStart;
    let winEnd = itemEnd;
    if (rule.during) {
      winStart = Date.parse(rule.during.start);
      winEnd = Date.parse(rule.during.end);
    } else if (rule.startsAt && rule.endsAt) {
      winStart = localToUtcMs(dateStr, rule.startsAt, input.policy.timezone);
      winEnd = localToUtcMs(dateStr, rule.endsAt, input.policy.timezone);
    }
    if (rangesOverlap(itemStart, itemEnd, winStart, winEnd)) {
      matchingRules.push(rule);
    }
  }

  if (matchingRules.length === 0) return false;

  const units = ctx.resourcesByType.get(resourceTypeId) ?? [];
  const totalUnits = units.length;

  // Sweep start/end points inside [itemStart, itemEnd) to verify peak online usage + 1 <= maxAllowed.
  for (const rule of matchingRules) {
    const rawEffective =
      rule.effectiveProtectedUnits !== null &&
      rule.effectiveProtectedUnits !== undefined &&
      (!rule.releasedFromIso || itemStart >= Date.parse(rule.releasedFromIso))
        ? rule.effectiveProtectedUnits
        : rule.protectedUnits;
    const protectedUnits = Math.min(totalUnits, Math.max(0, rawEffective));
    const maxOnlineAllowed = totalUnits - protectedUnits;

    const checkpoints = new Set<number>([itemStart]);
    for (const unit of units) {
      const onlineRanges = ctx.onlineAllocsByResource.get(unit.id);
      if (!onlineRanges) continue;
      for (const r of onlineRanges) {
        if (r.start >= itemStart && r.start < itemEnd) checkpoints.add(r.start);
        if (r.end > itemStart && r.end < itemEnd) checkpoints.add(r.end);
      }
    }

    for (const t of checkpoints) {
      let concurrentOnline = 0;
      for (const unit of units) {
        const onlineRanges = ctx.onlineAllocsByResource.get(unit.id);
        if (!onlineRanges) continue;
        for (const r of onlineRanges) {
          if (t >= r.start && t < r.end) {
            concurrentOnline++;
            break;
          }
        }
      }
      if (concurrentOnline + 1 > maxOnlineAllowed) {
        return true;
      }
    }
  }

  return false;
}

interface CandidateSolution {
  slot: ProposedSlot;
  score: [number, number, number, string];
}

interface PrecomputedStaffDay {
  staff: SchedulableStaff;
  shiftStart: number;
  shiftEnd: number;
  breaks: NumericRange[];
  timeOff: NumericRange[];
  eligibleAll: boolean;
}

function evaluateCandidateStart(
  input: EngineInput,
  ctx: IndexedContext,
  startMs: number,
  dateStr: string,
  weekday: number,
  dayOpenMs: number,
  dayCloseMs: number,
  staffDays?: PrecomputedStaffDay[],
): { slot: ProposedSlot | null; reasons: RejectionCode[] } {
  const reasons = new Set<RejectionCode>();

  if (startMs < ctx.minStartMs) {
    reasons.add('BEFORE_MIN_NOTICE');
    return { slot: null, reasons: Array.from(reasons) };
  }
  if (startMs > ctx.maxStartMs) {
    reasons.add('BEYOND_MAX_ADVANCE');
    return { slot: null, reasons: Array.from(reasons) };
  }

  const preparedPool: PrecomputedStaffDay[] =
    staffDays ??
    input.staff
      .filter((st) => st.active && ctx.activeResourceIds.has(st.resourceId))
      .filter((st) => input.preferredStaffId === 'any' || st.id === input.preferredStaffId)
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((st) => {
        const workHour = st.hours.find((h) => h.weekday === weekday);
        const shiftStart = workHour && !workHour.isOff ? localToUtcMs(dateStr, workHour.startsAt, input.policy.timezone) : -1;
        const shiftEnd = workHour && !workHour.isOff ? localToUtcMs(dateStr, workHour.endsAt, input.policy.timezone) : -1;
        return {
          staff: st,
          shiftStart,
          shiftEnd,
          breaks: st.breaks
            .filter((b) => b.weekday === weekday)
            .map((b) => ({
              start: localToUtcMs(dateStr, b.startsAt, input.policy.timezone),
              end: localToUtcMs(dateStr, b.endsAt, input.policy.timezone),
            })),
          timeOff: st.timeOff.map((t) => ({ start: Date.parse(t.start), end: Date.parse(t.end) })),
          eligibleAll: input.selectedServices.every((svc) => svc.eligibleStaff.some((e) => e.staffId === st.id)),
        };
      });

  if (preparedPool.length === 0) {
    reasons.add('STAFF_INELIGIBLE');
    return { slot: null, reasons: Array.from(reasons) };
  }

  const solutions: CandidateSolution[] = [];

  // Default mode: one staff member performs all selected services in sequence.
  for (const pd of preparedPool) {
    const st = pd.staff;
    if (!pd.eligibleAll) {
      reasons.add('STAFF_INELIGIBLE');
      continue;
    }

    if (pd.shiftStart < 0 || pd.shiftEnd < 0) {
      reasons.add('STAFF_UNAVAILABLE');
      continue;
    }
    const { shiftStart, shiftEnd, breaks, timeOff } = pd;

    const items: ProposedItemAssignment[] = [];
    let cursorMs = startMs;
    let totalPricePaise = 0;
    let failed = false;
    let preferredResourceId: string | null = input.preferredResourceId ?? st.defaultResourceId;
    let gapScore = 0;

    for (let i = 0; i < input.selectedServices.length; i++) {
      const svc = input.selectedServices[i]!;
      const override = svc.eligibleStaff.find((e) => e.staffId === st.id);
      const durationMinutes = override?.durationOverrideMinutes ?? svc.durationMinutes;
      const pricePaise = override?.priceOverridePaise ?? svc.pricePaise;
      const itemStart = cursorMs;
      const itemEnd = itemStart + durationMinutes * 60_000;
      const blockEnd = itemEnd + svc.bufferAfterMinutes * 60_000;

      // Shop hours & closures check.
      if (itemStart < dayOpenMs || blockEnd > dayCloseMs) {
        reasons.add('OUTSIDE_SHOP_HOURS');
        failed = true;
        break;
      }
      if (hasOverlap(ctx.closures, itemStart, blockEnd)) {
        reasons.add('SHOP_CLOSED');
        failed = true;
        break;
      }

      // Staff working shift, leave, break, and overlap checks.
      if (itemStart < shiftStart || blockEnd > shiftEnd || hasOverlap(timeOff, itemStart, blockEnd)) {
        reasons.add('STAFF_UNAVAILABLE');
        failed = true;
        break;
      }
      if (hasOverlap(breaks, itemStart, blockEnd)) {
        reasons.add('BREAK_CONFLICT');
        failed = true;
        break;
      }
      if (hasOverlap(ctx.allocsByResource.get(st.resourceId), itemStart, blockEnd)) {
        reasons.add('STAFF_UNAVAILABLE');
        failed = true;
        break;
      }

      // Capacity pool check for this resource type (swept start/end points).
      if (
        violatesCapacityRules(
          input,
          ctx,
          svc.requiredResourceTypeId,
          itemStart,
          blockEnd,
          dateStr,
          weekday,
        )
      ) {
        reasons.add('CAPACITY_PROTECTED');
        failed = true;
        break;
      }

      // Find an available physical resource of required type (prefer same resource across items).
      const typeResources = ctx.resourcesByType.get(svc.requiredResourceTypeId) ?? [];
      if (typeResources.length === 0) {
        reasons.add('RESOURCE_UNAVAILABLE');
        failed = true;
        break;
      }

      const orderedResources = [...typeResources].sort((a, b) => {
        const aPref = a.id === preferredResourceId ? 0 : 1;
        const bPref = b.id === preferredResourceId ? 0 : 1;
        if (aPref !== bPref) return aPref - bPref;
        return a.id.localeCompare(b.id);
      });

      let chosenResource: SchedulableResource | null = null;
      let sawBlock = false;
      let sawBusy = false;
      for (const candidateRes of orderedResources) {
        if (input.preferredResourceId && candidateRes.id !== input.preferredResourceId) {
          continue;
        }
        if (hasOverlap(ctx.blocksByResource.get(candidateRes.id), itemStart, blockEnd)) {
          sawBlock = true;
          continue;
        }
        if (hasOverlap(ctx.allocsByResource.get(candidateRes.id), itemStart, blockEnd)) {
          sawBusy = true;
          continue;
        }
        chosenResource = candidateRes;
        break;
      }

      if (!chosenResource) {
        if (sawBlock && !sawBusy) {
          reasons.add('RESOURCE_BLOCKED');
        } else {
          reasons.add(sawBlock ? 'RESOURCE_BLOCKED' : 'RESOURCE_UNAVAILABLE');
        }
        failed = true;
        break;
      }

      preferredResourceId = chosenResource.id;
      gapScore += nearestGapPenalty(ctx.allocsByResource.get(chosenResource.id), itemStart, blockEnd);
      totalPricePaise += pricePaise;

      items.push({
        sequence: i,
        serviceId: svc.id,
        staffId: st.id,
        staffResourceId: st.resourceId,
        resourceId: chosenResource.id,
        resourceTypeId: svc.requiredResourceTypeId,
        start: new Date(itemStart).toISOString(),
        end: new Date(blockEnd).toISOString(),
        durationMinutes,
        bufferAfterMinutes: svc.bufferAfterMinutes,
        pricePaise,
      });

      cursorMs = blockEnd + (i < input.selectedServices.length - 1 ? input.policy.bufferBetweenMinutes * 60_000 : 0);
    }

    if (failed) continue;

    const totalDurationMinutes = Math.round((cursorMs - startMs) / 60_000);
    const preferredRank = input.preferredStaffId === st.id ? 0 : 1;
    const loadMinutes = ctx.staffLoadMinutes.get(st.resourceId) ?? 0;

    solutions.push({
      slot: {
        startsAt: new Date(startMs).toISOString(),
        endsAt: new Date(cursorMs).toISOString(),
        totalPricePaise,
        totalDurationMinutes,
        items,
      },
      score: [preferredRank, gapScore, loadMinutes, st.id],
    });
  }

  if (solutions.length === 0) {
    return { slot: null, reasons: Array.from(reasons) };
  }

  solutions.sort((a, b) => {
    for (let i = 0; i < 3; i++) {
      const diff = (a.score[i] as number) - (b.score[i] as number);
      if (diff !== 0) return diff;
    }
    return a.score[3].localeCompare(b.score[3]);
  });

  return { slot: solutions[0]!.slot, reasons: [] };
}

/** Computes all bookable start times across the requested date range. */
export function findAvailableSlots(input: EngineInput): EngineOutput {
  if (input.selectedServices.length === 0) {
    return { totalPricePaise: 0, totalDurationMinutes: 0, slots: [], rejected: [] };
  }

  const preferredForTotal = input.preferredStaffId === 'any' ? undefined : input.preferredStaffId;
  const { totalPricePaise, totalDurationMinutes } = getEffectiveTotals(
    input.selectedServices,
    input.policy.bufferBetweenMinutes,
    preferredForTotal,
  );

  const ctx = buildContext(input);
  const intervalMs = Math.max(5, input.policy.slotIntervalMinutes) * 60_000;
  const dates = enumerateDates(input.dateRange.fromDate, input.dateRange.toDate);
  const slots: ProposedSlot[] = [];
  const rejected: SlotRejection[] = [];

  for (const dateStr of dates) {
    const weekday = weekdayOfDate(dateStr);
    const shopHour = input.shopHours.find((h) => h.weekday === weekday);
    if (!shopHour || shopHour.isClosed) continue;

    const dayOpenMs = localToUtcMs(dateStr, shopHour.opensAt, input.policy.timezone);
    const dayCloseMs = localToUtcMs(dateStr, shopHour.closesAt, input.policy.timezone);

    // Skip entire day if a full-day closure wraps opening hours.
    if (ctx.closures.some((c) => c.start <= dayOpenMs && c.end >= dayCloseMs)) {
      rejected.push({ startsAt: new Date(dayOpenMs).toISOString(), reasons: ['SHOP_CLOSED'] });
      continue;
    }

    // Precompute staff shifts, breaks & time-off ONCE per day (avoids Intl calls inside slot loop).
    const staffDays: PrecomputedStaffDay[] = input.staff
      .filter((st) => st.active && ctx.activeResourceIds.has(st.resourceId))
      .filter((st) => input.preferredStaffId === 'any' || st.id === input.preferredStaffId)
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((st) => {
        const workHour = st.hours.find((h) => h.weekday === weekday);
        const shiftStart = workHour && !workHour.isOff ? localToUtcMs(dateStr, workHour.startsAt, input.policy.timezone) : -1;
        const shiftEnd = workHour && !workHour.isOff ? localToUtcMs(dateStr, workHour.endsAt, input.policy.timezone) : -1;
        return {
          staff: st,
          shiftStart,
          shiftEnd,
          breaks: st.breaks
            .filter((b) => b.weekday === weekday)
            .map((b) => ({
              start: localToUtcMs(dateStr, b.startsAt, input.policy.timezone),
              end: localToUtcMs(dateStr, b.endsAt, input.policy.timezone),
            })),
          timeOff: st.timeOff.map((t) => ({ start: Date.parse(t.start), end: Date.parse(t.end) })),
          eligibleAll: input.selectedServices.every((svc) => svc.eligibleStaff.some((e) => e.staffId === st.id)),
        };
      });

    for (let cursor = dayOpenMs; cursor + totalDurationMinutes * 60_000 <= dayCloseMs; cursor += intervalMs) {
      const outcome = evaluateCandidateStart(
        input,
        ctx,
        cursor,
        dateStr,
        weekday,
        dayOpenMs,
        dayCloseMs,
        staffDays,
      );
      if (outcome.slot) {
        slots.push(outcome.slot);
      } else if (outcome.reasons.length > 0) {
        rejected.push({
          startsAt: new Date(cursor).toISOString(),
          reasons: outcome.reasons,
        });
      }
    }
  }

  return { totalPricePaise, totalDurationMinutes, slots, rejected };
}

/** Validates and returns a proposed assignment for one exact UTC start timestamp. */
export function findSlotForStartTime(input: EngineInput, startsAtIso: string): ProposedSlot | null {
  if (input.selectedServices.length === 0) return null;

  const startMs = Date.parse(startsAtIso);
  // Derive local calendar date in shop timezone for hour lookup.
  const localParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: input.policy.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(startMs));

  const weekday = weekdayOfDate(localParts);
  const shopHour = input.shopHours.find((h) => h.weekday === weekday);
  if (!shopHour || shopHour.isClosed) return null;

  const dayOpenMs = localToUtcMs(localParts, shopHour.opensAt, input.policy.timezone);
  const dayCloseMs = localToUtcMs(localParts, shopHour.closesAt, input.policy.timezone);
  const ctx = buildContext(input);

  const outcome = evaluateCandidateStart(
    input,
    ctx,
    startMs,
    localParts,
    weekday,
    dayOpenMs,
    dayCloseMs,
  );
  return outcome.slot;
}
