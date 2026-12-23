import { randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { Pool } from 'pg';
import { requireRole } from '../middleware/auth.js';
import type { BookingService } from '../repositories/bookings.js';

export type PlanCode = 'free' | 'pro' | 'enterprise';

export interface FeatureFlagRecord {
  key: string;
  enabled: boolean;
  minPlanCode: PlanCode;
  description: string;
}

export interface ComplaintRecord {
  id: string;
  shopId: string | null;
  reporterId: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  replies: Array<{ authorId: string; message: string; createdAt: string }>;
  createdAt: string;
}

const PLAN_RANK: Record<PlanCode, number> = {
  free: 0,
  pro: 1,
  enterprise: 2,
};

/** Escapes CSV cell values and neutralizes spreadsheet formula injection. */
export function csvEscape(value: string | number): string {
  const str = String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function createGrowthRouter(deps: {
  bookingService: BookingService;
  requireAuth: (req: Request, res: Response, next: () => void) => void;
  shopPlans?: Map<string, PlanCode>;
  trackedShopIds?: string[];
  pgPool?: Pool | null;
}): Router {
  const { bookingService, requireAuth, pgPool } = deps;
  const router = Router();

  const shopPlans = deps.shopPlans ?? new Map<string, PlanCode>();
  const trackedShopIds = deps.trackedShopIds ?? [];
  const featureFlags = new Map<string, FeatureFlagRecord>([
    ['online_booking', { key: 'online_booking', enabled: true, minPlanCode: 'free', description: 'Public booking wizard' }],
    ['walkin_queue', { key: 'walkin_queue', enabled: true, minPlanCode: 'free', description: 'Walk-in queue' }],
    ['csv_reports', { key: 'csv_reports', enabled: true, minPlanCode: 'pro', description: 'Downloadable CSV reports' }],
    ['dynamic_capacity_advanced', { key: 'dynamic_capacity_advanced', enabled: true, minPlanCode: 'pro', description: 'Advanced capacity rules' }],
    ['gst_receipts', { key: 'gst_receipts', enabled: true, minPlanCode: 'pro', description: 'GST fields on PDF receipts' }],
  ]);
  const complaints: ComplaintRecord[] = [];

  async function hasFeature(shopId: string, flagKey: string): Promise<boolean> {
    if (pgPool) {
      const fRes = await pgPool.query(
        `select enabled, min_plan_code from public.feature_flags where key = $1`,
        [flagKey],
      );
      const flag = fRes.rows[0];
      if (!flag || !flag.enabled) return false;
      const subRes = await pgPool.query(
        `select p.code from public.subscriptions sub join public.plans p on p.id = sub.plan_id
         where sub.shop_id = $1 and sub.status = 'active' limit 1`,
        [shopId],
      );
      const planCode = (subRes.rows[0]?.code ?? 'free') as PlanCode;
      return PLAN_RANK[planCode] >= PLAN_RANK[flag.min_plan_code as PlanCode];
    }
    const flag = featureFlags.get(flagKey);
    if (!flag || !flag.enabled) return false;
    const plan = shopPlans.get(shopId) ?? 'free';
    return PLAN_RANK[plan] >= PLAN_RANK[flag.minPlanCode];
  }

  router.get('/owner/shops/:shopId/reports/export.csv', requireAuth, requireRole('owner'), async (req, res, next) => {
    try {
      const rawShopId = req.params.shopId;
      const shopId = Array.isArray(rawShopId) ? (rawShopId[0] ?? '') : (rawShopId ?? '');
      if (!(await hasFeature(shopId, 'csv_reports'))) {
        res.status(403).json({
          error: { code: 'FEATURE_NOT_IN_PLAN', message: 'CSV report export requires the Pro plan.' },
        });
        return;
      }
      const bookings = await bookingService.listShopBookings(shopId);
      const header = ['booking_code', 'source', 'status', 'starts_at', 'duration_minutes', 'total_price_paise', 'customer_name'];
      const rows = bookings.map((b) =>
        [
          csvEscape(b.bookingCode), csvEscape(b.source), csvEscape(b.status),
          csvEscape(b.startsAt), csvEscape(b.totalDurationMinutes), csvEscape(b.totalPricePaise),
          csvEscape(b.customerName),
        ].join(','),
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="slotsync-report-${shopId}.csv"`);
      res.send([header.join(','), ...rows].join('\n'));
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/analytics', requireAuth, requireRole('admin'), async (_req, res, next) => {
    try {
      if (pgPool) {
        const q = await pgPool.query(`
          select
            (select count(*)::int from public.shops) as shops,
            (select count(*)::int from public.bookings) as bookings,
            (select count(*)::int from public.bookings where status = 'completed') as completed,
            (select count(*)::int from public.bookings where status = 'cancelled') as cancelled,
            (select count(*)::int from public.bookings where status = 'no_show') as no_show,
            (select count(*)::int from public.bookings where source = 'online') as online,
            (select count(*)::int from public.bookings where source = 'walkin') as walkin,
            (select coalesce(sum(total_price_paise), 0)::bigint from public.bookings where status not in ('cancelled','expired')) as gross_booked_paise,
            (select count(*)::int from public.complaints where status in ('open','in_progress')) as open_complaints
        `);
        const r = q.rows[0]!;
        res.json({
          totals: {
            shops: Number(r.shops),
            bookings: Number(r.bookings),
            completed: Number(r.completed),
            cancelled: Number(r.cancelled),
            noShow: Number(r.no_show),
            online: Number(r.online),
            walkin: Number(r.walkin),
            grossBookedPaise: Number(r.gross_booked_paise),
            openComplaints: Number(r.open_complaints),
          },
        });
        return;
      }

      let totalBookings = 0, completedBookings = 0, cancelledBookings = 0, noShowBookings = 0;
      let onlineBookings = 0, walkinBookings = 0, grossBookedPaise = 0;
      for (const shopId of trackedShopIds) {
        const list = await bookingService.listShopBookings(shopId);
        for (const b of list) {
          totalBookings++;
          if (b.status === 'completed') completedBookings++;
          if (b.status === 'cancelled') cancelledBookings++;
          if (b.status === 'no_show') noShowBookings++;
          if (b.source === 'online') onlineBookings++;
          if (b.source === 'walkin') walkinBookings++;
          if (b.status !== 'cancelled' && b.status !== 'expired') grossBookedPaise += b.totalPricePaise;
        }
      }
      res.json({
        totals: {
          shops: trackedShopIds.length, bookings: totalBookings, completed: completedBookings,
          cancelled: cancelledBookings, noShow: noShowBookings, online: onlineBookings,
          walkin: walkinBookings, grossBookedPaise,
          openComplaints: complaints.filter((c) => c.status === 'open' || c.status === 'in_progress').length,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/plans', requireAuth, requireRole('admin'), async (_req, res, next) => {
    try {
      if (pgPool) {
        const [plansRes, flagsRes] = await Promise.all([
          pgPool.query(`select code, name, monthly_price_paise as "monthlyPricePaise" from public.plans order by monthly_price_paise`),
          pgPool.query(`select key, enabled, min_plan_code as "minPlanCode", description from public.feature_flags order by key`),
        ]);
        res.json({ plans: plansRes.rows, featureFlags: flagsRes.rows });
        return;
      }
      res.json({
        plans: [
          { code: 'free', name: 'Free Starter', monthlyPricePaise: 0 },
          { code: 'pro', name: 'Pro Studio', monthlyPricePaise: 99900 },
        ],
        featureFlags: Array.from(featureFlags.values()),
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/feature-flags/:key', requireAuth, requireRole('admin'), async (req, res, next) => {
    try {
      const rawKey = req.params.key;
      const key = Array.isArray(rawKey) ? (rawKey[0] ?? '') : (rawKey ?? '');
      if (pgPool) {
        const cur = await pgPool.query(`select * from public.feature_flags where key = $1`, [key]);
        if (!cur.rows[0]) {
          res.status(404).json({ error: { code: 'FLAG_NOT_FOUND', message: 'Feature flag not found' } });
          return;
        }
        const enabled = typeof req.body?.enabled === 'boolean' ? req.body.enabled : cur.rows[0].enabled;
        const minPlan = ['free', 'pro', 'enterprise'].includes(req.body?.minPlanCode)
          ? req.body.minPlanCode
          : cur.rows[0].min_plan_code;
        const upd = await pgPool.query(
          `update public.feature_flags set enabled = $2, min_plan_code = $3, updated_at = now()
           where key = $1 returning key, enabled, min_plan_code as "minPlanCode", description`,
          [key, enabled, minPlan],
        );
        res.json({ flag: upd.rows[0] });
        return;
      }

      const flag = featureFlags.get(key);
      if (!flag) {
        res.status(404).json({ error: { code: 'FLAG_NOT_FOUND', message: 'Feature flag not found' } });
        return;
      }
      if (typeof req.body?.enabled === 'boolean') flag.enabled = req.body.enabled;
      if (req.body?.minPlanCode === 'free' || req.body?.minPlanCode === 'pro' || req.body?.minPlanCode === 'enterprise') {
        flag.minPlanCode = req.body.minPlanCode;
      }
      res.json({ flag });
    } catch (err) {
      next(err);
    }
  });

  router.post('/complaints', requireAuth, async (req, res, next) => {
    try {
      const subject = String(req.body?.subject ?? '').trim();
      const message = String(req.body?.message ?? '').trim();
      if (subject.length < 3 || message.length < 5) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Subject and message are required' } });
        return;
      }
      if (pgPool) {
        const ins = await pgPool.query(
          `insert into public.complaints (shop_id, reporter_id, subject, message)
           values ($1,$2,$3,$4) returning id, shop_id as "shopId", reporter_id as "reporterId", subject, message, status, replies, created_at as "createdAt"`,
          [typeof req.body?.shopId === 'string' ? req.body.shopId : null, req.user!.id, subject, message],
        );
        res.status(201).json({ complaint: ins.rows[0] });
        return;
      }
      const ticket: ComplaintRecord = {
        id: randomUUID(), shopId: typeof req.body?.shopId === 'string' ? req.body.shopId : null,
        reporterId: req.user!.id, subject, message, status: 'open', replies: [], createdAt: new Date().toISOString(),
      };
      complaints.push(ticket);
      res.status(201).json({ complaint: ticket });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/complaints', requireAuth, requireRole('admin'), async (_req, res, next) => {
    try {
      if (pgPool) {
        const q = await pgPool.query(
          `select id, shop_id as "shopId", reporter_id as "reporterId", subject, message, status, replies, created_at as "createdAt"
           from public.complaints order by created_at desc`,
        );
        res.json({ complaints: q.rows });
        return;
      }
      res.json({ complaints });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/complaints/:id/reply', requireAuth, requireRole('admin'), async (req, res, next) => {
    try {
      const rawId = req.params.id;
      const id = Array.isArray(rawId) ? (rawId[0] ?? '') : (rawId ?? '');
      const message = String(req.body?.message ?? '').trim();
      if (!message) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Reply message is required' } });
        return;
      }
      if (pgPool) {
        const replyObj = { authorId: req.user!.id, message, createdAt: new Date().toISOString() };
        const upd = await pgPool.query(
          `update public.complaints
           set replies = replies || $2::jsonb, status = 'in_progress'
           where id = $1
           returning id, shop_id as "shopId", reporter_id as "reporterId", subject, message, status, replies, created_at as "createdAt"`,
          [id, JSON.stringify([replyObj])],
        );
        if (!upd.rows[0]) {
          res.status(404).json({ error: { code: 'TICKET_NOT_FOUND', message: 'Complaint not found' } });
          return;
        }
        res.json({ complaint: upd.rows[0] });
        return;
      }
      const ticket = complaints.find((c) => c.id === id);
      if (!ticket) {
        res.status(404).json({ error: { code: 'TICKET_NOT_FOUND', message: 'Complaint not found' } });
        return;
      }
      ticket.replies.push({ authorId: req.user!.id, message, createdAt: new Date().toISOString() });
      ticket.status = 'in_progress';
      res.json({ complaint: ticket });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/complaints/:id/status', requireAuth, requireRole('admin'), async (req, res, next) => {
    try {
      const rawId = req.params.id;
      const id = Array.isArray(rawId) ? (rawId[0] ?? '') : (rawId ?? '');
      const nextStatus = String(req.body?.status ?? '');
      if (!['open', 'in_progress', 'resolved', 'closed'].includes(nextStatus)) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid status' } });
        return;
      }
      if (pgPool) {
        const upd = await pgPool.query(
          `update public.complaints set status = $2 where id = $1
           returning id, shop_id as "shopId", reporter_id as "reporterId", subject, message, status, replies, created_at as "createdAt"`,
          [id, nextStatus],
        );
        if (!upd.rows[0]) {
          res.status(404).json({ error: { code: 'TICKET_NOT_FOUND', message: 'Complaint not found' } });
          return;
        }
        res.json({ complaint: upd.rows[0] });
        return;
      }
      const ticket = complaints.find((c) => c.id === id);
      if (!ticket) {
        res.status(404).json({ error: { code: 'TICKET_NOT_FOUND', message: 'Complaint not found' } });
        return;
      }
      ticket.status = nextStatus as ComplaintRecord['status'];
      res.json({ complaint: ticket });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
