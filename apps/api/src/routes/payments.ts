import { randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { Pool } from 'pg';
import { formatInShopTimezone, formatInrFromPaise } from '@slotsync/shared';
import { buildReceiptPdf } from '../lib/pdfReceipt.js';
import { requireRole } from '../middleware/auth.js';
import type { NotificationOutbox } from '../notifications/outbox.js';
import { buildWhatsAppClickToChatUrl } from '../notifications/templates.js';
import {
  computePayableAmountPaise,
  verifyPaymentSignature,
  verifyWebhookSignature,
  type PaymentGateway,
} from '../providers/razorpay.js';
import type { BookingService } from '../repositories/bookings.js';

export interface PaymentLedgerRow {
  id: string;
  shopId: string;
  bookingId: string;
  bookingCode: string;
  providerOrderId: string;
  providerPaymentId: string | null;
  amountPaise: number;
  kind: 'deposit' | 'full';
  status: 'created' | 'captured' | 'failed' | 'refunded';
  createdAt: string;
}

export interface RefundLedgerRow {
  id: string;
  paymentId: string;
  bookingId: string;
  shopId: string;
  providerRefundId: string;
  amountPaise: number;
  reason: string;
  status: 'pending' | 'processed';
  createdAt: string;
}

export interface ReconciliationIssue {
  id: string;
  paymentId: string;
  issueType: 'AMOUNT_MISMATCH' | 'MISSING_AT_GATEWAY';
  localAmountPaise: number;
  gatewayAmountPaise: number;
}

export function createPaymentsRouter(deps: {
  bookingService: BookingService;
  gateway: PaymentGateway;
  outbox: NotificationOutbox;
  webhookSecret: string;
  razorpayKeyId?: string;
  razorpayKeySecret?: string;
  requireAuth: (req: Request, res: Response, next: () => void) => void;
  pgPool?: Pool | null;
}): Router {
  const {
    bookingService,
    gateway,
    outbox,
    webhookSecret,
    razorpayKeyId = '',
    razorpayKeySecret = '',
    requireAuth,
    pgPool,
  } = deps;
  const isLiveRazorpay = Boolean(razorpayKeyId && razorpayKeySecret);
  const router = Router();

  // In-memory store used only when pgPool is omitted (Vitest unit tests).
  const payments = new Map<string, PaymentLedgerRow>();
  const paymentsByOrder = new Map<string, PaymentLedgerRow>();
  const refunds: RefundLedgerRow[] = [];
  const processedEventIds = new Set<string>();
  const reconciliationIssues: ReconciliationIssue[] = [];

  router.post('/api/v1/payments/orders', async (req, res, next) => {
    try {
      const bookingId = String(req.body?.bookingId ?? '');
      const shopId = String(req.body?.shopId ?? '');
      const paymentMode = (req.body?.paymentMode ?? 'deposit') as 'deposit' | 'full_prepayment';
      const depositType = (req.body?.depositType ?? 'percentage') as 'fixed' | 'percentage';
      const depositValue = Number(req.body?.depositValue ?? 25);

      const shopBookings = await bookingService.listShopBookings(shopId);
      const booking = shopBookings.find((b) => b.id === bookingId);
      if (!booking || booking.status !== 'held') {
        res.status(409).json({
          error: { code: 'INVALID_HOLD', message: 'A valid held booking is required before creating an order.' },
        });
        return;
      }

      const payable = computePayableAmountPaise({
        totalPricePaise: booking.totalPricePaise,
        paymentMode,
        depositType,
        depositValue,
      });
      if (!payable.kind || payable.amountPaise <= 0) {
        res.status(400).json({ error: { code: 'NO_PAYMENT_REQUIRED', message: 'Pay-at-shop booking requires no online order.' } });
        return;
      }

      const order = await gateway.createOrder({
        amountPaise: payable.amountPaise,
        receipt: booking.bookingCode,
      });

      if (pgPool) {
        const ins = await pgPool.query(
          `insert into public.payments (shop_id, booking_id, provider, provider_order_id, amount_paise, currency, kind, status)
           values ($1,$2,'razorpay',$3,$4,'INR',$5,'created') returning id`,
          [booking.shopId, booking.id, order.orderId, order.amountPaise, payable.kind],
        );
        res.status(201).json({
          order,
          paymentId: String(ins.rows[0].id),
          keyId: isLiveRazorpay ? razorpayKeyId : null,
          mode: isLiveRazorpay ? 'live' : 'test',
        });
        return;
      }

      const row: PaymentLedgerRow = {
        id: randomUUID(),
        shopId: booking.shopId,
        bookingId: booking.id,
        bookingCode: booking.bookingCode,
        providerOrderId: order.orderId,
        providerPaymentId: null,
        amountPaise: order.amountPaise,
        kind: payable.kind,
        status: 'created',
        createdAt: new Date().toISOString(),
      };
      payments.set(row.id, row);
      paymentsByOrder.set(order.orderId, row);
      res.status(201).json({
        order,
        paymentId: row.id,
        keyId: isLiveRazorpay ? razorpayKeyId : null,
        mode: isLiveRazorpay ? 'live' : 'test',
      });
    } catch (err) {
      next(err);
    }
  });

  // Verifies Razorpay Checkout signature client-side callback & confirms the booking immediately.
  router.post('/api/v1/payments/verify', async (req, res, next) => {
    try {
      const bookingId = String(req.body?.bookingId ?? '');
      const razorpayOrderId = String(req.body?.razorpayOrderId ?? '');
      const razorpayPaymentId = String(req.body?.razorpayPaymentId ?? '');
      const razorpaySignature = String(req.body?.razorpaySignature ?? '');

      if (!bookingId || !razorpayOrderId || !razorpayPaymentId) {
        res.status(400).json({
          error: {
            code: 'MISSING_PAYMENT_FIELDS',
            message: 'bookingId, razorpayOrderId, and razorpayPaymentId are required.',
          },
        });
        return;
      }

      if (isLiveRazorpay) {
        if (
          !verifyPaymentSignature(
            razorpayOrderId,
            razorpayPaymentId,
            razorpaySignature,
            razorpayKeySecret,
          )
        ) {
          res.status(401).json({
            error: {
              code: 'INVALID_PAYMENT_SIGNATURE',
              message: 'Razorpay payment signature verification failed.',
            },
          });
          return;
        }
      } else if (!razorpayPaymentId.startsWith('pay_test_')) {
        res.status(400).json({
          error: {
            code: 'RAZORPAY_NOT_CONFIGURED',
            message: 'Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to verify live payments.',
          },
        });
        return;
      }

      const confirmed = await bookingService.confirmBooking(bookingId, {
        nowIso: new Date().toISOString(),
      });

      if (confirmed.status !== 200) {
        res.status(confirmed.status).json(confirmed.body);
        return;
      }

      if (pgPool) {
        await pgPool.query(
          `update public.payments set status = 'captured', provider_payment_id = $2 where provider_order_id = $1`,
          [razorpayOrderId, razorpayPaymentId],
        );
        await pgPool.query(
          `update public.bookings set payment_status = 'paid' where id = $1`,
          [bookingId],
        );
      } else {
        const ledger = paymentsByOrder.get(razorpayOrderId);
        if (ledger) {
          ledger.status = 'captured';
          ledger.providerPaymentId = razorpayPaymentId;
        }
      }

      res.json({
        verified: true,
        paymentStatus: 'paid',
        mode: isLiveRazorpay ? 'live' : 'test',
        booking: confirmed.body.booking,
      });
    } catch (err) {
      next(err);
    }
  });

  // Raw-body signature-verified, strictly idempotent Razorpay webhook.
  router.post('/webhooks/razorpay', async (req, res, next) => {
    try {
      const rawReq = req as Request & { rawBody?: Buffer };
      const rawBody = rawReq.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
      const sig = req.header('x-razorpay-signature') ?? '';

      if (!verifyWebhookSignature(rawBody, sig, webhookSecret)) {
        res.status(401).json({
          error: { code: 'INVALID_SIGNATURE', message: 'Webhook signature verification failed' },
        });
        return;
      }

      const eventId = String(req.header('x-razorpay-event-id') ?? req.body?.event_id ?? '');
      if (!eventId) {
        res.status(400).json({ error: { code: 'MISSING_EVENT_ID', message: 'Missing provider event id' } });
        return;
      }

      const eventType = String(req.body?.event ?? '');
      const orderId = String(req.body?.payload?.payment?.entity?.order_id ?? '');
      const paymentId = String(req.body?.payload?.payment?.entity?.id ?? `pay_${randomUUID().slice(0, 8)}`);
      const nowIso = typeof req.body?.nowIso === 'string' ? req.body.nowIso : new Date().toISOString();

      // Idempotency guard backed by PostgreSQL UNIQUE(provider_event_id) when pgPool is live.
      if (pgPool) {
        try {
          await pgPool.query(
            `insert into public.webhook_events (provider, provider_event_id, event_type, payload, processing_status)
             values ('razorpay', $1, $2, $3::jsonb, 'received')`,
            [eventId, eventType, JSON.stringify(req.body ?? {})],
          );
        } catch (err) {
          if ((err as { code?: string }).code === '23505') {
            res.status(200).json({ ok: true, duplicate: true });
            return;
          }
          throw err;
        }

        const pRes = await pgPool.query(
          `select p.*, b.booking_code from public.payments p join public.bookings b on b.id = p.booking_id where p.provider_order_id = $1`,
          [orderId],
        );
        const pRow = pRes.rows[0];
        if (!pRow) {
          await pgPool.query(
            `update public.webhook_events set processing_status = 'ignored', processed_at = now() where provider_event_id = $1`,
            [eventId],
          );
          res.status(200).json({ ok: true, ignored: true });
          return;
        }

        if (eventType === 'payment.captured') {
          const confirmed = await bookingService.confirmBooking(String(pRow.booking_id), { nowIso });
          if (confirmed.status === 200) {
            await pgPool.query(
              `update public.payments set status = 'captured', provider_payment_id = $2 where id = $1`,
              [pRow.id, paymentId],
            );
            await pgPool.query(
              `update public.bookings set payment_status = 'paid' where id = $1`,
              [pRow.booking_id],
            );
            await pgPool.query(
              `update public.webhook_events set processing_status = 'processed', processed_at = now() where provider_event_id = $1`,
              [eventId],
            );
            const booking = confirmed.body.booking as {
              id: string; bookingCode: string; shopId: string; shopName: string;
              timezone: string; startsAt: string; customerPhone: string;
            };
            const timeLabel = formatInShopTimezone(booking.startsAt, booking.timezone);
            await pgPool.query(
              `insert into public.notifications (shop_id, booking_id, channel, event_type, recipient, template_key, payload, send_at)
               values ($1,$2,'email','payment_received',$3,'payment_received',$4::jsonb,now())`,
              [booking.shopId, booking.id, booking.customerPhone, JSON.stringify({ bookingCode: booking.bookingCode, amountPaise: pRow.amount_paise })],
            );
            res.status(200).json({
              ok: true,
              outcome: 'confirmed',
              whatsappUrl: buildWhatsAppClickToChatUrl(booking.customerPhone, `Confirmed ${booking.bookingCode} at ${booking.shopName} on ${timeLabel}`),
            });
            return;
          }

          const refund = await gateway.issueRefund({
            paymentId,
            amountPaise: Number(pRow.amount_paise),
            reason: 'Payment captured after hold expired and slot unavailable',
          });
          await pgPool.query(`update public.payments set status = 'refunded', provider_payment_id = $2 where id = $1`, [pRow.id, paymentId]);
          await pgPool.query(
            `insert into public.refunds (payment_id, booking_id, shop_id, provider_refund_id, amount_paise, reason, status)
             values ($1,$2,$3,$4,$5,'Hold expired and slot unavailable',$6)`,
            [pRow.id, pRow.booking_id, pRow.shop_id, refund.refundId, refund.amountPaise, refund.status],
          );
          await pgPool.query(`update public.webhook_events set processing_status = 'processed', processed_at = now() where provider_event_id = $1`, [eventId]);
          res.status(200).json({ ok: true, outcome: 'auto_refunded', refundId: refund.refundId });
          return;
        }

        if (eventType === 'payment.failed') {
          await pgPool.query(`update public.payments set status = 'failed' where id = $1`, [pRow.id]);
        } else if (eventType === 'refund.processed') {
          await pgPool.query(`update public.payments set status = 'refunded' where id = $1`, [pRow.id]);
        }
        await pgPool.query(`update public.webhook_events set processing_status = 'processed', processed_at = now() where provider_event_id = $1`, [eventId]);
        res.status(200).json({ ok: true, outcome: eventType });
        return;
      }

      // In-memory path (Vitest).
      if (processedEventIds.has(eventId)) {
        res.status(200).json({ ok: true, duplicate: true });
        return;
      }
      processedEventIds.add(eventId);

      const ledger = paymentsByOrder.get(orderId);
      if (!ledger) {
        res.status(200).json({ ok: true, ignored: true });
        return;
      }

      if (eventType === 'payment.captured') {
        ledger.providerPaymentId = paymentId;
        const confirmed = await bookingService.confirmBooking(ledger.bookingId, { nowIso });

        if (confirmed.status === 200) {
          ledger.status = 'captured';
          const booking = confirmed.body.booking as {
            id: string; bookingCode: string; shopId: string; shopName: string;
            timezone: string; startsAt: string; customerPhone: string;
          };
          const timeLabel = formatInShopTimezone(booking.startsAt, booking.timezone);
          outbox.enqueue({
            shopId: booking.shopId, bookingId: booking.id, channel: 'email',
            eventType: 'payment_received', recipient: booking.customerPhone,
            vars: { bookingCode: booking.bookingCode, shopName: booking.shopName, amountLabel: formatInrFromPaise(ledger.amountPaise) },
          });
          outbox.enqueueBookingReminders({
            shopId: booking.shopId, bookingId: booking.id, bookingCode: booking.bookingCode,
            shopName: booking.shopName, timeLabel, startsAtIso: booking.startsAt, recipient: booking.customerPhone, nowIso,
          });
          const waUrl = buildWhatsAppClickToChatUrl(
            booking.customerPhone,
            `Confirmed ${booking.bookingCode} at ${booking.shopName} on ${timeLabel}`,
          );
          res.status(200).json({ ok: true, outcome: 'confirmed', whatsappUrl: waUrl });
          return;
        }

        const refund = await gateway.issueRefund({
          paymentId, amountPaise: ledger.amountPaise,
          reason: 'Payment captured after hold expired and slot is no longer available',
        });
        ledger.status = 'refunded';
        refunds.push({
          id: randomUUID(), paymentId: ledger.id, bookingId: ledger.bookingId, shopId: ledger.shopId,
          providerRefundId: refund.refundId, amountPaise: refund.amountPaise,
          reason: 'Hold expired and slot unavailable', status: refund.status, createdAt: nowIso,
        });
        outbox.enqueue({
          shopId: ledger.shopId, bookingId: ledger.bookingId, channel: 'email',
          eventType: 'refund_issued', recipient: ledger.bookingCode,
          vars: { bookingCode: ledger.bookingCode, amountLabel: formatInrFromPaise(refund.amountPaise), reason: 'Slot expired before payment completed' },
        });
        res.status(200).json({ ok: true, outcome: 'auto_refunded', refundId: refund.refundId });
        return;
      }

      if (eventType === 'payment.failed') {
        ledger.status = 'failed';
        res.status(200).json({ ok: true, outcome: 'failed' });
        return;
      }
      if (eventType === 'refund.processed') {
        ledger.status = 'refunded';
        res.status(200).json({ ok: true, outcome: 'refund_processed' });
        return;
      }
      res.status(200).json({ ok: true, ignored: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/v1/bookings/manage/:bookingCode/receipt.pdf', async (req, res, next) => {
    try {
      const token = typeof req.query.t === 'string' ? req.query.t : '';
      const rawCode = req.params.bookingCode;
      const bookingCode = Array.isArray(rawCode) ? (rawCode[0] ?? '') : (rawCode ?? '');
      const booking = await bookingService.getManagedBooking(bookingCode, token);
      if (!booking) {
        res.status(404).json({ error: { code: 'INVALID_LINK', message: 'Invalid receipt link' } });
        return;
      }
      const pdf = buildReceiptPdf({
        bookingCode: booking.bookingCode, shopName: booking.shopName, shopAddress: booking.shopAddress,
        gstNumber: typeof req.query.gst === 'string' ? req.query.gst : null,
        timezone: booking.timezone, startsAtIso: booking.startsAt, durationMinutes: booking.totalDurationMinutes,
        serviceLines: booking.items.map((it) => ({ name: `Service ${it.sequence + 1}`, pricePaise: it.pricePaise, durationMinutes: it.durationMinutes })),
        totalPricePaise: booking.totalPricePaise, paymentMode: 'INR', paymentStatus: booking.paymentStatus,
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${booking.bookingCode}-receipt.pdf"`);
      res.send(pdf);
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/v1/owner/shops/:shopId/payouts', requireAuth, requireRole('owner'), async (req, res, next) => {
    try {
      const rawShopId = req.params.shopId;
      const shopId = Array.isArray(rawShopId) ? (rawShopId[0] ?? '') : (rawShopId ?? '');

      if (pgPool) {
        const [payRes, refRes] = await Promise.all([
          pgPool.query(`select * from public.payments where shop_id = $1 order by created_at desc`, [shopId]),
          pgPool.query(`select * from public.refunds where shop_id = $1 order by created_at desc`, [shopId]),
        ]);
        const grossCapturedPaise = payRes.rows
          .filter((p) => p.status === 'captured' || p.status === 'refunded')
          .reduce((acc, p) => acc + Number(p.amount_paise), 0);
        const totalRefundedPaise = refRes.rows.reduce((acc, r) => acc + Number(r.amount_paise), 0);
        res.json({
          grossCapturedPaise,
          totalRefundedPaise,
          netPayablePaise: grossCapturedPaise - totalRefundedPaise,
          payments: payRes.rows,
          refunds: refRes.rows,
        });
        return;
      }

      const shopPayments = Array.from(payments.values()).filter((p) => p.shopId === shopId);
      const shopRefunds = refunds.filter((r) => r.shopId === shopId);
      const grossCapturedPaise = shopPayments
        .filter((p) => p.status === 'captured' || p.status === 'refunded')
        .reduce((acc, p) => acc + p.amountPaise, 0);
      const totalRefundedPaise = shopRefunds.reduce((acc, r) => acc + r.amountPaise, 0);
      res.json({
        grossCapturedPaise, totalRefundedPaise,
        netPayablePaise: grossCapturedPaise - totalRefundedPaise,
        payments: shopPayments, refunds: shopRefunds,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/v1/admin/reconciliation', requireAuth, requireRole('admin'), async (_req, res, next) => {
    try {
      if (pgPool) {
        const [pCnt, rCnt, wCnt, issRes] = await Promise.all([
          pgPool.query(`select count(*)::int as cnt from public.payments`),
          pgPool.query(`select count(*)::int as cnt from public.refunds`),
          pgPool.query(`select count(*)::int as cnt from public.webhook_events`),
          pgPool.query(`select id, payment_id as "paymentId", issue_type as "issueType", local_amount_paise as "localAmountPaise", gateway_amount_paise as "gatewayAmountPaise" from public.reconciliation_issues where resolved = false`),
        ]);
        res.json({
          paymentsCount: pCnt.rows[0]?.cnt ?? 0,
          refundsCount: rCnt.rows[0]?.cnt ?? 0,
          webhookEventsProcessed: wCnt.rows[0]?.cnt ?? 0,
          issues: issRes.rows,
        });
        return;
      }

      res.json({
        paymentsCount: payments.size, refundsCount: refunds.length,
        webhookEventsProcessed: processedEventIds.size, issues: reconciliationIssues,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
