/**
 * Pure domain types for the SlotSync scheduling engine.
 * Rule 4: Never hardcode resource labels (e.g. "chair") in engine logic.
 * Staff members and physical stations are all rows with generic `resourceTypeId`.
 * Zero database or network I/O belongs in this package.
 */

export type EngineSource = 'online' | 'walkin' | 'owner';

export interface TimeRange {
  /** Inclusive ISO-8601 UTC timestamp string. */
  start: string;
  /** Exclusive ISO-8601 UTC timestamp string. */
  end: string;
}

export interface ShopPolicy {
  timezone: string;
  slotIntervalMinutes: number;
  bufferBetweenMinutes: number;
  minNoticeMinutes: number;
  maxAdvanceDays: number;
  multiServiceMode: 'single_staff_sequence' | 'split_across_staff';
}

export interface ShopHourRule {
  /** 0 = Sunday .. 6 = Saturday */
  weekday: number;
  /** Local wall-clock HH:MM */
  opensAt: string;
  /** Local wall-clock HH:MM */
  closesAt: string;
  isClosed: boolean;
}

export interface SchedulableResource {
  id: string;
  shopId: string;
  resourceTypeId: string;
  name: string;
  active: boolean;
}

export interface SchedulableStaff {
  id: string;
  resourceId: string;
  defaultResourceId: string | null;
  name: string;
  active: boolean;
  hours: Array<{ weekday: number; startsAt: string; endsAt: string; isOff: boolean }>;
  breaks: Array<{ weekday: number; startsAt: string; endsAt: string }>;
  timeOff: TimeRange[];
}

export interface SchedulableService {
  id: string;
  name: string;
  pricePaise: number;
  durationMinutes: number;
  bufferAfterMinutes: number;
  requiredResourceTypeId: string;
  eligibleStaff: Array<{
    staffId: string;
    priceOverridePaise?: number | null;
    durationOverrideMinutes?: number | null;
  }>;
}

export interface ResourceBlock {
  id: string;
  resourceId: string;
  during: TimeRange;
}

export interface ActiveAllocation {
  id: string;
  resourceId: string;
  during: TimeRange;
  active: boolean;
  isOnline: boolean;
}

export interface CapacityRule {
  id: string;
  resourceTypeId: string;
  /** Optional specific weekday (0..6); null applies every day. */
  weekday: number | null;
  /** Optional local wall-clock window HH:MM; null means all day. */
  startsAt: string | null;
  endsAt: string | null;
  /** Optional explicit UTC date-time window. */
  during?: TimeRange | null;
  /** How many active units online bookings must leave free. */
  protectedUnits: number;
  /** Optional effective override computed by smart release job (Phase 4). */
  effectiveProtectedUnits?: number | null;
  /** If set, effectiveProtectedUnits applies only to slots starting at or after this UTC ISO timestamp. */
  releasedFromIso?: string | null;
}

export interface EngineInput {
  now: string;
  source: EngineSource;
  policy: ShopPolicy;
  /** Ordered services requested by the customer. */
  selectedServices: SchedulableService[];
  /** Specific staffId or 'any'. */
  preferredStaffId: string | 'any';
  /** Optional preferred physical resource (e.g. owner override). */
  preferredResourceId?: string | null;
  /** Inclusive YYYY-MM-DD local dates in shop timezone. */
  dateRange: {
    fromDate: string;
    toDate: string;
  };
  shopHours: ShopHourRule[];
  shopClosures: TimeRange[];
  resources: SchedulableResource[];
  staff: SchedulableStaff[];
  resourceBlocks: ResourceBlock[];
  activeAllocations: ActiveAllocation[];
  capacityRules: CapacityRule[];
}

export type RejectionCode =
  | 'OUTSIDE_SHOP_HOURS'
  | 'SHOP_CLOSED'
  | 'BEFORE_MIN_NOTICE'
  | 'BEYOND_MAX_ADVANCE'
  | 'STAFF_INELIGIBLE'
  | 'STAFF_UNAVAILABLE'
  | 'BREAK_CONFLICT'
  | 'RESOURCE_UNAVAILABLE'
  | 'RESOURCE_BLOCKED'
  | 'CAPACITY_PROTECTED';

export interface ProposedItemAssignment {
  sequence: number;
  serviceId: string;
  staffId: string;
  staffResourceId: string;
  resourceId: string;
  resourceTypeId: string;
  start: string;
  end: string;
  durationMinutes: number;
  bufferAfterMinutes: number;
  pricePaise: number;
}

export interface ProposedSlot {
  startsAt: string;
  endsAt: string;
  totalPricePaise: number;
  totalDurationMinutes: number;
  items: ProposedItemAssignment[];
}

export interface SlotRejection {
  startsAt: string;
  reasons: RejectionCode[];
}

export interface EngineOutput {
  totalPricePaise: number;
  totalDurationMinutes: number;
  slots: ProposedSlot[];
  rejected: SlotRejection[];
}

export const ENGINE_VERSION = '0.2.0';
