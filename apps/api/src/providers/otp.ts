/**
 * Pluggable OTP provider boundary (Section 1).
 * - Development fallback: MockOtpProvider (fixed code, only when no SMS provider keys are set).
 * - Production India SMS: Msg91OtpProvider (MSG91_AUTH_KEY + MSG91_TEMPLATE_ID).
 * - Production global SMS/WhatsApp: TwilioVerifyOtpProvider (TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_VERIFY_SERVICE_SID).
 */
export interface OtpSendResult {
  sent: boolean;
  expiresAt: string;
  provider: string;
}

export interface OtpVerifyResult {
  valid: boolean;
  reason?: 'NOT_FOUND' | 'EXPIRED' | 'INVALID_CODE';
}

export interface OtpProvider {
  readonly name: string;
  sendOtp(phone: string): Promise<OtpSendResult>;
  verifyOtp(phone: string, code: string): Promise<OtpVerifyResult>;
}

interface PendingOtp {
  code: string;
  expiresAtMs: number;
}

export class MockOtpProvider implements OtpProvider {
  public readonly name = 'mock';
  private readonly store = new Map<string, PendingOtp>();

  constructor(
    private readonly fixedCode: string,
    private readonly ttlSeconds: number,
  ) {}

  async sendOtp(phone: string): Promise<OtpSendResult> {
    const expiresAtMs = Date.now() + this.ttlSeconds * 1000;
    this.store.set(phone, { code: this.fixedCode, expiresAtMs });
    return {
      sent: true,
      expiresAt: new Date(expiresAtMs).toISOString(),
      provider: this.name,
    };
  }

  async verifyOtp(phone: string, code: string): Promise<OtpVerifyResult> {
    const entry = this.store.get(phone);
    if (!entry) {
      return { valid: false, reason: 'NOT_FOUND' };
    }
    if (Date.now() > entry.expiresAtMs) {
      this.store.delete(phone);
      return { valid: false, reason: 'EXPIRED' };
    }
    if (entry.code !== code) {
      return { valid: false, reason: 'INVALID_CODE' };
    }
    this.store.delete(phone);
    return { valid: true };
  }
}

/**
 * Real SMS OTP delivery & verification via MSG91 (https://msg91.com — optimized for India DLT).
 * Expects E.164 phone (e.g. +919876543210); strips leading '+' for MSG91 API.
 */
export class Msg91OtpProvider implements OtpProvider {
  public readonly name = 'msg91';

  constructor(
    private readonly authKey: string,
    private readonly templateId: string,
    private readonly ttlSeconds: number,
  ) {}

  async sendOtp(phone: string): Promise<OtpSendResult> {
    const mobile = phone.replace(/\D/g, '');
    const expiryMinutes = Math.max(1, Math.ceil(this.ttlSeconds / 60));
    const url = `https://control.msg91.com/api/v5/otp?template_id=${encodeURIComponent(
      this.templateId,
    )}&mobile=${encodeURIComponent(mobile)}&otp_length=6&otp_expiry=${expiryMinutes}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        authkey: this.authKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });

    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`MSG91 send OTP failed (${res.status}): ${detail}`);
    }

    return {
      sent: true,
      expiresAt: new Date(Date.now() + this.ttlSeconds * 1000).toISOString(),
      provider: this.name,
    };
  }

  async verifyOtp(phone: string, code: string): Promise<OtpVerifyResult> {
    const mobile = phone.replace(/\D/g, '');
    const url = `https://control.msg91.com/api/v5/otp/verify?otp=${encodeURIComponent(
      code,
    )}&mobile=${encodeURIComponent(mobile)}`;

    const res = await fetch(url, {
      method: 'GET',
      headers: { authkey: this.authKey },
    });

    const json = (await res.json().catch(() => ({}))) as { type?: string; message?: string };
    if (res.ok && json.type === 'success') {
      return { valid: true };
    }
    const msg = String(json.message ?? '').toLowerCase();
    if (msg.includes('expired')) return { valid: false, reason: 'EXPIRED' };
    if (msg.includes('not found') || msg.includes('no otp')) {
      return { valid: false, reason: 'NOT_FOUND' };
    }
    return { valid: false, reason: 'INVALID_CODE' };
  }
}

/**
 * Real SMS OTP delivery & verification via Twilio Verify API.
 * Expects E.164 phone (e.g. +919876543210).
 */
export class TwilioVerifyOtpProvider implements OtpProvider {
  public readonly name = 'twilio';

  constructor(
    private readonly accountSid: string,
    private readonly authToken: string,
    private readonly verifyServiceSid: string,
    private readonly ttlSeconds: number,
  ) {}

  private authHeader(): string {
    return `Basic ${Buffer.from(`${this.accountSid}:${this.authToken}`).toString('base64')}`;
  }

  async sendOtp(phone: string): Promise<OtpSendResult> {
    const url = `https://verify.twilio.com/v2/Services/${encodeURIComponent(
      this.verifyServiceSid,
    )}/Verifications`;
    const body = new URLSearchParams({ To: phone, Channel: 'sms' });

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: this.authHeader(),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`Twilio Verify send OTP failed (${res.status}): ${detail}`);
    }

    return {
      sent: true,
      expiresAt: new Date(Date.now() + this.ttlSeconds * 1000).toISOString(),
      provider: this.name,
    };
  }

  async verifyOtp(phone: string, code: string): Promise<OtpVerifyResult> {
    const url = `https://verify.twilio.com/v2/Services/${encodeURIComponent(
      this.verifyServiceSid,
    )}/VerificationCheck`;
    const body = new URLSearchParams({ To: phone, Code: code });

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: this.authHeader(),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    if (res.status === 404) {
      return { valid: false, reason: 'EXPIRED' };
    }
    const json = (await res.json().catch(() => ({}))) as { status?: string };
    if (res.ok && json.status === 'approved') {
      return { valid: true };
    }
    return { valid: false, reason: 'INVALID_CODE' };
  }
}
