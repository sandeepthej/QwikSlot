import { Pool, type PoolClient } from 'pg';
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
  type TimeRange,
} from '@slotsync/scheduling-engine';
import type { BookingSource, BookingStatus, PaymentStatus, QueueState, ResourceState } from '@slotsync/shared';
import {
  createManageToken,
  generateBookingCode,
  hashManageToken,
  verifyManageToken,
} from '../lib/manageToken.js';
import type { AvailabilityBroadcaster } from '../lib/realtime.js';
import type {
  BookingRecord,
  BookingService,
  DerivedResourceCard,
  QueueEntryView,
  SchedulableShopSnapshot,
  StoredCapacityRule,
} from './bookings.js';

interface LoadedShopContext {
  snapshot: SchedulableShopSnapshot;
  activeAllocations: ActiveAllocation[];
}

function localDate(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

function parsePgTstzRange(rangeStr: string): TimeRange {
  const inner = rangeStr.replace(/^\[|\)$/g, '').replace(/^"|"$/g, '');
  const parts = inner.split(',').map((p) => p.replace(/^"|"$/g, ''));
  return {
    start: new Date(parts[0] ?? '').toISOString(),
    end: new Date(parts[1] ?? '').toISOString(),
  };
}

function formatTimeHHMM(raw: string | null): string | null {
  if (!raw) return null;
  return String(raw).slice(0, 5);
}

/**
 * Loads the complete fresh scheduling snapshot for one shop on a live pg client
 * (inside a transaction protected by `pg_advisory_xact_lock`).
 */
async function loadShopContext(
  client: PoolClient,
  selector: { slug?: string; id?: string },
  excludeBookingId?: string,
): Promise<LoadedShopContext | null> {
  const shopRes = selector.slug
    ? await client.query(`select * from public.shops where slug = $1 limit 1`, [selector.slug])
    : await client.query(`select * from public.shops where id = $1 limit 1`, [selector.id]);

  const s = shopRes.rows[0];
  if (!s) return null;
  const shopId = String(s.id);

  const [
    hoursRes,
    closuresRes,
    resourcesRes,
    staffRes,
    staffHoursRes,
    staffBreaksRes,
    staffTimeOffRes,
    servicesRes,
    serviceStaffRes,
    blocksRes,
    capacityRes,
    allocsRes,
  ] = await Promise.all([
    client.query(`select weekday, opens_at, closes_at, is_closed from public.shop_hours where shop_id = $1`, [shopId]),
    client.query(`select lower(during) as s, upper(during) as e from public.shop_closures where shop_id = $1`, [shopId]),
    client.query(`select id, shop_id, resource_type_id, name, active from public.resources where shop_id = $1`, [shopId]),
    client.query(`select id, resource_id, default_resource_id, name, active from public.staff where shop_id = $1`, [shopId]),
    client.query(
      `select sh.staff_id, sh.weekday, sh.starts_at, sh.ends_at, sh.is_off
       from public.staff_hours sh join public.staff st on st.id = sh.staff_id where st.shop_id = $1`,
      [shopId],
    ),
    client.query(
      `select sb.staff_id, sb.weekday, sb.starts_at, sb.ends_at
       from public.staff_breaks sb join public.staff st on st.id = sb.staff_id where st.shop_id = $1`,
      [shopId],
    ),
    client.query(
      `select sto.staff_id, lower(sto.during) as s, upper(sto.during) as e
       from public.staff_time_off sto join public.staff st on st.id = sto.staff_id where st.shop_id = $1`,
      [shopId],
    ),
    client.query(
      `select id, name, price_paise, duration_minutes, buffer_after_minutes, required_resource_type_id
       from public.services where shop_id = $1 and active = true`,
      [shopId],
    ),
    client.query(
      `select ss.service_id, ss.staff_id, ss.price_override_paise, ss.duration_override_minutes
       from public.service_staff ss join public.services sv on sv.id = ss.service_id where sv.shop_id = $1`,
      [shopId],
    ),
    client.query(
      `select id, resource_id, lower(during) as s, upper(during) as e
       from public.resource_blocks where shop_id = $1`,
      [shopId],
    ),
    client.query(
      `select id, resource_type_id, weekday, starts_at, ends_at,
              lower(during) as ds, upper(during) as de,
              protected_units, effective_protected_units, released_from
       from public.capacity_rules where shop_id = $1 and active = true`,
      [shopId],
    ),
    client.query(
      `select a.id, a.resource_id, lower(a.during) as s, upper(a.during) as e, a.active, a.is_online
       from public.allocations a
       join public.booking_items bi on bi.id = a.booking_item_id
       where a.shop_id = $1
         and a.active = true
         and ($2::uuid is null or bi.booking_id <> $2::uuid)`,
      [shopId, excludeBookingId ?? null],
    ),
  ]);

  const shopHours: ShopHourRule[] = hoursRes.rows.map((h) => ({
    weekday: Number(h.weekday),
    opensAt: formatTimeHHMM(h.opens_at) ?? '09:00',
    closesAt: formatTimeHHMM(h.closes_at) ?? '21:00',
    isClosed: Boolean(h.is_closed),
  }));

  const shopClosures: TimeRange[] = closuresRes.rows.map((c) => ({
    start: new Date(c.s).toISOString(),
    end: new Date(c.e).toISOString(),
  }));

  const resources: SchedulableResource[] = resourcesRes.rows.map((r) => ({
    id: String(r.id),
    shopId: String(r.shop_id),
    resourceTypeId: String(r.resource_type_id),
    name: String(r.name),
    active: Boolean(r.active),
  }));

  const staff: SchedulableStaff[] = staffRes.rows.map((st) => {
    const sid = String(st.id);
    return {
      id: sid,
      resourceId: String(st.resource_id),
      defaultResourceId: st.default_resource_id ? String(st.default_resource_id) : null,
      name: String(st.name),
      active: Boolean(st.active),
      hours: staffHoursRes.rows
        .filter((h) => String(h.staff_id) === sid)
        .map((h) => ({
          weekday: Number(h.weekday),
          startsAt: formatTimeHHMM(h.starts_at) ?? '09:00',
          endsAt: formatTimeHHMM(h.ends_at) ?? '21:00',
          isOff: Boolean(h.is_off),
        })),
      breaks: staffBreaksRes.rows
        .filter((b) => String(b.staff_id) === sid)
        .map((b) => ({
          weekday: Number(b.weekday),
          startsAt: formatTimeHHMM(b.starts_at) ?? '13:00',
          endsAt: formatTimeHHMM(b.ends_at) ?? '13:30',
        })),
      timeOff: staffTimeOffRes.rows
        .filter((t) => String(t.staff_id) === sid)
        .map((t) => ({
          start: new Date(t.s).toISOString(),
          end: new Date(t.e).toISOString(),
        })),
    };
  });

  const services: SchedulableService[] = servicesRes.rows.map((sv) => {
    const svId = String(sv.id);
    return {
      id: svId,
      name: String(sv.name),
      pricePaise: Number(sv.price_paise),
      durationMinutes: Number(sv.duration_minutes),
      bufferAfterMinutes: Number(sv.buffer_after_minutes),
      requiredResourceTypeId: String(sv.required_resource_type_id),
      eligibleStaff: serviceStaffRes.rows
        .filter((ss) => String(ss.service_id) === svId)
        .map((ss) => ({
          staffId: String(ss.staff_id),
          priceOverridePaise: ss.price_override_paise !== null ? Number(ss.price_override_paise) : null,
          durationOverrideMinutes:
            ss.duration_override_minutes !== null ? Number(ss.duration_override_minutes) : null,
        })),
    };
  });

  const resourceBlocks: ResourceBlock[] = blocksRes.rows.map((b) => ({
    id: String(b.id),
    resourceId: String(b.resource_id),
    during: { start: new Date(b.s).toISOString(), end: new Date(b.e).toISOString() },
  }));

  const capacityRules: CapacityRule[] = capacityRes.rows.map((c) => ({
    id: String(c.id),
    resourceTypeId: String(c.resource_type_id),
    weekday: c.weekday !== null ? Number(c.weekday) : null,
    startsAt: formatTimeHHMM(c.starts_at),
    endsAt: formatTimeHHMM(c.ends_at),
    during: c.ds && c.de ? { start: new Date(c.ds).toISOString(), end: new Date(c.de).toISOString() } : null,
    protectedUnits: Number(c.protected_units),
    effectiveProtectedUnits:
      c.effective_protected_units !== null ? Number(c.effective_protected_units) : null,
    releasedFromIso: c.released_from ? new Date(c.released_from).toISOString() : null,
  }));

  const activeAllocations: ActiveAllocation[] = allocsRes.rows.map((a) => ({
    id: String(a.id),
    resourceId: String(a.resource_id),
    during: { start: new Date(a.s).toISOString(), end: new Date(a.e).toISOString() },
    active: Boolean(a.active),
    isOnline: Boolean(a.is_online),
  }));

  return {
    snapshot: {
      id: shopId,
      slug: String(s.slug),
      name: String(s.name),
      category: String(s.category),
      addressLine: String(s.address_line ?? ''),
      city: String(s.city ?? ''),
      state: String(s.state ?? ''),
      status: s.status,
      holdMinutes: Number(s.hold_minutes ?? 8),
      cancellationWindowMinutes: Number(s.cancellation_window_minutes ?? 120),
      paymentMode: s.payment_mode,
      policy: {
        timezone: String(s.timezone ?? 'Asia/Kolkata'),
        slotIntervalMinutes: Number(s.slot_interval_minutes ?? 15),
        bufferBetweenMinutes: Number(s.buffer_between_minutes ?? 0),
        minNoticeMinutes: Number(s.min_notice_minutes ?? 30),
        maxAdvanceDays: Number(s.max_advance_days ?? 30),
        multiServiceMode: s.multi_service_mode ?? 'single_staff_sequence',
      },
      shopHours,
      shopClosures,
      resources,
      staff,
      services,
      resourceBlocks,
      capacityRules,
    },
    activeAllocations,
  };
}

async function hydrateBookingRecord(client: PoolClient, bookingRow: Record<string, unknown>): Promise<BookingRecord> {
  const itemsRes = await client.query(
    `select bi.sequence, bi.service_id, bi.staff_id, st.resource_id as staff_resource_id,
            bi.resource_id, sv.required_resource_type_id as resource_type_id,
            bi.planned_start, bi.planned_end, bi.duration_minutes, bi.buffer_after_minutes, bi.price_paise
     from public.booking_items bi
     join public.staff st on st.id = bi.staff_id
     join public.services sv on sv.id = bi.service_id
     where bi.booking_id = $1
     order by bi.sequence`,
    [bookingRow.id],
  );

  const items: ProposedItemAssignment[] = itemsRes.rows.map((it) => ({
    sequence: Number(it.sequence),
    serviceId: String(it.service_id),
    staffId: String(it.staff_id),
    staffResourceId: String(it.staff_resource_id),
    resourceId: String(it.resource_id),
    resourceTypeId: String(it.resource_type_id),
    start: new Date(it.planned_start).toISOString(),
    end: new Date(it.planned_end).toISOString(),
    durationMinutes: Number(it.duration_minutes),
    bufferAfterMinutes: Number(it.buffer_after_minutes),
    pricePaise: Number(it.price_paise),
  }));

  return {
    id: String(bookingRow.id),
    bookingCode: String(bookingRow.booking_code),
    shopId: String(bookingRow.shop_id),
    shopSlug: String(bookingRow.shop_slug ?? ''),
    shopName: String(bookingRow.shop_name ?? ''),
    shopAddress: String(bookingRow.shop_address ?? ''),
    timezone: String(bookingRow.timezone ?? 'Asia/Kolkata'),
    source: bookingRow.source as BookingSource,
    status: bookingRow.status as BookingStatus,
    paymentStatus: bookingRow.payment_status as PaymentStatus,
    customerName: String(bookingRow.customer_name ?? ''),
    customerPhone: String(bookingRow.customer_phone ?? ''),
    startsAt: new Date(bookingRow.starts_at as string).toISOString(),
    endsAt: new Date(bookingRow.ends_at as string).toISOString(),
    totalPricePaise: Number(bookingRow.total_price_paise),
    totalDurationMinutes: Number(bookingRow.total_duration_minutes),
    holdExpiresAt: bookingRow.hold_expires_at ? new Date(bookingRow.hold_expires_at as string).toISOString() : null,
    manageTokenHash: String(bookingRow.manage_token_hash),
    notes: String(bookingRow.notes ?? ''),
    cancellationReason: (bookingRow.cancellation_reason as string | null) ?? null,
    preferredStaffId: bookingRow.preferred_staff_id ? String(bookingRow.preferred_staff_id) : 'any',
    items,
    createdAt: new Date(bookingRow.created_at as string).toISOString(),
  };
}

/**
 * Production PostgreSQL BookingService using direct `pg` transactions:
 *   BEGIN -> pg_advisory_xact_lock(shop_id) -> release_expired_holds ->
 *   fresh engine validation -> insert -> GiST 23P01 catch -> COMMIT.
 */
export function createPostgresBookingService(
  pool: Pool,
  manageSecret: string,
  broadcaster?: AvailabilityBroadcaster,
): BookingService {
  function emitChanged(shopId: string, shopSlug: string, iso: string, tz: string) {
    broadcaster?.publish({ shopId, shopSlug, date: localDate(iso, tz) });
  }

  function buildEngineInput(
    ctx: LoadedShopContext,
    selected: SchedulableService[],
    staffId: string | 'any',
    fromDate: string,
    toDate: string,
    nowIso: string,
    source: BookingSource,
  ): EngineInput {
    return {
      now: nowIso,
      source,
      policy: ctx.snapshot.policy,
      selectedServices: selected,
      preferredStaffId: staffId,
      dateRange: { fromDate, toDate },
      shopHours: ctx.snapshot.shopHours,
      shopClosures: ctx.snapshot.shopClosures,
      resources: ctx.snapshot.resources,
      staff: ctx.snapshot.staff,
      resourceBlocks: ctx.snapshot.resourceBlocks,
      capacityRules: ctx.snapshot.capacityRules,
      activeAllocations: ctx.activeAllocations,
    };
  }

  async function withTx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  return {
    async searchSlots(slug, input, nowIso = new Date().toISOString()) {
      const client = await pool.connect();
      try {
        const ctx = await loadShopContext(client, { slug });
        if (!ctx || ctx.snapshot.status !== 'approved') return null;

        const selected = input.serviceIds
          .map((id) => ctx.snapshot.services.find((s) => s.id === id))
          .filter((s): s is SchedulableService => Boolean(s));
        if (selected.length !== input.serviceIds.length) return null;

        const result = findAvailableSlots(
          buildEngineInput(ctx, selected, input.staffId, input.fromDate, input.toDate, nowIso, 'online'),
        );
        return {
          shop: {
            id: ctx.snapshot.id,
            slug: ctx.snapshot.slug,
            name: ctx.snapshot.name,
            policy: ctx.snapshot.policy,
            paymentMode: ctx.snapshot.paymentMode,
          },
          result,
        };
      } finally {
        client.release();
      }
    },

    async holdBooking(input, options = {}) {
      const nowIso = options.nowIso ?? new Date().toISOString();
      const source = options.source ?? 'online';

      return withTx(async (client) => {
        if (options.idempotencyKey) {
          const cached = await client.query(
            `select response_status, response_body from public.idempotency_keys where key = $1 and scope = 'hold'`,
            [options.idempotencyKey],
          );
          if (cached.rows[0]) {
            return {
              status: Number(cached.rows[0].response_status),
              body: cached.rows[0].response_body as Record<string, unknown>,
            };
          }
        }

        const shopLookup = await client.query(`select id, status from public.shops where slug = $1`, [input.shopSlug]);
        const shopRow = shopLookup.rows[0];
        if (!shopRow || shopRow.status !== 'approved') {
          return { status: 404, body: { error: { code: 'SHOP_NOT_FOUND', message: 'Shop not found or not approved' } } };
        }
        const shopId = String(shopRow.id);

        // Per-shop advisory lock serializes all booking writes for this shop.
        await client.query(`select pg_advisory_xact_lock(hashtext($1))`, [shopId]);
        await client.query(`select public.release_expired_holds($1)`, [shopId]);

        const ctx = await loadShopContext(client, { id: shopId });
        if (!ctx) {
          return { status: 404, body: { error: { code: 'SHOP_NOT_FOUND', message: 'Shop not found' } } };
        }

        const selected = input.serviceIds
          .map((id) => ctx.snapshot.services.find((s) => s.id === id))
          .filter((s): s is SchedulableService => Boolean(s));
        if (selected.length !== input.serviceIds.length) {
          return { status: 400, body: { error: { code: 'INVALID_SERVICE', message: 'One or more services are invalid' } } };
        }

        // Abuse limit: max 3 active future bookings per phone per shop.
        const activeCountRes = await client.query(
          `select count(*)::int as cnt
           from public.bookings b
           join public.customers c on c.id = b.customer_id
           where b.shop_id = $1 and c.phone = $2
             and b.status in ('held','confirmed','checked_in','in_service')
             and b.ends_at > $3::timestamptz`,
          [shopId, input.customerPhone, nowIso],
        );
        if (Number(activeCountRes.rows[0]?.cnt ?? 0) >= 3) {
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

        const dateStr = localDate(input.startsAt, ctx.snapshot.policy.timezone);
        const proposed = findSlotForStartTime(
          buildEngineInput(ctx, selected, input.staffId, dateStr, dateStr, nowIso, source),
          input.startsAt,
        );

        const buildAlternatives = () => {
          const out = findAvailableSlots(
            buildEngineInput(ctx, selected, input.staffId, dateStr, dateStr, nowIso, source),
          );
          const targetMs = Date.parse(input.startsAt);
          return [...out.slots]
            .sort((a, b) => Math.abs(Date.parse(a.startsAt) - targetMs) - Math.abs(Date.parse(b.startsAt) - targetMs))
            .slice(0, 3)
            .map((s) => ({ startsAt: s.startsAt, endsAt: s.endsAt, totalPricePaise: s.totalPricePaise }));
        };

        if (!proposed) {
          return {
            status: 409,
            body: {
              error: { code: 'SLOT_TAKEN', message: 'That slot was just booked. Please pick another time.' },
              alternatives: buildAlternatives(),
            },
          };
        }

        // Upsert customer record (minimum data: name + phone + consent timestamp).
        const custRes = await client.query(
          `insert into public.customers (name, phone, consent_at)
           values ($1, $2, now())
           on conflict (phone) do update set name = excluded.name
           returning id`,
          [input.customerName, input.customerPhone],
        );
        const customerId = String(custRes.rows[0].id);

        const bookingCode = generateBookingCode();
        const manageToken = createManageToken(bookingCode, manageSecret);
        const holdExpiresAt = new Date(Date.parse(nowIso) + ctx.snapshot.holdMinutes * 60_000).toISOString();

        try {
          const bRes = await client.query(
            `insert into public.bookings (
               booking_code, shop_id, customer_id, source, status,
               starts_at, ends_at, total_price_paise, total_duration_minutes,
               hold_expires_at, manage_token_hash, payment_status, notes, preferred_staff_id
             ) values ($1,$2,$3,$4,'held',$5,$6,$7,$8,$9,$10,'unpaid',$11,$12)
             returning id`,
            [
              bookingCode,
              shopId,
              customerId,
              source,
              proposed.startsAt,
              proposed.endsAt,
              proposed.totalPricePaise,
              proposed.totalDurationMinutes,
              holdExpiresAt,
              hashManageToken(manageToken),
              input.notes,
              input.staffId === 'any' ? null : input.staffId,
            ],
          );
          const bookingId = String(bRes.rows[0].id);

          for (const item of proposed.items) {
            const biRes = await client.query(
              `insert into public.booking_items (
                 booking_id, service_id, staff_id, resource_id, sequence,
                 duration_minutes, buffer_after_minutes, price_paise, planned_start, planned_end
               ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
              [
                bookingId,
                item.serviceId,
                item.staffId,
                item.resourceId,
                item.sequence,
                item.durationMinutes,
                item.bufferAfterMinutes,
                item.pricePaise,
                item.start,
                item.end,
              ],
            );
            const itemId = String(biRes.rows[0].id);
            const range = `[${item.start},${item.end})`;
            await client.query(
              `insert into public.allocations (shop_id, booking_item_id, resource_id, during, active, is_online)
               values ($1,$2,$3,$4::tstzrange,true,$5), ($1,$2,$6,$4::tstzrange,true,$5)`,
              [shopId, itemId, item.staffResourceId, range, source === 'online', item.resourceId],
            );
          }

          const responseBody = {
            booking: {
              id: bookingId,
              bookingCode,
              shopSlug: ctx.snapshot.slug,
              shopName: ctx.snapshot.name,
              status: 'held',
              paymentMode: ctx.snapshot.paymentMode,
              startsAt: proposed.startsAt,
              endsAt: proposed.endsAt,
              totalPricePaise: proposed.totalPricePaise,
              totalDurationMinutes: proposed.totalDurationMinutes,
              holdExpiresAt,
              items: proposed.items,
            },
            manageUrl: `/b/${bookingCode}?t=${encodeURIComponent(manageToken)}`,
            manageToken,
          };

          if (options.idempotencyKey) {
            await client.query(
              `insert into public.idempotency_keys (key, scope, response_status, response_body)
               values ($1, 'hold', 201, $2::jsonb) on conflict do nothing`,
              [options.idempotencyKey, JSON.stringify(responseBody)],
            );
          }

          emitChanged(shopId, ctx.snapshot.slug, proposed.startsAt, ctx.snapshot.policy.timezone);
          return { status: 201, body: responseBody };
        } catch (err) {
          const pgCode = (err as { code?: string }).code;
          if (pgCode === '23P01') {
            return {
              status: 409,
              body: {
                error: { code: 'SLOT_TAKEN', message: 'That slot was just booked. Please pick another time.' },
                alternatives: buildAlternatives(),
              },
            };
          }
          throw err;
        }
      });
    },

    async confirmBooking(bookingId, options = {}) {
      return withTx(async (client) => {
        const res = await client.query(
          `select b.*, s.slug as shop_slug, s.name as shop_name, s.timezone,
                  (s.address_line || ', ' || s.city || ', ' || s.state) as shop_address,
                  c.name as customer_name, c.phone as customer_phone
           from public.bookings b
           join public.shops s on s.id = b.shop_id
           join public.customers c on c.id = b.customer_id
           where b.id = $1 for update`,
          [bookingId],
        );
        const row = res.rows[0];
        if (!row) {
          return { status: 404, body: { error: { code: 'BOOKING_NOT_FOUND', message: 'Booking not found' } } };
        }

        await client.query(`select public.release_expired_holds($1)`, [row.shop_id]);
        const freshRes = await client.query(`select status from public.bookings where id = $1`, [bookingId]);
        const currentStatus = String(freshRes.rows[0]?.status ?? row.status);

        if (currentStatus === 'confirmed') {
          return { status: 200, body: { booking: await hydrateBookingRecord(client, { ...row, status: 'confirmed' }) } };
        }
        if (currentStatus !== 'held') {
          return {
            status: 409,
            body: { error: { code: 'HOLD_EXPIRED', message: 'Hold expired before confirmation.' } },
          };
        }

        await client.query(
          `update public.bookings set status = 'confirmed', hold_expires_at = null where id = $1`,
          [bookingId],
        );
        void options;
        return {
          status: 200,
          body: { booking: await hydrateBookingRecord(client, { ...row, status: 'confirmed', hold_expires_at: null }) },
        };
      });
    },

    async getManagedBooking(bookingCode, token) {
      const client = await pool.connect();
      try {
        const res = await client.query(
          `select b.*, s.slug as shop_slug, s.name as shop_name, s.timezone,
                  (s.address_line || ', ' || s.city || ', ' || s.state) as shop_address,
                  c.name as customer_name, c.phone as customer_phone
           from public.bookings b
           join public.shops s on s.id = b.shop_id
           join public.customers c on c.id = b.customer_id
           where b.booking_code = $1`,
          [bookingCode],
        );
        const row = res.rows[0];
        if (!row || !verifyManageToken(bookingCode, token, String(row.manage_token_hash), manageSecret)) {
          return null;
        }
        return hydrateBookingRecord(client, row);
      } finally {
        client.release();
      }
    },

    async cancelManagedBooking(bookingCode, token, reason) {
      return withTx(async (client) => {
        const res = await client.query(
          `select b.*, s.slug as shop_slug, s.name as shop_name, s.timezone,
                  s.cancellation_window_minutes,
                  (s.address_line || ', ' || s.city || ', ' || s.state) as shop_address,
                  c.name as customer_name, c.phone as customer_phone
           from public.bookings b
           join public.shops s on s.id = b.shop_id
           join public.customers c on c.id = b.customer_id
           where b.booking_code = $1 for update`,
          [bookingCode],
        );
        const row = res.rows[0];
        if (!row || !verifyManageToken(bookingCode, token, String(row.manage_token_hash), manageSecret)) {
          return { status: 404, body: { error: { code: 'INVALID_LINK', message: 'Booking link is invalid' } } };
        }
        await client.query(
          `update public.bookings set status = 'cancelled', cancellation_reason = $2, cancelled_by_role = 'customer' where id = $1`,
          [row.id, reason],
        );
        await client.query(
          `update public.allocations a set active = false
           from public.booking_items bi where a.booking_item_id = bi.id and bi.booking_id = $1`,
          [row.id],
        );
        emitChanged(String(row.shop_id), String(row.shop_slug), new Date(row.starts_at).toISOString(), String(row.timezone));
        const minsLeft = (new Date(row.starts_at).getTime() - Date.now()) / 60_000;
        return {
          status: 200,
          body: {
            booking: await hydrateBookingRecord(client, { ...row, status: 'cancelled', cancellation_reason: reason }),
            freeCancellation: minsLeft >= Number(row.cancellation_window_minutes ?? 120),
          },
        };
      });
    },

    async rescheduleManagedBooking(bookingCode, token, newStartsAt, nowIso = new Date().toISOString()) {
      return withTx(async (client) => {
        const res = await client.query(
          `select b.*, s.slug as shop_slug, s.name as shop_name, s.timezone,
                  (s.address_line || ', ' || s.city || ', ' || s.state) as shop_address,
                  c.name as customer_name, c.phone as customer_phone
           from public.bookings b
           join public.shops s on s.id = b.shop_id
           join public.customers c on c.id = b.customer_id
           where b.booking_code = $1 for update`,
          [bookingCode],
        );
        const row = res.rows[0];
        if (!row || !verifyManageToken(bookingCode, token, String(row.manage_token_hash), manageSecret)) {
          return { status: 404, body: { error: { code: 'INVALID_LINK', message: 'Booking link is invalid' } } };
        }
        const shopId = String(row.shop_id);
        await client.query(`select pg_advisory_xact_lock(hashtext($1))`, [shopId]);
        const ctx = await loadShopContext(client, { id: shopId }, String(row.id));
        if (!ctx) return { status: 404, body: { error: { code: 'SHOP_NOT_FOUND', message: 'Shop not found' } } };

        const itemsRes = await client.query(`select service_id from public.booking_items where booking_id = $1 order by sequence`, [row.id]);
        const selected = itemsRes.rows
          .map((it) => ctx.snapshot.services.find((s) => s.id === String(it.service_id)))
          .filter((s): s is SchedulableService => Boolean(s));
        const dateStr = localDate(newStartsAt, ctx.snapshot.policy.timezone);
        const proposed = findSlotForStartTime(
          buildEngineInput(ctx, selected, row.preferred_staff_id ? String(row.preferred_staff_id) : 'any', dateStr, dateStr, nowIso, row.source),
          newStartsAt,
        );
        if (!proposed) {
          return { status: 409, body: { error: { code: 'SLOT_TAKEN', message: 'Requested time unavailable; original booking kept.' } } };
        }

        await client.query(
          `update public.allocations a set active = false
           from public.booking_items bi where a.booking_item_id = bi.id and bi.booking_id = $1`,
          [row.id],
        );
        await client.query(`delete from public.booking_items where booking_id = $1`, [row.id]);
        await client.query(
          `update public.bookings set starts_at = $2, ends_at = $3, total_price_paise = $4, total_duration_minutes = $5 where id = $1`,
          [row.id, proposed.startsAt, proposed.endsAt, proposed.totalPricePaise, proposed.totalDurationMinutes],
        );
        for (const item of proposed.items) {
          const biRes = await client.query(
            `insert into public.booking_items (booking_id, service_id, staff_id, resource_id, sequence, duration_minutes, buffer_after_minutes, price_paise, planned_start, planned_end)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
            [row.id, item.serviceId, item.staffId, item.resourceId, item.sequence, item.durationMinutes, item.bufferAfterMinutes, item.pricePaise, item.start, item.end],
          );
          const range = `[${item.start},${item.end})`;
          await client.query(
            `insert into public.allocations (shop_id, booking_item_id, resource_id, during, active, is_online)
             values ($1,$2,$3,$4::tstzrange,true,$5), ($1,$2,$6,$4::tstzrange,true,$5)`,
            [shopId, biRes.rows[0].id, item.staffResourceId, range, row.source === 'online', item.resourceId],
          );
        }
        emitChanged(shopId, ctx.snapshot.slug, proposed.startsAt, ctx.snapshot.policy.timezone);
        return { status: 200, body: { booking: await hydrateBookingRecord(client, { ...row, starts_at: proposed.startsAt, ends_at: proposed.endsAt }) } };
      });
    },

    async listShopBookings(shopId) {
      const client = await pool.connect();
      try {
        const res = await client.query(
          `select b.*, s.slug as shop_slug, s.name as shop_name, s.timezone,
                  (s.address_line || ', ' || s.city || ', ' || s.state) as shop_address,
                  c.name as customer_name, c.phone as customer_phone
           from public.bookings b
           join public.shops s on s.id = b.shop_id
           join public.customers c on c.id = b.customer_id
           where b.shop_id = $1
           order by b.starts_at asc`,
          [shopId],
        );
        const out: BookingRecord[] = [];
        for (const row of res.rows) {
          out.push(await hydrateBookingRecord(client, row));
        }
        return out;
      } finally {
        client.release();
      }
    },

    async getLiveResourceBoard(shopId): Promise<DerivedResourceCard[]> {
      const client = await pool.connect();
      try {
        const res = await client.query(
          `select resource_id, resource_type_id, name, derived_status
           from public.resource_live_status
           where shop_id = $1 and is_staff = false and active = true
           order by name`,
          [shopId],
        );
        return res.rows.map((r) => ({
          resourceId: String(r.resource_id),
          resourceTypeId: String(r.resource_type_id),
          name: String(r.name),
          derivedStatus: r.derived_status as ResourceState,
          activeBlock: null,
          currentBookingCode: null,
          nextBookingCode: null,
        }));
      } finally {
        client.release();
      }
    },

    async createResourceBlockSafe(shopId, input) {
      const res = await pool.query(
        `select public.create_resource_block_safe($1,$2,$3::timestamptz,$4::timestamptz,$5::public.block_kind,$6,null) as result`,
        [shopId, input.resourceId, input.startsAt, input.endsAt, input.kind, input.reason],
      );
      const payload = res.rows[0]?.result as { ok: boolean; blockId?: string; affectedBookings?: unknown[] };
      if (!payload?.ok) {
        return {
          status: 409,
          body: {
            error: { code: 'BLOCK_CONFLICT', message: 'Resolve overlapping bookings before blocking this resource.' },
            affectedBookings: payload?.affectedBookings ?? [],
          },
        };
      }
      return { status: 201, body: { block: { id: payload.blockId, ...input } } };
    },

    async deleteResourceBlock(shopId, blockId) {
      const res = await pool.query(`delete from public.resource_blocks where shop_id = $1 and id = $2`, [shopId, blockId]);
      return (res.rowCount ?? 0) > 0;
    },

    async registerWalkin(shopId, input, nowIso = new Date().toISOString()) {
      return withTx(async (client) => {
        await client.query(`select pg_advisory_xact_lock(hashtext($1))`, [shopId]);
        await client.query(`select public.release_expired_holds($1)`, [shopId]);
        const ctx = await loadShopContext(client, { id: shopId });
        if (!ctx) return { status: 404, body: { error: { code: 'SHOP_NOT_FOUND', message: 'Shop not found' } } };

        const selected = input.serviceIds
          .map((id) => ctx.snapshot.services.find((s) => s.id === id))
          .filter((s): s is SchedulableService => Boolean(s));
        if (selected.length !== input.serviceIds.length) {
          return { status: 400, body: { error: { code: 'INVALID_SERVICE', message: 'Invalid services selected' } } };
        }

        const dateStr = localDate(nowIso, ctx.snapshot.policy.timezone);
        const engineInput = buildEngineInput(ctx, selected, input.preferredStaffId, dateStr, dateStr, nowIso, 'walkin');
        if (input.preferredResourceId) engineInput.preferredResourceId = input.preferredResourceId;
        const earliest = findAvailableSlots(engineInput).slots[0];
        if (!earliest) {
          return { status: 409, body: { error: { code: 'NO_WALKIN_SLOT', message: 'No open slot remaining today.' } } };
        }

        const phone = input.customerPhone?.trim() || `walkin-${Date.now()}`;
        const custRes = await client.query(
          `insert into public.customers (name, phone, consent_at) values ($1, $2, now())
           on conflict (phone) do update set name = excluded.name returning id`,
          [input.customerName, phone],
        );
        const bookingCode = generateBookingCode();
        const manageToken = createManageToken(bookingCode, manageSecret);
        const bRes = await client.query(
          `insert into public.bookings (booking_code, shop_id, customer_id, source, status, starts_at, ends_at, total_price_paise, total_duration_minutes, manage_token_hash, payment_status, notes)
           values ($1,$2,$3,'walkin','confirmed',$4,$5,$6,$7,$8,'unpaid',$9) returning *`,
          [bookingCode, shopId, custRes.rows[0].id, earliest.startsAt, earliest.endsAt, earliest.totalPricePaise, earliest.totalDurationMinutes, hashManageToken(manageToken), input.notes ?? ''],
        );
        const bookingId = String(bRes.rows[0].id);

        for (const item of earliest.items) {
          const biRes = await client.query(
            `insert into public.booking_items (booking_id, service_id, staff_id, resource_id, sequence, duration_minutes, buffer_after_minutes, price_paise, planned_start, planned_end)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
            [bookingId, item.serviceId, item.staffId, item.resourceId, item.sequence, item.durationMinutes, item.bufferAfterMinutes, item.pricePaise, item.start, item.end],
          );
          const range = `[${item.start},${item.end})`;
          await client.query(
            `insert into public.allocations (shop_id, booking_item_id, resource_id, during, active, is_online)
             values ($1,$2,$3,$4::tstzrange,true,false), ($1,$2,$5,$4::tstzrange,true,false)`,
            [shopId, biRes.rows[0].id, item.staffResourceId, range, item.resourceId],
          );
        }

        const tokRes = await client.query(
          `select coalesce(max(token_number), 0)::int + 1 as next_tok
           from public.queue_entries where shop_id = $1 and queue_date = current_date`,
          [shopId],
        );
        const tokenNumber = Number(tokRes.rows[0]?.next_tok ?? 1);
        await client.query(
          `insert into public.queue_entries (shop_id, booking_id, token_number, queue_date, state, estimated_start)
           values ($1,$2,$3,current_date,'waiting',$4)`,
          [shopId, bookingId, tokenNumber, earliest.startsAt],
        );
        emitChanged(shopId, ctx.snapshot.slug, earliest.startsAt, ctx.snapshot.policy.timezone);
        return { status: 201, body: { booking: bRes.rows[0], tokenNumber } };
      });
    },

    async getQueue(shopId): Promise<QueueEntryView[]> {
      const client = await pool.connect();
      try {
        const res = await client.query(
          `select b.*, c.name as customer_name, c.phone as customer_phone,
                  s.slug as shop_slug, s.name as shop_name, s.timezone,
                  q.token_number, q.state as queue_state
           from public.bookings b
           join public.customers c on c.id = b.customer_id
           join public.shops s on s.id = b.shop_id
           left join public.queue_entries q on q.booking_id = b.id
           where b.shop_id = $1 and b.status in ('confirmed','checked_in','in_service')
           order by b.starts_at asc`,
          [shopId],
        );
        const out: QueueEntryView[] = [];
        for (let i = 0; i < res.rows.length; i++) {
          const r = res.rows[i]!;
          const rec = await hydrateBookingRecord(client, r);
          out.push({
            tokenNumber: Number(r.token_number ?? i + 1),
            bookingId: rec.id,
            bookingCode: rec.bookingCode,
            customerName: rec.customerName,
            source: rec.source,
            bookingStatus: rec.status,
            queueState: (r.queue_state ?? (rec.status === 'in_service' ? 'in_service' : 'waiting')) as QueueState,
            startsAt: rec.startsAt,
            endsAt: rec.endsAt,
            estimatedWaitMinutes: Math.max(0, Math.round((Date.parse(rec.startsAt) - Date.now()) / 60_000)),
            items: rec.items,
          });
        }
        return out;
      } finally {
        client.release();
      }
    },

    async startService(shopId, bookingId) {
      await pool.query(`update public.bookings set status = 'in_service' where id = $1 and shop_id = $2`, [bookingId, shopId]);
      await pool.query(`update public.queue_entries set state = 'in_service', actual_started_at = now() where booking_id = $1`, [bookingId]);
      return { status: 200, body: { started: true, bookingId } };
    },

    async completeService(shopId, bookingId, nowIso = new Date().toISOString()) {
      return withTx(async (client) => {
        await client.query(
          `update public.bookings set status = 'completed', ends_at = least(ends_at, $3::timestamptz) where id = $1 and shop_id = $2`,
          [bookingId, shopId, nowIso],
        );
        // Trim active allocations to actual completion time, freeing remaining slot immediately.
        await client.query(
          `update public.allocations a
           set active = case when lower(a.during) >= $2::timestamptz then false else a.active end,
               during = case when lower(a.during) < $2::timestamptz and upper(a.during) > $2::timestamptz
                             then tstzrange(lower(a.during), $2::timestamptz, '[)')
                             else a.during end
           from public.booking_items bi
           where a.booking_item_id = bi.id and bi.booking_id = $1 and a.active = true`,
          [bookingId, nowIso],
        );
        await client.query(`update public.queue_entries set state = 'completed', actual_ended_at = $2::timestamptz where booking_id = $1`, [bookingId, nowIso]);
        return { status: 200, body: { completed: true, bookingId, freedRemainingTime: true } };
      });
    },

    async markNoShow(shopId, bookingId) {
      return withTx(async (client) => {
        await client.query(`update public.bookings set status = 'no_show' where id = $1 and shop_id = $2`, [bookingId, shopId]);
        await client.query(
          `update public.allocations a set active = false
           from public.booking_items bi where a.booking_item_id = bi.id and bi.booking_id = $1`,
          [bookingId],
        );
        await client.query(`update public.queue_entries set state = 'no_show' where booking_id = $1`, [bookingId]);
        return { status: 200, body: { noShow: true, bookingId } };
      });
    },

    async extendService(shopId, bookingId, minutes) {
      return withTx(async (client) => {
        await client.query(`select pg_advisory_xact_lock(hashtext($1))`, [shopId]);
        const bRes = await client.query(`select * from public.bookings where id = $1 and shop_id = $2 for update`, [bookingId, shopId]);
        const row = bRes.rows[0];
        if (!row) return { status: 404, body: { error: { code: 'BOOKING_NOT_FOUND', message: 'Booking not found' } } };

        const curEnd = new Date(row.ends_at);
        const nextEnd = new Date(curEnd.getTime() + minutes * 60_000);
        try {
          await client.query(
            `update public.allocations a
             set during = tstzrange(lower(a.during), $2::timestamptz, '[)')
             from public.booking_items bi
             where a.booking_item_id = bi.id and bi.booking_id = $1 and a.active = true and upper(a.during) = $3::timestamptz`,
            [bookingId, nextEnd.toISOString(), curEnd.toISOString()],
          );
          await client.query(
            `update public.bookings set ends_at = $2::timestamptz, total_duration_minutes = total_duration_minutes + $3 where id = $1`,
            [bookingId, nextEnd.toISOString(), minutes],
          );
          return { status: 200, body: { extendedByMinutes: minutes, endsAt: nextEnd.toISOString() } };
        } catch (err) {
          if ((err as { code?: string }).code === '23P01') {
            return {
              status: 409,
              body: {
                error: {
                  code: 'OVERRUN_DECISION_REQUIRED',
                  message: 'Extension overlaps another booking. Reassign or shift the next booking manually.',
                },
              },
            };
          }
          throw err;
        }
      });
    },

    async listCapacityRules(shopId): Promise<StoredCapacityRule[]> {
      const res = await pool.query(
        `select * from public.capacity_rules where shop_id = $1 and active = true order by created_at desc`,
        [shopId],
      );
      return res.rows.map((r) => ({
        id: String(r.id),
        shopId: String(r.shop_id),
        resourceTypeId: String(r.resource_type_id),
        weekday: r.weekday !== null ? Number(r.weekday) : null,
        startsAt: formatTimeHHMM(r.starts_at),
        endsAt: formatTimeHHMM(r.ends_at),
        during: r.during ? parsePgTstzRange(String(r.during)) : null,
        protectedUnits: Number(r.protected_units),
        releaseAfterMinutes: Number(r.release_after_minutes),
        minNoticeForReleaseMinutes: Number(r.min_notice_for_release_minutes),
        mode: r.mode,
        effectiveProtectedUnits:
          r.effective_protected_units !== null ? Number(r.effective_protected_units) : null,
        releasedFromIso: r.released_from ? new Date(r.released_from).toISOString() : null,
        active: Boolean(r.active),
      }));
    },

    async createCapacityRule(shopId, input) {
      const res = await pool.query(
        `insert into public.capacity_rules (shop_id, resource_type_id, weekday, starts_at, ends_at, protected_units, release_after_minutes, min_notice_for_release_minutes, mode)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *`,
        [shopId, input.resourceTypeId, input.weekday, input.startsAt, input.endsAt, input.protectedUnits, input.releaseAfterMinutes, input.minNoticeForReleaseMinutes, input.mode],
      );
      const r = res.rows[0]!;
      return {
        id: String(r.id),
        shopId: String(r.shop_id),
        resourceTypeId: String(r.resource_type_id),
        weekday: r.weekday !== null ? Number(r.weekday) : null,
        startsAt: formatTimeHHMM(r.starts_at),
        endsAt: formatTimeHHMM(r.ends_at),
        protectedUnits: Number(r.protected_units),
        releaseAfterMinutes: Number(r.release_after_minutes),
        minNoticeForReleaseMinutes: Number(r.min_notice_for_release_minutes),
        mode: r.mode,
        active: true,
      };
    },

    async setQuickOnlineCapacity(shopId, input, nowIso = new Date().toISOString()) {
      const totalRes = await pool.query(
        `select count(*)::int as total from public.resources where shop_id = $1 and resource_type_id = $2 and active = true`,
        [shopId, input.resourceTypeId],
      );
      const totalUnits = Number(totalRes.rows[0]?.total ?? 0);
      const clamped = Math.max(0, Math.min(totalUnits, input.onlineCapacity));
      const protectedUnits = Math.max(0, totalUnits - clamped);
      const hours = input.duration === '1h' ? 1 : input.duration === '2h' ? 2 : input.duration === '4h' ? 4 : 12;
      const endIso = new Date(Date.parse(nowIso) + hours * 3_600_000).toISOString();

      await pool.query(
        `update public.capacity_rules set active = false where shop_id = $1 and resource_type_id = $2 and during is not null`,
        [shopId, input.resourceTypeId],
      );
      const created = await pool.query(
        `insert into public.capacity_rules (shop_id, resource_type_id, during, protected_units, effective_protected_units, mode, active)
         values ($1,$2,tstzrange($3::timestamptz,$4::timestamptz,'[)'),$5,$5,$6,true) returning *`,
        [shopId, input.resourceTypeId, nowIso, endIso, protectedUnits, input.mode],
      );
      return {
        status: 200,
        body: {
          rule: created.rows[0],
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
      const totalRes = await pool.query(
        `select count(*)::int as total from public.resources where shop_id = $1 and resource_type_id = $2 and active = true`,
        [shopId, resourceTypeId],
      );
      const totalUnits = Number(totalRes.rows[0]?.total ?? 0);
      const rules = await pool.query(
        `select coalesce(max(protected_units), 0)::int as prot,
                coalesce(max(coalesce(effective_protected_units, protected_units)), 0)::int as eff
         from public.capacity_rules where shop_id = $1 and resource_type_id = $2 and active = true`,
        [shopId, resourceTypeId],
      );
      const protectedUnits = Number(rules.rows[0]?.prot ?? 0);
      const effectiveProtectedUnits = Number(rules.rows[0]?.eff ?? 0);
      return {
        resourceTypeId,
        totalUnits,
        protectedUnits,
        effectiveProtectedUnits,
        onlineCapacity: Math.max(0, totalUnits - effectiveProtectedUnits),
      };
    },

    async runSmartCapacityRelease(nowIso = new Date().toISOString()) {
      const res = await pool.query(`select public.run_smart_capacity_release($1::timestamptz) as result`, [nowIso]);
      const data = res.rows[0]?.result as { evaluatedAt: string; releasedRules: number; protectedRules: number };
      return {
        evaluatedAt: data?.evaluatedAt ?? nowIso,
        releasedRules: Number(data?.releasedRules ?? 0),
        protectedRules: Number(data?.protectedRules ?? 0),
        changedRules: Number(data?.releasedRules ?? 0),
      };
    },
  };
}

// Re-export rangesOverlap usage note to ensure pure engine helpers remain shared.
export { rangesOverlap };

