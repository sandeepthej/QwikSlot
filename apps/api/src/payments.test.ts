import { createHmac } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import type { AuthVerifier } from './lib/supabase.js';
import { createLogger } from './logger.js';
import { InMemoryChannel } from './notifications/adapters.js';
import { NotificationOutbox } from './notifications/outbox.js';
import { renderNotificationTemplate } from './notifications/templates.js';
import { MockOtpProvider } from './providers/otp.js';
import { TestModeRazorpayGateway } from './providers/razorpay.js';
import {
  createInMemoryBookingService,
  type SchedulableShopSnapshot,
} from './repositories/bookings.js';

const SECRET = 'test-secret-for-phase-5-payments-12345';
const WEBHOOK_SECRET = 'rzp-test-webhook-secret-123';
const SHOP_ID = 'shop-pay';

function makeShop(): SchedulableShopSnapshot {
  return {
    id: SHOP_ID,
    slug: 'glow-salon-hyd',
    name: 'Glow Salon & Spa',
    category: 'salon',
    addressLine: 'Jubilee Hills',
    city: 'Hyderabad',
    state: 'Telangana',
    status: 'approved',
    holdMinutes: 8,
    cancellationWindowMinutes: 120,
    paymentMode: 'deposit',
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
    resources: [
      { id: 'r-sf', shopId: SHOP_ID, resourceTypeId: 'rt-staff', name: 'Meera', active: true },
      { id: 'r-st', shopId: SHOP_ID, resourceTypeId: 'rt-station', name: 'Station 1', active: true },
    ],
    staff: [
      {
        id: 'st-1',
        resourceId: 'r-sf',
        defaultResourceId: 'r-st',
        name: 'Meera',
        active: true,
        hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startsAt: '09:00', endsAt: '21:00', isOff: false })),
        breaks: [],
        timeOff: [],
      },
    ],
    services: [
      {
        id: 'svc-style',
        name: 'Haircut & Blowdry',
        pricePaise: 60000,
        durationMinutes: 30,
        bufferAfterMinutes: 0,
        requiredResourceTypeId: 'rt-station',
        eligibleStaff: [{ staffId: 'st-1' }],
      },
    ],
    resourceBlocks: [],
    capacityRules: [],
  };
}

function signWebhook(bodyObj: Record<string, unknown>): { raw: string; sig: string } {
  const raw = JSON.stringify(bodyObj);
  const sig = createHmac('sha256', WEBHOOK_SECRET).update(raw).digest('hex');
  return { raw, sig };
}

function makeHarness() {
  const bookingService = createInMemoryBookingService([makeShop()], SECRET);
  const gateway = new TestModeRazorpayGateway();
  const email = new InMemoryChannel('email');
  const outbox = new NotificationOutbox([email]);
  const config = loadConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'error',
    MANAGE_LINK_SECRET: SECRET,
    RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
  });
  const authVerifier: AuthVerifier = {
    async verifyToken(t) {
      if (t === 'owner') return { id: 'o1', email: 'o@l', phone: null, role: 'owner', fullName: 'Priya' };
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
    paymentGateway: gateway,
    outbox,
  });
  return { app, bookingService, gateway, email, outbox };
}

describe('Phase 5 Payments, Webhooks, Refunds, PDF Receipts & Outbox Reminders', () => {
  it('replaying one verified webhook twice confirms the booking ONCE, queues 24h & 2h reminders, and generates a PDF receipt', async () => {
    const { app, email, outbox } = makeHarness();
    const startsAt = new Date(Date.now() + 48 * 3_600_000).toISOString().slice(0, 11) + '06:00:00.000Z';

    const hold = await request(app).post('/api/v1/bookings/hold').send({
      shopSlug: 'glow-salon-hyd',
      serviceIds: ['svc-style'],
      staffId: 'any',
      startsAt,
      customerName: 'Aarav',
      customerPhone: '9876543210',
      consentAccepted: true,
    });
    expect(hold.status).toBe(201);
    const bookingId = hold.body.booking.id as string;
    const bookingCode = hold.body.booking.bookingCode as string;
    const token = hold.body.manageToken as string;

    const orderRes = await request(app).post('/api/v1/payments/orders').send({
      bookingId,
      shopId: SHOP_ID,
      paymentMode: 'deposit',
      depositType: 'percentage',
      depositValue: 25,
    });
    expect(orderRes.status).toBe(201);
    expect(orderRes.body.order.amountPaise).toBe(15000); // 25% of ₹600
    const orderId = orderRes.body.order.orderId as string;

    const payload = {
      event: 'payment.captured',
      event_id: 'evt_capture_once_1',
      payload: { payment: { entity: { id: 'pay_1', order_id: orderId } } },
    };
    const { raw, sig } = signWebhook(payload);

    // Invalid signature rejected!
    const badSig = await request(app)
      .post('/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', 'bad-sig')
      .send(raw);
    expect(badSig.status).toBe(401);

    // First delivery confirms booking & queues payment_received + 24h + 2h reminders!
    const first = await request(app)
      .post('/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', sig)
      .send(raw);
    expect(first.status).toBe(200);
    expect(first.body.outcome).toBe('confirmed');
    expect(first.body.whatsappUrl).toContain('https://wa.me/');

    // Replay MUST be ignored idempotently!
    const replay = await request(app)
      .post('/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', sig)
      .send(raw);
    expect(replay.status).toBe(200);
    expect(replay.body.duplicate).toBe(true);

    // Verify 24h and 2h reminders are scheduled in outbox (only 1 set, not duplicated!).
    const reminders = outbox.entries.filter((e) => e.eventType === 'reminder_24h' || e.eventType === 'reminder_2h');
    expect(reminders).toHaveLength(2);

    // Deliver immediate payment email; retry backoff works when channel fails transiently.
    email.shouldFail = true;
    const failedPass = await outbox.processDue(new Date().toISOString());
    expect(failedPass.retried).toBe(1);
    email.shouldFail = false;
    const okPass = await outbox.processDue(new Date(Date.now() + 5 * 60_000).toISOString());
    expect(okPass.sent).toBe(1);

    // Downloadable PDF receipt starts with %PDF-
    const pdfRes = await request(app)
      .get(`/api/v1/bookings/manage/${bookingCode}/receipt.pdf?t=${encodeURIComponent(token)}&gst=36ABCDE1234F1Z5`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect((pdfRes.body as Buffer).toString('utf8')).toContain('%PDF-1.4');

    // Payout report matches captured ledger!
    const payout = await request(app)
      .get(`/api/v1/owner/shops/${SHOP_ID}/payouts`)
      .set('Authorization', 'Bearer owner');
    expect(payout.status).toBe(200);
    expect(payout.body.grossCapturedPaise).toBe(15000);
    expect(payout.body.netPayablePaise).toBe(15000);
  });

  it('auto-refunds a payment arriving after hold expiry when the slot is gone and renders en/te/hi templates', async () => {
    const { app, gateway, outbox } = makeHarness();
    const startsAt = new Date(Date.now() + 48 * 3_600_000).toISOString().slice(0, 11) + '07:00:00.000Z';

    const hold = await request(app).post('/api/v1/bookings/hold').send({
      shopSlug: 'glow-salon-hyd',
      serviceIds: ['svc-style'],
      staffId: 'any',
      startsAt,
      customerName: 'Late Payer',
      customerPhone: '9876543211',
      consentAccepted: true,
    });
    const bookingId = hold.body.booking.id as string;

    const orderRes = await request(app).post('/api/v1/payments/orders').send({
      bookingId,
      shopId: SHOP_ID,
      paymentMode: 'full_prepayment',
    });
    const orderId = orderRes.body.order.orderId as string;

    // Simulate webhook arriving 15 minutes AFTER hold (past 8-min hold expiry!)
    const lateNow = new Date(Date.now() + 15 * 60_000).toISOString();
    const payload = {
      event: 'payment.captured',
      event_id: 'evt_late_capture_1',
      nowIso: lateNow,
      payload: { payment: { entity: { id: 'pay_late', order_id: orderId } } },
    };
    const { raw, sig } = signWebhook(payload);

    const res = await request(app)
      .post('/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', sig)
      .send(raw);
    expect(res.status).toBe(200);
    expect(res.body.outcome).toBe('auto_refunded');
    expect(gateway.issuedRefunds).toHaveLength(1);
    expect(gateway.issuedRefunds[0]!.amountPaise).toBe(60000);
    expect(outbox.entries.some((e) => e.eventType === 'refund_issued')).toBe(true);

    // Templates exist in English, Telugu, and Hindi.
    expect(renderNotificationTemplate('en', 'refund_issued', { bookingCode: 'SS-1', amountLabel: '₹600' }).subject).toContain('Refund');
    expect(renderNotificationTemplate('te', 'refund_issued', { bookingCode: 'SS-1', amountLabel: '₹600' }).subject).toContain('రిఫండ్');
    expect(renderNotificationTemplate('hi', 'refund_issued', { bookingCode: 'SS-1', amountLabel: '₹600' }).subject).toContain('रिफंड');
  });
});

