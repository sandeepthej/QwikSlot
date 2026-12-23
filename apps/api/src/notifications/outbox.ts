import { randomUUID } from 'node:crypto';
import type { SupportedLocale } from '@slotsync/shared';
import type { ChannelKind, NotificationChannel } from './adapters.js';
import {
  renderNotificationTemplate,
  type NotificationEventType,
} from './templates.js';

export interface OutboxEntry {
  id: string;
  shopId: string | null;
  bookingId: string | null;
  channel: ChannelKind;
  eventType: NotificationEventType;
  locale: SupportedLocale;
  recipient: string;
  vars: Record<string, string>;
  status: 'pending' | 'sent' | 'failed';
  attempts: number;
  sendAt: string;
  nextRetryAt: string | null;
  sentAt: string | null;
  lastError: string | null;
}

export class NotificationOutbox {
  public readonly entries: OutboxEntry[] = [];
  private readonly channels: Map<ChannelKind, NotificationChannel>;

  constructor(channels: NotificationChannel[]) {
    this.channels = new Map(channels.map((c) => [c.kind, c]));
  }

  enqueue(input: {
    shopId: string | null;
    bookingId: string | null;
    channel: ChannelKind;
    eventType: NotificationEventType;
    locale?: SupportedLocale;
    recipient: string;
    vars: Record<string, string>;
    sendAtIso?: string;
  }): OutboxEntry {
    const entry: OutboxEntry = {
      id: randomUUID(),
      shopId: input.shopId,
      bookingId: input.bookingId,
      channel: input.channel,
      eventType: input.eventType,
      locale: input.locale ?? 'en',
      recipient: input.recipient,
      vars: input.vars,
      status: 'pending',
      attempts: 0,
      sendAt: input.sendAtIso ?? new Date().toISOString(),
      nextRetryAt: null,
      sentAt: null,
      lastError: null,
    };
    this.entries.push(entry);
    return entry;
  }

  /** Schedules 24-hour and 2-hour appointment reminders (Section 10 & Phase 5 criterion). */
  enqueueBookingReminders(input: {
    shopId: string;
    bookingId: string;
    bookingCode: string;
    shopName: string;
    timeLabel: string;
    startsAtIso: string;
    recipient: string;
    channel?: ChannelKind;
    locale?: SupportedLocale;
    nowIso?: string;
  }): OutboxEntry[] {
    const startMs = Date.parse(input.startsAtIso);
    const nowMs = Date.parse(input.nowIso ?? new Date().toISOString());
    const channel = input.channel ?? 'email';
    const created: OutboxEntry[] = [];

    for (const [eventType, offsetHours] of [
      ['reminder_24h', 24],
      ['reminder_2h', 2],
    ] as const) {
      const sendAtMs = startMs - offsetHours * 3_600_000;
      if (sendAtMs <= nowMs) continue;
      created.push(
        this.enqueue({
          shopId: input.shopId,
          bookingId: input.bookingId,
          channel,
          eventType,
          locale: input.locale,
          recipient: input.recipient,
          vars: {
            bookingCode: input.bookingCode,
            shopName: input.shopName,
            timeLabel: input.timeLabel,
          },
          sendAtIso: new Date(sendAtMs).toISOString(),
        }),
      );
    }
    return created;
  }

  /**
   * Processes due outbox entries with exponential backoff retries.
   * A failed notification send never throws or fails a booking.
   */
  async processDue(nowIso = new Date().toISOString(), maxAttempts = 5): Promise<{
    sent: number;
    retried: number;
    failed: number;
  }> {
    const nowMs = Date.parse(nowIso);
    let sent = 0;
    let retried = 0;
    let failed = 0;

    for (const entry of this.entries) {
      if (entry.status !== 'pending') continue;
      if (Date.parse(entry.sendAt) > nowMs) continue;
      if (entry.nextRetryAt && Date.parse(entry.nextRetryAt) > nowMs) continue;

      const adapter = this.channels.get(entry.channel);
      if (!adapter) {
        entry.status = 'failed';
        entry.lastError = `No adapter registered for ${entry.channel}`;
        failed++;
        continue;
      }

      const rendered = renderNotificationTemplate(entry.locale, entry.eventType, entry.vars);
      entry.attempts++;
      try {
        await adapter.send({
          id: entry.id,
          channel: entry.channel,
          recipient: entry.recipient,
          subject: rendered.subject,
          body: rendered.body,
        });
        entry.status = 'sent';
        entry.sentAt = nowIso;
        entry.lastError = null;
        sent++;
      } catch (err) {
        entry.lastError = err instanceof Error ? err.message : 'Delivery error';
        if (entry.attempts >= maxAttempts) {
          entry.status = 'failed';
          failed++;
        } else {
          // Exponential backoff: 2^(attempts-1) minutes (1m, 2m, 4m, 8m...)
          const delayMs = Math.pow(2, entry.attempts - 1) * 60_000;
          entry.nextRetryAt = new Date(nowMs + delayMs).toISOString();
          retried++;
        }
      }
    }

    return { sent, retried, failed };
  }
}

