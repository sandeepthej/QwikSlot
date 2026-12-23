import { randomUUID } from 'node:crypto';
import {
  findAvailableSlots,
  findSlotForStartTime,
  rangesOverlap,
  type ActiveAllocation,
  type CapacityRule,
  type EngineInput,
  type ProposedItemAssignment,
  type ResourceBlock,
  type SchedulableResource,
  type SchedulableService,
  type SchedulableStaff,
  type ShopHourRule,
  type ShopPolicy,
  type TimeRange,
} from '@slotsync/scheduling-engine';
import type {
  BookingHoldInput,
  BookingSource,
  BookingStatus,
  CapacityRuleCreateInput,
  PaymentStatus,
  QuickCapacityInput,
  QueueState,
  ResourceBlockCreateInput,
  ResourceState,
  SlotSearchInput,
  WalkinCreateInput,
} from '@slotsync/shared';
import { createManageToken, generateBookingCode, hashManageToken, verifyManageToken } from '../lib/manageToken.js';
import type { AvailabilityBroadcaster } from '../lib/realtime.js';

export interface SchedulableShopSnapshot {
  id: string;
  slug: string;
  name: string;
  category: string;
  addressLine: string;
  city: string;
  state: string;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  holdMinutes: number;
  cancellationWindowMinutes: number;
  paymentMode: 'pay_at_shop' | 'deposit' | 'full_prepayment';
  policy: ShopPolicy;
  shopHours: ShopHourRule[];
  shopClosures: TimeRange[];
  resources: SchedulableResource[];
  staff: SchedulableStaff[];
  services: SchedulableService[];
  resourceBlocks: ResourceBlock[];
  capacityRules: CapacityRule[];
}

export interface BookingRecord {
  id: string;
  bookingCode: string;
  shopId: string;
  shopSlug: string;
  shopName: string;
  shopAddress: string;
  timezone: string;
  source: BookingSource;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  customerName: string;
  customerPhone: string;
  startsAt: string;
  endsAt: string;
  totalPricePaise: number;
  totalDurationMinutes: number;
  holdExpiresAt: string | null;
  manageTokenHash: string;
  notes: string;
  cancellationReason: string | null;
  preferredStaffId: string | 'any';
  items: ProposedItemAssignment[];
  createdAt: string;
}

export interface HoldOutcome {
  ok: true;
  booking: BookingRecord;
  manageToken: string;
}

export interface SlotTakenOutcome {
  ok: false;
  code: 'SLOT_TAKEN' | 'SHOP_NOT_FOUND' | 'INVALID_SERVICE' | 'BOOKING_LIMIT_EXCEEDED';
  message: string;
  alternatives: Array<{ startsAt: string; endsAt: string; totalPricePaise: number }>;
}

export interface QueueEntryView {
  tokenNumber: number;
  bookingId: string;
  bookingCode: string;
  customerName: string;
  source: BookingSource;
  bookingStatus: BookingStatus;
  queueState: QueueState;
  startsAt: string;
  endsAt: string;
  estimatedWaitMinutes: number;
  items: ProposedItemAssignment[];
}

export interface StoredCapacityRule extends CapacityRule {
  shopId: string;
  releaseAfterMinutes: number;
  minNoticeForReleaseMinutes: number;
  mode: 'fixed' | 'auto_release';
  active: boolean;
}

export interface CapacitySummary {
  resourceTypeId: string;
  totalUnits: number;
  protectedUnits: number;
  effectiveProtectedUnits: number;
  onlineCapacity: number;
}
export interface DerivedResourceCard {
  resourceId: string;
  resourceTypeId: string;
  name: string;
  derivedStatus: ResourceState;
  activeBlock: { id: string; kind: 'manual' | 'maintenance'; reason: string; during: TimeRange } | null;
  currentBookingCode: string | null;
  nextBookingCode: string | null;
}

export interface BookingService {
  searchSlots(slug: string, input: SlotSearchInput, nowIso?: string): Promise<{
    shop: Pick<SchedulableShopSnapshot, 'id' | 'slug' | 'name' | 'policy' | 'paymentMode'>;
    result: ReturnType<typeof findAvailableSlots>;
  } | null>;

  holdBooking(
    input: BookingHoldInput,
    options?: { idempotencyKey?: string; nowIso?: string; source?: BookingSource },
  ): Promise<{ status: number; body: Record<string, unknown> }>;

  confirmBooking(
    bookingId: string,
    options?: { idempotencyKey?: string; nowIso?: string },
  ): Promise<{ status: number; body: Record<string, unknown> }>;

  getManagedBooking(bookingCode: string, token: string): Promise<BookingRecord | null>;

  cancelManagedBooking(
    bookingCode: string,
    token: string,
    reason: string,
    nowIso?: string,
  ): Promise<{ status: number; body: Record<string, unknown> }>;

  rescheduleManagedBooking(
    bookingCode: string,
    token: string,
    newStartsAt: string,
    nowIso?: string,
  ): Promise<{ status: number; body: Record<string, unknown> }>;

  listShopBookings(shopId: string): Promise<BookingRecord[]>;

  // Phase 3 owner operations
  getLiveResourceBoard(shopId: string, nowIso?: string): Promise<DerivedResourceCard[]>;
  createResourceBlockSafe(
    shopId: string,
    input: ResourceBlockCreateInput,
  ): Promise<{ status: number; body: Record<string, unknown> }>;
  deleteResourceBlock(shopId: string, blockId: string): Promise<boolean>;
  registerWalkin(
    shopId: string,
    input: WalkinCreateInput,
    nowIso?: string,
  ): Promise<{ status: number; body: Record<string, unknown> }>;
  getQueue(shopId: string, nowIso?: string): Promise<QueueEntryView[]>;
  startService(
    shopId: string,
    bookingId: string,
    nowIso?: string,
  ): Promise<{ status: number; body: Record<string, unknown> }>;
  completeService(
    shopId: string,
    bookingId: string,
    nowIso?: string,
  ): Promise<{ status: number; body: Record<string, unknown> }>;
  markNoShow(
    shopId: string,
    bookingId: string,
  ): Promise<{ status: number; body: Record<string, unknown> }>;
  extendService(
    shopId: string,
    bookingId: string,
    minutes: 5 | 10 | 15,
    nowIso?: string,
  ): Promise<{ status: number; body: Record<string, unknown> }>;
  // Phase 4 dynamic capacity
  listCapacityRules(shopId: string): Promise<StoredCapacityRule[]>;
  createCapacityRule(
    shopId: string,
    input: CapacityRuleCreateInput,
  ): Promise<StoredCapacityRule>;
  setQuickOnlineCapacity(
    shopId: string,
    input: QuickCapacityInput,
    nowIso?: string,
  ): Promise<{ status: number; body: Record<string, unknown> }>;
  getCapacitySummary(shopId: string, resourceTypeId: string, nowIso?: string): Promise<CapacitySummary>;
  runSmartCapacityRelease(nowIso?: string): Promise<{
    evaluatedAt: string;
    releasedRules: number;
    protectedRules: number;
    changedRules: number;
  }>;
  getActiveAllocationsDebug?(shopId: string): Array<ActiveAllocation & { bookingId: string }>;
  getBookingCountForDebug?(shopId: string): number;
}

/** Simple async per-key mutex modeling PostgreSQL `pg_advisory_xact_lock(shop_id)`. */
class ShopAdvisoryLock {
  private readonly queues = new Map<string, Promise<unknown>>();

  async runExclusive<T>(shopId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.queues.get(shopId) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.queues.set(shopId, prev.then(() => next));

    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }
}

export function createInMemoryBookingService(
  initialShops: SchedulableShopSnapshot[],
  manageSecret: string,
  broadcaster?: AvailabilityBroadcaster,
): BookingService {
  const shops = new Map(initialShops.map((s) => [s.id, s]));
  const shopsBySlug = new Map(initialShops.map((s) => [s.slug, s]));
  const bookings = new Map<string, BookingRecord>();
  const bookingsByCode = new Map<string, BookingRecord>();
  const allocations: Array<ActiveAllocation & { bookingId: string; shopId: string }> = [];
  const blocks: Array<ResourceBlock & { shopId: string; kind: 'manual' | 'maintenance'; reason: string }> = [];
  const dynamicRules: StoredCapacityRule[] = [];
  const queueTokens = new Map<string, { tokenNumber: number; queueState: QueueState }>();
  const shopTokenCounters = new Map<string, number>();
  const idempotency = new Map<string, { status: number; body: Record<string, unknown> }>();
  const lock = new ShopAdvisoryLock();

  function localDate(iso: string, timeZone: string): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(iso));
  }

  function emitChanged(shop: SchedulableShopSnapshot, iso: string) {
    broadcaster?.publish({
      shopId: shop.id,
      shopSlug: shop.slug,
      date: localDate(iso, shop.policy.timezone),
    });
  }

  function purgeExpiredHolds(shopId: string, nowMs: number) {
    for (const b of bookings.values()) {
      if (b.shopId === shopId && b.status === 'held' && b.holdExpiresAt && Date.parse(b.holdExpiresAt) <= nowMs) {
        b.status = 'expired';
        for (const al of allocations) {
          if (al.bookingId === b.id && al.active) {
            al.active = false;
          }
        }
      }
    }
  }

  function hasExclusionConflict(resourceId: string, startIso: string, endIso: string): boolean {
    const s = Date.parse(startIso);
    const e = Date.parse(endIso);
    return allocations.some(
      (al) =>
        al.active &&
        al.resourceId === resourceId &&
        rangesOverlap(s, e, Date.parse(al.during.start), Date.parse(al.during.end)),
    );
  }

  function buildEngineInput(
    shop: SchedulableShopSnapshot,
    selectedServices: SchedulableService[],
    staffId: string | 'any',
    fromDate: string,
    toDate: string,
    nowIso: string,
    source: BookingSource,
    excludeBookingId?: string,
  ): EngineInput {
    return {
      now: nowIso,
      source,
      policy: shop.policy,
      selectedServices,
      preferredStaffId: staffId,
      dateRange: { fromDate, toDate },
      shopHours: shop.shopHours,
      shopClosures: shop.shopClosures,
      resources: shop.resources,
      staff: shop.staff,
      resourceBlocks: [
        ...shop.resourceBlocks,
        ...blocks.filter((bl) => bl.shopId === shop.id),
      ],
      capacityRules: [
        ...shop.capacityRules,
        ...dynamicRules.filter((dr) => dr.shopId === shop.id && dr.active),
      ],
      activeAllocations: allocations.filter(
        (al) => al.shopId === shop.id && al.active && al.bookingId !== excludeBookingId,
      ),
    };
  }

  function getAlternatives(
    shop: SchedulableShopSnapshot,
    selectedServices: SchedulableService[],
    staffId: string | 'any',
    targetStartIso: string,
    nowIso: string,
    source: BookingSource,
  ) {
    const dateStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: shop.policy.timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(targetStartIso));
    const output = findAvailableSlots(
      buildEngineInput(shop, selectedServices, staffId, dateStr, dateStr, nowIso, source),
    );
    const targetMs = Date.parse(targetStartIso);
    return [...output.slots]
      .sort((a, b) => Math.abs(Date.parse(a.startsAt) - targetMs) - Math.abs(Date.parse(b.startsAt) - targetMs))
      .slice(0, 3)
      .map((s) => ({
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        totalPricePaise: s.totalPricePaise,
      }));
  }

  return {
    async searchSlots(slug, input, nowIso = new Date().toISOString()) {
      const shop = shopsBySlug.get(slug);
      if (!shop || shop.status !== 'approved') return null;

      const selected = input.serviceIds
        .map((id) => shop.services.find((s) => s.id === id))
        .filter((s): s is SchedulableService => Boolean(s));
      if (selected.length !== input.serviceIds.length) return null;

      purgeExpiredHolds(shop.id, Date.parse(nowIso));
      const result = findAvailableSlots(
        buildEngineInput(shop, selected, input.staffId, input.fromDate, input.toDate, nowIso, 'online'),
      );
      return {
        shop: {
          id: shop.id,
          slug: shop.slug,
          name: shop.name,
          policy: shop.policy,
          paymentMode: shop.paymentMode,
        },
        result,
      };
    },

    async holdBooking(input, options = {}) {
      const idempKey = options.idempotencyKey ? `hold:${options.idempotencyKey}` : null;
      if (idempKey && idempotency.has(idempKey)) {
        return idempotency.get(idempKey)!;
      }

      const shop = shopsBySlug.get(input.shopSlug);
      if (!shop || shop.status !== 'approved') {
        return {
          status: 404,
          body: { error: { code: 'SHOP_NOT_FOUND', message: 'Shop not found or not approved' } },
        };
      }

      const selected = input.serviceIds
        .map((id) => shop.services.find((s) => s.id === id))
        .filter((s): s is SchedulableService => Boolean(s));
      if (selected.length !== input.serviceIds.length) {
        return {
          status: 400,
          body: { error: { code: 'INVALID_SERVICE', message: 'One or more services are invalid' } },
        };
      }

      const nowIso = options.nowIso ?? new Date().toISOString();
      const nowMs = Date.parse(nowIso);
      const source = options.source ?? 'online';

      const result = await lock.runExclusive(shop.id, async () => {
        purgeExpiredHolds(shop.id, nowMs);

        // Abuse limit (Section 5): max 3 active future bookings per phone per shop.
        const activeForPhone = Array.from(bookings.values()).filter(
          (b) =>
            b.shopId === shop.id &&
            b.customerPhone === input.customerPhone &&
            (b.status === 'held' || b.status === 'confirmed' || b.status === 'checked_in' || b.status === 'in_service') &&
            Date.parse(b.endsAt) > nowMs,
        );
        if (activeForPhone.length >= 3) {
          return {
            status: 429,
            body: {
              error: {
                code: 'BOOKING_LIMIT_EXCEEDED',
                message: 'Maximum 3 active future bookings allowed per phone number at this shop.',
              },
            },
          };
        }

        const dateStr = new Intl.DateTimeFormat('en-CA', {
          timeZone: shop.policy.timezone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date(input.startsAt));

        const proposed = findSlotForStartTime(
          buildEngineInput(shop, selected, input.staffId, dateStr, dateStr, nowIso, source),
          input.startsAt,
        );

        if (!proposed) {
          return {
            status: 409,
            body: {
              error: {
                code: 'SLOT_TAKEN',
                message: 'That slot was just booked. Please pick another time.',
              },
              alternatives: getAlternatives(shop, selected, input.staffId, input.startsAt, nowIso, source),
            },
          };
        }

        // Last line of defense: mimic GiST exclusion constraint check before commit.
        for (const item of proposed.items) {
          if (
            hasExclusionConflict(item.staffResourceId, item.start, item.end) ||
            hasExclusionConflict(item.resourceId, item.start, item.end)
          ) {
            return {
              status: 409,
              body: {
                error: {
                  code: 'SLOT_TAKEN',
                  message: 'That slot was just booked. Please pick another time.',
                },
                alternatives: getAlternatives(shop, selected, input.staffId, input.startsAt, nowIso, source),
              },
            };
          }
        }

        const bookingId = randomUUID();
        const bookingCode = generateBookingCode();
        const manageToken = createManageToken(bookingCode, manageSecret);
        const holdExpiresAt =
          shop.paymentMode === 'pay_at_shop'
            ? new Date(nowMs + shop.holdMinutes * 60_000).toISOString()
            : new Date(nowMs + shop.holdMinutes * 60_000).toISOString();

        const record: BookingRecord = {
          id: bookingId,
          bookingCode,
          shopId: shop.id,
          shopSlug: shop.slug,
          shopName: shop.name,
          shopAddress: `${shop.addressLine}, ${shop.city}, ${shop.state}`,
          timezone: shop.policy.timezone,
          source,
          status: 'held',
          paymentStatus: 'unpaid',
          customerName: input.customerName,
          customerPhone: input.customerPhone,
          startsAt: proposed.startsAt,
          endsAt: proposed.endsAt,
          totalPricePaise: proposed.totalPricePaise,
          totalDurationMinutes: proposed.totalDurationMinutes,
          holdExpiresAt,
          manageTokenHash: hashManageToken(manageToken),
          notes: input.notes,
          cancellationReason: null,
          preferredStaffId: input.staffId,
          items: proposed.items,
          createdAt: nowIso,
        };

        bookings.set(bookingId, record);
        bookingsByCode.set(bookingCode, record);
        for (const item of proposed.items) {
          allocations.push(
            {
              id: randomUUID(),
              shopId: shop.id,
              bookingId,
              resourceId: item.staffResourceId,
              during: { start: item.start, end: item.end },
              active: true,
              isOnline: source === 'online',
            },
            {
              id: randomUUID(),
              shopId: shop.id,
              bookingId,
              resourceId: item.resourceId,
              during: { start: item.start, end: item.end },
              active: true,
              isOnline: source === 'online',
            },
          );
        }

        return {
          status: 201,
          body: {
            booking: {
              id: record.id,
              bookingCode: record.bookingCode,
              shopSlug: record.shopSlug,
              shopName: record.shopName,
              status: record.status,
              paymentMode: shop.paymentMode,
              startsAt: record.startsAt,
              endsAt: record.endsAt,
              totalPricePaise: record.totalPricePaise,
              totalDurationMinutes: record.totalDurationMinutes,
              holdExpiresAt: record.holdExpiresAt,
              items: record.items,
            },
            manageUrl: `/b/${record.bookingCode}?t=${encodeURIComponent(manageToken)}`,
            manageToken,
          },
        };
      });

      if (idempKey) {
        idempotency.set(idempKey, result);
      }
      return result;
    },

    async confirmBooking(bookingId, options = {}) {
      const idempKey = options.idempotencyKey ? `confirm:${options.idempotencyKey}` : null;
      if (idempKey && idempotency.has(idempKey)) {
        return idempotency.get(idempKey)!;
      }

      const existing = bookings.get(bookingId);
      if (!existing) {
        return {
          status: 404,
          body: { error: { code: 'BOOKING_NOT_FOUND', message: 'Booking not found' } },
        };
      }

      const nowMs = Date.parse(options.nowIso ?? new Date().toISOString());
      const outcome = await lock.runExclusive(existing.shopId, async () => {
        purgeExpiredHolds(existing.shopId, nowMs);

        if (existing.status === 'confirmed') {
          return {
            status: 200,
            body: { booking: existing },
          };
        }
        if (existing.status !== 'held') {
          return {
            status: 409,
            body: {
              error: {
                code: 'HOLD_EXPIRED',
                message: 'Your hold expired before confirmation. Please pick a new slot.',
              },
            },
          };
        }

        existing.status = 'confirmed';
        existing.holdExpiresAt = null;
        return {
          status: 200,
          body: { booking: existing },
        };
      });

      if (idempKey) {
        idempotency.set(idempKey, outcome);
      }
      return outcome;
    },

    async getManagedBooking(bookingCode, token) {
      const b = bookingsByCode.get(bookingCode);
      if (!b) return null;
      if (!verifyManageToken(bookingCode, token, b.manageTokenHash, manageSecret)) {
        return null;
      }
      return b;
    },

    async cancelManagedBooking(bookingCode, token, reason, nowIso = new Date().toISOString()) {
      const b = bookingsByCode.get(bookingCode);
      if (!b || !verifyManageToken(bookingCode, token, b.manageTokenHash, manageSecret)) {
        return {
          status: 404,
          body: { error: { code: 'INVALID_LINK', message: 'Booking link is invalid' } },
        };
      }

      const shop = shops.get(b.shopId);
      const minsUntilStart = (Date.parse(b.startsAt) - Date.parse(nowIso)) / 60_000;
      const withinFreeWindow = shop ? minsUntilStart >= shop.cancellationWindowMinutes : true;

      return lock.runExclusive(b.shopId, async () => {
        if (b.status === 'cancelled') {
          return { status: 200, body: { booking: b, freeCancellation: withinFreeWindow } };
        }
        b.status = 'cancelled';
        b.cancellationReason = reason;
        for (const al of allocations) {
          if (al.bookingId === b.id && al.active) al.active = false;
        }
        return {
          status: 200,
          body: { booking: b, freeCancellation: withinFreeWindow },
        };
      });
    },

    async rescheduleManagedBooking(bookingCode, token, newStartsAt, nowIso = new Date().toISOString()) {
      const b = bookingsByCode.get(bookingCode);
      if (!b || !verifyManageToken(bookingCode, token, b.manageTokenHash, manageSecret)) {
        return {
          status: 404,
          body: { error: { code: 'INVALID_LINK', message: 'Booking link is invalid' } },
        };
      }
      const shop = shops.get(b.shopId);
      if (!shop) {
        return { status: 404, body: { error: { code: 'SHOP_NOT_FOUND', message: 'Shop not found' } } };
      }

      const selected = b.items
        .sort((x, y) => x.sequence - y.sequence)
        .map((it) => shop.services.find((s) => s.id === it.serviceId))
        .filter((s): s is SchedulableService => Boolean(s));

      // Atomic swap: validate new slot FIRST while excluding only this booking's own allocations.
      // If unavailable, original booking & allocations remain completely untouched!
      return lock.runExclusive(b.shopId, async () => {
        purgeExpiredHolds(b.shopId, Date.parse(nowIso));
        const dateStr = new Intl.DateTimeFormat('en-CA', {
          timeZone: shop.policy.timezone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date(newStartsAt));

        const proposed = findSlotForStartTime(
          buildEngineInput(shop, selected, b.preferredStaffId, dateStr, dateStr, nowIso, b.source, b.id),
          newStartsAt,
        );

        if (!proposed) {
          return {
            status: 409,
            body: {
              error: {
                code: 'SLOT_TAKEN',
                message: 'Requested new time is not available. Your original booking is unchanged.',
              },
              alternatives: getAlternatives(shop, selected, b.preferredStaffId, newStartsAt, nowIso, b.source),
            },
          };
        }

        // Swap allocations atomically inside the shop lock.
        for (const al of allocations) {
          if (al.bookingId === b.id && al.active) al.active = false;
        }
        b.startsAt = proposed.startsAt;
        b.endsAt = proposed.endsAt;
        b.totalPricePaise = proposed.totalPricePaise;
        b.totalDurationMinutes = proposed.totalDurationMinutes;
        b.items = proposed.items;
        for (const item of proposed.items) {
          allocations.push(
            {
              id: randomUUID(),
              shopId: shop.id,
              bookingId: b.id,
              resourceId: item.staffResourceId,
              during: { start: item.start, end: item.end },
              active: true,
              isOnline: b.source === 'online',
            },
            {
              id: randomUUID(),
              shopId: shop.id,
              bookingId: b.id,
              resourceId: item.resourceId,
              during: { start: item.start, end: item.end },
              active: true,
              isOnline: b.source === 'online',
            },
          );
        }

        return { status: 200, body: { booking: b } };
      });
    },

    async listShopBookings(shopId) {
      return Array.from(bookings.values())
        .filter((b) => b.shopId === shopId)
        .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    },

    async getLiveResourceBoard(shopId, nowIso = new Date().toISOString()) {
      const shop = shops.get(shopId);
      if (!shop) return [];
      const nowMs = Date.parse(nowIso);
      const staffResourceIds = new Set(shop.staff.map((st) => st.resourceId));

      return shop.resources
        .filter((r) => r.active && !staffResourceIds.has(r.id))
        .map((r) => {
          const activeBlk = blocks.find(
            (bl) =>
              bl.shopId === shopId &&
              bl.resourceId === r.id &&
              nowMs >= Date.parse(bl.during.start) &&
              nowMs < Date.parse(bl.during.end),
          );
          const resAllocs = allocations.filter(
            (al) => al.shopId === shopId && al.active && al.resourceId === r.id,
          );
          let currentBookingCode: string | null = null;
          let nextBookingCode: string | null = null;
          let derivedStatus: ResourceState = 'available';

          for (const al of resAllocs) {
            const b = bookings.get(al.bookingId);
            if (!b) continue;
            const s = Date.parse(al.during.start);
            const e = Date.parse(al.during.end);
            if (b.status === 'in_service' && nowMs >= s && nowMs < e) {
              currentBookingCode = b.bookingCode;
            } else if (
              (b.status === 'held' || b.status === 'confirmed' || b.status === 'checked_in') &&
              e > nowMs
            ) {
              if (!nextBookingCode) nextBookingCode = b.bookingCode;
            }
          }

          if (activeBlk?.kind === 'maintenance') derivedStatus = 'maintenance';
          else if (activeBlk?.kind === 'manual') derivedStatus = 'blocked';
          else if (currentBookingCode) derivedStatus = 'occupied';
          else if (nextBookingCode) derivedStatus = 'booked';

          return {
            resourceId: r.id,
            resourceTypeId: r.resourceTypeId,
            name: r.name,
            derivedStatus,
            activeBlock: activeBlk
              ? {
                  id: activeBlk.id,
                  kind: activeBlk.kind,
                  reason: activeBlk.reason,
                  during: activeBlk.during,
                }
              : null,
            currentBookingCode,
            nextBookingCode,
          };
        });
    },

    async createResourceBlockSafe(shopId, input) {
      const shop = shops.get(shopId);
      if (!shop) {
        return { status: 404, body: { error: { code: 'SHOP_NOT_FOUND', message: 'Shop not found' } } };
      }
      return lock.runExclusive(shopId, async () => {
        const sMs = Date.parse(input.startsAt);
        const eMs = Date.parse(input.endsAt);
        const affectedMap = new Map<string, BookingRecord>();
        for (const al of allocations) {
          if (al.shopId !== shopId || !al.active || al.resourceId !== input.resourceId) continue;
          const b = bookings.get(al.bookingId);
          if (!b || !['held', 'confirmed', 'checked_in', 'in_service'].includes(b.status)) continue;
          if (rangesOverlap(sMs, eMs, Date.parse(al.during.start), Date.parse(al.during.end))) {
            affectedMap.set(b.id, b);
          }
        }
        if (affectedMap.size > 0) {
          return {
            status: 409,
            body: {
              error: {
                code: 'BLOCK_CONFLICT',
                message: 'Resolve overlapping bookings before blocking this resource.',
              },
              affectedBookings: Array.from(affectedMap.values()).map((b) => ({
                bookingId: b.id,
                bookingCode: b.bookingCode,
                customerName: b.customerName,
                status: b.status,
                startsAt: b.startsAt,
                endsAt: b.endsAt,
              })),
            },
          };
        }

        const block = {
          id: randomUUID(),
          shopId,
          resourceId: input.resourceId,
          during: { start: input.startsAt, end: input.endsAt },
          kind: input.kind,
          reason: input.reason,
        };
        blocks.push(block);
        emitChanged(shop, input.startsAt);
        return { status: 201, body: { block } };
      });
    },

    async deleteResourceBlock(shopId, blockId) {
      const shop = shops.get(shopId);
      const idx = blocks.findIndex((bl) => bl.shopId === shopId && bl.id === blockId);
      if (idx === -1) return false;
      const removed = blocks[idx]!;
      blocks.splice(idx, 1);
      if (shop) emitChanged(shop, removed.during.start);
      return true;
    },

    async registerWalkin(shopId, input, nowIso = new Date().toISOString()) {
      const shop = shops.get(shopId);
      if (!shop) {
        return { status: 404, body: { error: { code: 'SHOP_NOT_FOUND', message: 'Shop not found' } } };
      }
      const selected = input.serviceIds
        .map((id) => shop.services.find((s) => s.id === id))
        .filter((s): s is SchedulableService => Boolean(s));
      if (selected.length !== input.serviceIds.length) {
        return { status: 400, body: { error: { code: 'INVALID_SERVICE', message: 'Invalid services selected' } } };
      }

      return lock.runExclusive(shopId, async () => {
        purgeExpiredHolds(shopId, Date.parse(nowIso));
        const dateStr = localDate(nowIso, shop.policy.timezone);
        const engineInput = buildEngineInput(
          shop,
          selected,
          input.preferredStaffId,
          dateStr,
          dateStr,
          nowIso,
          'walkin',
        );
        if (input.preferredResourceId) {
          engineInput.preferredResourceId = input.preferredResourceId;
        }
        const avail = findAvailableSlots(engineInput);
        const earliest = avail.slots[0];
        if (!earliest) {
          return {
            status: 409,
            body: {
              error: {
                code: 'NO_WALKIN_SLOT',
                message: 'No open slot remaining today for the selected services.',
              },
            },
          };
        }

        const bookingId = randomUUID();
        const bookingCode = generateBookingCode();
        const token = createManageToken(bookingCode, manageSecret);
        const nextTokenNum = (shopTokenCounters.get(shopId) ?? 0) + 1;
        shopTokenCounters.set(shopId, nextTokenNum);

        const record: BookingRecord = {
          id: bookingId,
          bookingCode,
          shopId: shop.id,
          shopSlug: shop.slug,
          shopName: shop.name,
          shopAddress: `${shop.addressLine}, ${shop.city}, ${shop.state}`,
          timezone: shop.policy.timezone,
          source: 'walkin',
          status: 'confirmed',
          paymentStatus: 'unpaid',
          customerName: input.customerName,
          customerPhone: input.customerPhone || '',
          startsAt: earliest.startsAt,
          endsAt: earliest.endsAt,
          totalPricePaise: earliest.totalPricePaise,
          totalDurationMinutes: earliest.totalDurationMinutes,
          holdExpiresAt: null,
          manageTokenHash: hashManageToken(token),
          notes: input.notes,
          cancellationReason: null,
          preferredStaffId: input.preferredStaffId,
          items: earliest.items,
          createdAt: nowIso,
        };
        bookings.set(bookingId, record);
        bookingsByCode.set(bookingCode, record);
        queueTokens.set(bookingId, { tokenNumber: nextTokenNum, queueState: 'waiting' });

        for (const item of earliest.items) {
          allocations.push(
            {
              id: randomUUID(),
              shopId: shop.id,
              bookingId,
              resourceId: item.staffResourceId,
              during: { start: item.start, end: item.end },
              active: true,
              isOnline: false,
            },
            {
              id: randomUUID(),
              shopId: shop.id,
              bookingId,
              resourceId: item.resourceId,
              during: { start: item.start, end: item.end },
              active: true,
              isOnline: false,
            },
          );
        }
        emitChanged(shop, earliest.startsAt);
        return {
          status: 201,
          body: {
            booking: record,
            tokenNumber: nextTokenNum,
          },
        };
      });
    },

    async getQueue(shopId, nowIso = new Date().toISOString()) {
      const nowMs = Date.parse(nowIso);
      const list = Array.from(bookings.values())
        .filter(
          (b) =>
            b.shopId === shopId &&
            ['confirmed', 'checked_in', 'in_service'].includes(b.status),
        )
        .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));

      return list.map((b, idx) => {
        const meta = queueTokens.get(b.id) ?? {
          tokenNumber: idx + 1,
          queueState: b.status === 'in_service' ? 'in_service' : 'waiting',
        };
        return {
          tokenNumber: meta.tokenNumber,
          bookingId: b.id,
          bookingCode: b.bookingCode,
          customerName: b.customerName,
          source: b.source,
          bookingStatus: b.status,
          queueState: meta.queueState,
          startsAt: b.startsAt,
          endsAt: b.endsAt,
          estimatedWaitMinutes: Math.max(0, Math.round((Date.parse(b.startsAt) - nowMs) / 60_000)),
          items: b.items,
        };
      });
    },

    async startService(shopId, bookingId) {
      const b = bookings.get(bookingId);
      if (!b || b.shopId !== shopId) {
        return { status: 404, body: { error: { code: 'BOOKING_NOT_FOUND', message: 'Booking not found' } } };
      }
      b.status = 'in_service';
      const q = queueTokens.get(bookingId);
      if (q) q.queueState = 'in_service';
      return { status: 200, body: { booking: b } };
    },

    async completeService(shopId, bookingId, nowIso = new Date().toISOString()) {
      const shop = shops.get(shopId);
      const b = bookings.get(bookingId);
      if (!shop || !b || b.shopId !== shopId) {
        return { status: 404, body: { error: { code: 'BOOKING_NOT_FOUND', message: 'Booking not found' } } };
      }
      return lock.runExclusive(shopId, async () => {
        const nowMs = Date.parse(nowIso);
        b.status = 'completed';
        if (nowMs > Date.parse(b.startsAt) && nowMs < Date.parse(b.endsAt)) {
          b.endsAt = nowIso;
        }
        // Trim active allocations so remaining time frees immediately.
        for (const al of allocations) {
          if (al.bookingId !== bookingId || !al.active) continue;
          const alStart = Date.parse(al.during.start);
          const alEnd = Date.parse(al.during.end);
          if (nowMs <= alStart) {
            al.active = false;
          } else if (nowMs < alEnd) {
            al.during = { start: al.during.start, end: nowIso };
          }
        }
        const q = queueTokens.get(bookingId);
        if (q) q.queueState = 'completed';
        emitChanged(shop, b.startsAt);
        return { status: 200, body: { booking: b, freedRemainingTime: true } };
      });
    },

    async markNoShow(shopId, bookingId) {
      const shop = shops.get(shopId);
      const b = bookings.get(bookingId);
      if (!shop || !b || b.shopId !== shopId) {
        return { status: 404, body: { error: { code: 'BOOKING_NOT_FOUND', message: 'Booking not found' } } };
      }
      return lock.runExclusive(shopId, async () => {
        b.status = 'no_show';
        for (const al of allocations) {
          if (al.bookingId === bookingId && al.active) al.active = false;
        }
        const q = queueTokens.get(bookingId);
        if (q) q.queueState = 'no_show';
        emitChanged(shop, b.startsAt);
        return { status: 200, body: { booking: b } };
      });
    },

    async extendService(shopId, bookingId, minutes, nowIso = new Date().toISOString()) {
      const shop = shops.get(shopId);
      const b = bookings.get(bookingId);
      if (!shop || !b || b.shopId !== shopId) {
        return { status: 404, body: { error: { code: 'BOOKING_NOT_FOUND', message: 'Booking not found' } } };
      }
      return lock.runExclusive(shopId, async () => {
        const currentEndMs = Date.parse(b.endsAt);
        const newEndMs = currentEndMs + minutes * 60_000;
        const newEndIso = new Date(newEndMs).toISOString();
        const touchedResourceIds = new Set(
          allocations.filter((al) => al.bookingId === bookingId && al.active).map((al) => al.resourceId),
        );

        // Find conflicting active bookings in [currentEnd, newEnd).
        const conflicts = new Map<string, BookingRecord>();
        for (const al of allocations) {
          if (al.shopId !== shopId || !al.active || al.bookingId === bookingId) continue;
          if (!touchedResourceIds.has(al.resourceId)) continue;
          if (rangesOverlap(currentEndMs, newEndMs, Date.parse(al.during.start), Date.parse(al.during.end))) {
            const other = bookings.get(al.bookingId);
            if (other) conflicts.set(other.id, other);
          }
        }

        const resolutions: Array<{ bookingId: string; strategy: 'reassigned' | 'shifted'; newStartsAt?: string }> = [];

        // 3-Step Overrun Resolver (Section 6) — NEVER cancels automatically!
        for (const conflict of conflicts.values()) {
          const conflictServices = conflict.items
            .sort((x, y) => x.sequence - y.sequence)
            .map((it) => shop.services.find((s) => s.id === it.serviceId))
            .filter((s): s is SchedulableService => Boolean(s));
          const dateStr = localDate(conflict.startsAt, shop.policy.timezone);

          // Step 1: Try moving conflict to another free staff/resource at the SAME time if auto-assigned.
          let moved = false;
          if (conflict.preferredStaffId === 'any') {
            const baseInput = buildEngineInput(
              shop,
              conflictServices,
              'any',
              dateStr,
              dateStr,
              nowIso,
              conflict.source,
              conflict.id,
            );
            // Pretend the extending booking already holds [startsAt, newEndIso).
            const augmentedAllocs = [
              ...baseInput.activeAllocations,
              ...Array.from(touchedResourceIds).map((rid) => ({
                id: `ext-${rid}`,
                resourceId: rid,
                during: { start: b.startsAt, end: newEndIso },
                active: true,
                isOnline: false,
              })),
            ];
            const reassigned = findSlotForStartTime(
              { ...baseInput, activeAllocations: augmentedAllocs },
              conflict.startsAt,
            );
            if (reassigned) {
              for (const al of allocations) {
                if (al.bookingId === conflict.id && al.active) al.active = false;
              }
              conflict.items = reassigned.items;
              for (const item of reassigned.items) {
                allocations.push(
                  {
                    id: randomUUID(),
                    shopId,
                    bookingId: conflict.id,
                    resourceId: item.staffResourceId,
                    during: { start: item.start, end: item.end },
                    active: true,
                    isOnline: conflict.source === 'online',
                  },
                  {
                    id: randomUUID(),
                    shopId,
                    bookingId: conflict.id,
                    resourceId: item.resourceId,
                    during: { start: item.start, end: item.end },
                    active: true,
                    isOnline: conflict.source === 'online',
                  },
                );
              }
              resolutions.push({ bookingId: conflict.id, strategy: 'reassigned' });
              moved = true;
            }
          }

          // Step 2: Shift later by minimum needed minutes if the following gap allows.
          if (!moved) {
            const shiftedStartIso = newEndIso;
            const baseInput = buildEngineInput(
              shop,
              conflictServices,
              conflict.preferredStaffId,
              dateStr,
              dateStr,
              nowIso,
              conflict.source,
              conflict.id,
            );
            const augmentedAllocs = [
              ...baseInput.activeAllocations,
              ...Array.from(touchedResourceIds).map((rid) => ({
                id: `ext-${rid}`,
                resourceId: rid,
                during: { start: b.startsAt, end: newEndIso },
                active: true,
                isOnline: false,
              })),
            ];
            const shifted = findSlotForStartTime(
              { ...baseInput, activeAllocations: augmentedAllocs },
              shiftedStartIso,
            );
            if (shifted) {
              for (const al of allocations) {
                if (al.bookingId === conflict.id && al.active) al.active = false;
              }
              conflict.startsAt = shifted.startsAt;
              conflict.endsAt = shifted.endsAt;
              conflict.items = shifted.items;
              for (const item of shifted.items) {
                allocations.push(
                  {
                    id: randomUUID(),
                    shopId,
                    bookingId: conflict.id,
                    resourceId: item.staffResourceId,
                    during: { start: item.start, end: item.end },
                    active: true,
                    isOnline: conflict.source === 'online',
                  },
                  {
                    id: randomUUID(),
                    shopId,
                    bookingId: conflict.id,
                    resourceId: item.resourceId,
                    during: { start: item.start, end: item.end },
                    active: true,
                    isOnline: conflict.source === 'online',
                  },
                );
              }
              resolutions.push({
                bookingId: conflict.id,
                strategy: 'shifted',
                newStartsAt: shifted.startsAt,
              });
              moved = true;
            }
          }

          // Step 3: Neither automatic option fit -> surface decision dialog to owner. NEVER cancel!
          if (!moved) {
            return {
              status: 409,
              body: {
                error: {
                  code: 'OVERRUN_DECISION_REQUIRED',
                  message: 'Cannot auto-resolve extension conflict. Choose an action manually.',
                },
                conflictingBooking: {
                  bookingId: conflict.id,
                  bookingCode: conflict.bookingCode,
                  customerName: conflict.customerName,
                  startsAt: conflict.startsAt,
                  endsAt: conflict.endsAt,
                },
              },
            };
          }
        }

        // Apply extension to the running booking & its active allocations.
        b.endsAt = newEndIso;
        b.totalDurationMinutes += minutes;
        for (const al of allocations) {
          if (al.bookingId === bookingId && al.active && Date.parse(al.during.end) === currentEndMs) {
            al.during = { start: al.during.start, end: newEndIso };
          }
        }
        emitChanged(shop, b.startsAt);
        return {
          status: 200,
          body: { booking: b, extendedByMinutes: minutes, resolutions },
        };
      });
    },

    async listCapacityRules(shopId) {
      return dynamicRules.filter((r) => r.shopId === shopId && r.active);
    },

    async createCapacityRule(shopId, input) {
      const rule: StoredCapacityRule = {
        id: randomUUID(),
        shopId,
        resourceTypeId: input.resourceTypeId,
        weekday: input.weekday,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        protectedUnits: input.protectedUnits,
        releaseAfterMinutes: input.releaseAfterMinutes,
        minNoticeForReleaseMinutes: input.minNoticeForReleaseMinutes,
        mode: input.mode,
        effectiveProtectedUnits: null,
        releasedFromIso: null,
        active: true,
      };
      dynamicRules.push(rule);
      const shop = shops.get(shopId);
      if (shop) emitChanged(shop, new Date().toISOString());
      return rule;
    },

    async setQuickOnlineCapacity(shopId, input, nowIso = new Date().toISOString()) {
      const shop = shops.get(shopId);
      if (!shop) {
        return { status: 404, body: { error: { code: 'SHOP_NOT_FOUND', message: 'Shop not found' } } };
      }
      const totalUnits = shop.resources.filter(
        (r) => r.active && r.resourceTypeId === input.resourceTypeId,
      ).length;
      const clampedOnline = Math.max(0, Math.min(totalUnits, input.onlineCapacity));
      const protectedUnits = Math.max(0, totalUnits - clampedOnline);

      const startMs = Date.parse(nowIso);
      const durationMs =
        input.duration === '1h'
          ? 3_600_000
          : input.duration === '2h'
            ? 2 * 3_600_000
            : input.duration === '4h'
              ? 4 * 3_600_000
              : 12 * 3_600_000;

      // Deactivate previous quick overrides for this type & install new rule.
      for (const r of dynamicRules) {
        if (r.shopId === shopId && r.resourceTypeId === input.resourceTypeId && r.during) {
          r.active = false;
        }
      }
      const rule: StoredCapacityRule = {
        id: randomUUID(),
        shopId,
        resourceTypeId: input.resourceTypeId,
        weekday: null,
        startsAt: null,
        endsAt: null,
        during: {
          start: new Date(startMs).toISOString(),
          end: new Date(startMs + durationMs).toISOString(),
        },
        protectedUnits,
        releaseAfterMinutes: 15,
        minNoticeForReleaseMinutes: 30,
        mode: input.mode,
        effectiveProtectedUnits: protectedUnits,
        releasedFromIso: null,
        active: true,
      };
      dynamicRules.push(rule);
      emitChanged(shop, nowIso);
      return {
        status: 200,
        body: {
          rule,
          summary: {
            resourceTypeId: input.resourceTypeId,
            totalUnits,
            protectedUnits,
            effectiveProtectedUnits: protectedUnits,
            onlineCapacity: totalUnits - protectedUnits,
          },
        },
      };
    },

    async getCapacitySummary(shopId, resourceTypeId) {
      const shop = shops.get(shopId);
      const totalUnits = shop
        ? shop.resources.filter((r) => r.active && r.resourceTypeId === resourceTypeId).length
        : 0;
      const activeForType = dynamicRules.filter(
        (r) => r.shopId === shopId && r.active && r.resourceTypeId === resourceTypeId,
      );
      const protectedUnits = activeForType.reduce((max, r) => Math.max(max, r.protectedUnits), 0);
      const effectiveProtectedUnits = activeForType.reduce(
        (max, r) => Math.max(max, r.effectiveProtectedUnits ?? r.protectedUnits),
        0,
      );
      return {
        resourceTypeId,
        totalUnits,
        protectedUnits,
        effectiveProtectedUnits,
        onlineCapacity: Math.max(0, totalUnits - effectiveProtectedUnits),
      };
    },

    async runSmartCapacityRelease(nowIso = new Date().toISOString()) {
      const nowMs = Date.parse(nowIso);
      let releasedRules = 0;
      let protectedRules = 0;
      let changedRules = 0;

      for (const rule of dynamicRules) {
        if (!rule.active || rule.mode !== 'auto_release') continue;

        const waitingWalkin = Array.from(bookings.values()).some(
          (b) =>
            b.shopId === rule.shopId &&
            b.source === 'walkin' &&
            ['confirmed', 'checked_in', 'in_service'].includes(b.status) &&
            Date.parse(b.endsAt) > nowMs,
        );
        const recentWalkin = Array.from(bookings.values()).some(
          (b) =>
            b.shopId === rule.shopId &&
            b.source === 'walkin' &&
            b.status !== 'cancelled' &&
            Date.parse(b.createdAt) > nowMs - rule.releaseAfterMinutes * 60_000,
        );

        const nextEffective = !waitingWalkin && !recentWalkin ? 0 : rule.protectedUnits;
        const nextReleasedFrom =
          nextEffective === 0
            ? new Date(nowMs + rule.minNoticeForReleaseMinutes * 60_000).toISOString()
            : null;

        if (nextEffective === 0) releasedRules++;
        else protectedRules++;

        if (
          rule.effectiveProtectedUnits !== nextEffective ||
          rule.releasedFromIso !== nextReleasedFrom
        ) {
          rule.effectiveProtectedUnits = nextEffective;
          rule.releasedFromIso = nextReleasedFrom;
          changedRules++;
          const shop = shops.get(rule.shopId);
          if (shop) emitChanged(shop, nowIso);
        }
      }

      return {
        evaluatedAt: nowIso,
        releasedRules,
        protectedRules,
        changedRules,
      };
    },

    getActiveAllocationsDebug(shopId) {
      return allocations.filter((al) => al.shopId === shopId && al.active);
    },

    getBookingCountForDebug(shopId) {
      return Array.from(bookings.values()).filter((b) => b.shopId === shopId && b.status !== 'expired').length;
    },
  };
}

