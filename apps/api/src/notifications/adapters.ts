export type ChannelKind = 'email' | 'in_app' | 'web_push' | 'whatsapp_link';

export interface NotificationDispatchMessage {
  id: string;
  channel: ChannelKind;
  recipient: string;
  subject: string;
  body: string;
}

/**
 * Single NotificationChannel interface (Section 10).
 * WhatsApp Cloud API or SMS can be added as new adapters without touching business logic.
 */
export interface NotificationChannel {
  readonly kind: ChannelKind;
  send(message: NotificationDispatchMessage): Promise<{ delivered: boolean; externalId?: string }>;
}

export class InMemoryChannel implements NotificationChannel {
  public readonly sent: NotificationDispatchMessage[] = [];
  public shouldFail = false;

  constructor(public readonly kind: ChannelKind) {}

  async send(message: NotificationDispatchMessage) {
    if (this.shouldFail) {
      throw new Error(`Simulated ${this.kind} delivery failure`);
    }
    this.sent.push(message);
    return { delivered: true, externalId: `${this.kind}_${message.id}` };
  }
}

/** Resend email adapter (Section 10) — activates automatically when RESEND_API_KEY is set. */
export class ResendEmailChannel implements NotificationChannel {
  public readonly kind: ChannelKind = 'email';

  constructor(
    private readonly apiKey: string,
    private readonly fromAddress: string,
  ) {}

  async send(message: NotificationDispatchMessage) {
    const res = (await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.fromAddress,
        to: [message.recipient],
        subject: message.subject,
        text: message.body,
      }),
    })) as unknown as { ok: boolean; status: number; json: () => Promise<{ id?: string }> };
    if (!res.ok) {
      throw new Error(`Resend API error: HTTP ${res.status}`);
    }
    const json = (await res.json()) as { id?: string };
    return { delivered: true, externalId: json.id };
  }
}

