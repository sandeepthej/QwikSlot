import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export interface RazorpayOrderResult {
  orderId: string;
  amountPaise: number;
  currency: 'INR';
}

export interface RazorpayRefundResult {
  refundId: string;
  paymentId: string;
  amountPaise: number;
  status: 'pending' | 'processed';
}

export interface PaymentGateway {
  createOrder(input: {
    amountPaise: number;
    receipt: string;
    notes?: Record<string, string>;
  }): Promise<RazorpayOrderResult>;

  issueRefund(input: {
    paymentId: string;
    amountPaise: number;
    reason: string;
  }): Promise<RazorpayRefundResult>;
}

/** Verifies Razorpay Checkout payment signature (`order_id|payment_id` HMAC-SHA256). */
export function verifyPaymentSignature(
  orderId: string,
  paymentId: string,
  providedSignature: string,
  keySecret: string,
): boolean {
  if (!orderId || !paymentId || !providedSignature || !keySecret) return false;
  const expected = createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  const a = Buffer.from(providedSignature, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Verifies Razorpay webhook HMAC-SHA256 signature against the RAW request body buffer. */
export function verifyWebhookSignature(
  rawBody: Buffer,
  providedSignature: string,
  webhookSecret: string,
): boolean {
  if (!providedSignature || !webhookSecret) return false;
  const expected = createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  const a = Buffer.from(providedSignature, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Computes payable amount in integer paise strictly from DB shop policy (never client input). */
export function computePayableAmountPaise(input: {
  totalPricePaise: number;
  paymentMode: 'pay_at_shop' | 'deposit' | 'full_prepayment';
  depositType?: 'fixed' | 'percentage' | null;
  depositValue?: number | null;
}): { amountPaise: number; kind: 'deposit' | 'full' | null } {
  if (input.paymentMode === 'pay_at_shop') {
    return { amountPaise: 0, kind: null };
  }
  if (input.paymentMode === 'full_prepayment') {
    return { amountPaise: input.totalPricePaise, kind: 'full' };
  }
  if (input.depositType === 'percentage' && typeof input.depositValue === 'number') {
    const clampedPct = Math.max(1, Math.min(100, input.depositValue));
    const amount = Math.round((input.totalPricePaise * clampedPct) / 100);
    return { amountPaise: Math.max(100, amount), kind: 'deposit' };
  }
  const fixed = typeof input.depositValue === 'number' && input.depositValue > 0
    ? Math.min(input.totalPricePaise, input.depositValue)
    : Math.round(input.totalPricePaise * 0.2);
  return { amountPaise: Math.max(100, fixed), kind: 'deposit' };
}

/** Test-mode / development gateway adapter honoring the PaymentGateway interface. */
export class TestModeRazorpayGateway implements PaymentGateway {
  public readonly issuedRefunds: RazorpayRefundResult[] = [];

  async createOrder(input: {
    amountPaise: number;
    receipt: string;
  }): Promise<RazorpayOrderResult> {
    return {
      orderId: `order_${randomBytes(6).toString('hex')}`,
      amountPaise: input.amountPaise,
      currency: 'INR',
    };
  }

  async issueRefund(input: {
    paymentId: string;
    amountPaise: number;
    reason: string;
  }): Promise<RazorpayRefundResult> {
    const refund: RazorpayRefundResult = {
      refundId: `rfnd_${randomBytes(6).toString('hex')}`,
      paymentId: input.paymentId,
      amountPaise: input.amountPaise,
      status: 'processed',
    };
    this.issuedRefunds.push(refund);
    return refund;
  }
}

/** Live Razorpay REST API adapter (supports both rzp_test_* and rzp_live_* keys). */
export class LiveRazorpayGateway implements PaymentGateway {
  constructor(
    private readonly keyId: string,
    private readonly keySecret: string,
  ) {}

  private authHeader(): string {
    return `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64')}`;
  }

  async createOrder(input: {
    amountPaise: number;
    receipt: string;
    notes?: Record<string, string>;
  }): Promise<RazorpayOrderResult> {
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: this.authHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: input.amountPaise,
        currency: 'INR',
        receipt: input.receipt.slice(0, 40),
        notes: input.notes ?? {},
      }),
    });

    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`Razorpay createOrder failed (${res.status}): ${detail}`);
    }

    const json = (await res.json()) as { id: string; amount: number; currency: 'INR' };
    return {
      orderId: json.id,
      amountPaise: json.amount,
      currency: 'INR',
    };
  }

  async issueRefund(input: {
    paymentId: string;
    amountPaise: number;
    reason: string;
  }): Promise<RazorpayRefundResult> {
    const res = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(input.paymentId)}/refund`,
      {
        method: 'POST',
        headers: {
          Authorization: this.authHeader(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: input.amountPaise,
          notes: { reason: input.reason.slice(0, 200) },
        }),
      },
    );

    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`Razorpay issueRefund failed (${res.status}): ${detail}`);
    }

    const json = (await res.json()) as { id: string; status?: string };
    return {
      refundId: json.id,
      paymentId: input.paymentId,
      amountPaise: input.amountPaise,
      status: json.status === 'processed' ? 'processed' : 'pending',
    };
  }
}

