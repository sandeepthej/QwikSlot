import type { SupportedLocale } from '@slotsync/shared';

export type NotificationEventType =
  | 'booking_confirmed'
  | 'payment_received'
  | 'reminder_24h'
  | 'reminder_2h'
  | 'cancelled'
  | 'rescheduled'
  | 'running_late'
  | 'refund_issued'
  | 'owner_new_booking'
  | 'owner_cancellation'
  | 'owner_late_arrival';

export interface RenderedTemplate {
  subject: string;
  body: string;
}

type TemplateMap = Record<NotificationEventType, (vars: Record<string, string>) => RenderedTemplate>;

const en: TemplateMap = {
  booking_confirmed: (v) => ({
    subject: `Booking confirmed (${v.bookingCode})`,
    body: `Your appointment at ${v.shopName} is confirmed for ${v.timeLabel}. Code: ${v.bookingCode}.`,
  }),
  payment_received: (v) => ({
    subject: `Payment received (${v.bookingCode})`,
    body: `We received ${v.amountLabel} for booking ${v.bookingCode} at ${v.shopName}.`,
  }),
  reminder_24h: (v) => ({
    subject: `Reminder: appointment tomorrow at ${v.shopName}`,
    body: `Your visit (${v.bookingCode}) is tomorrow at ${v.timeLabel}.`,
  }),
  reminder_2h: (v) => ({
    subject: `Reminder: appointment in 2 hours`,
    body: `See you soon at ${v.shopName} at ${v.timeLabel} (${v.bookingCode}).`,
  }),
  cancelled: (v) => ({
    subject: `Booking cancelled (${v.bookingCode})`,
    body: `Your booking ${v.bookingCode} at ${v.shopName} has been cancelled. Reason: ${v.reason ?? 'Requested'}.`,
  }),
  rescheduled: (v) => ({
    subject: `Booking rescheduled (${v.bookingCode})`,
    body: `Your booking ${v.bookingCode} moved to ${v.timeLabel} at ${v.shopName}.`,
  }),
  running_late: (v) => ({
    subject: `${v.shopName} is running slightly behind`,
    body: `We expect a short delay of about ${v.delayMinutes ?? '10'} minutes for ${v.bookingCode}.`,
  }),
  refund_issued: (v) => ({
    subject: `Refund issued (${v.bookingCode})`,
    body: `A refund of ${v.amountLabel} has been issued for booking ${v.bookingCode}. Reason: ${v.reason ?? 'Slot unavailable'}.`,
  }),
  owner_new_booking: (v) => ({
    subject: `New booking ${v.bookingCode}`,
    body: `${v.customerName} booked for ${v.timeLabel}.`,
  }),
  owner_cancellation: (v) => ({
    subject: `Cancelled: ${v.bookingCode}`,
    body: `Booking ${v.bookingCode} was cancelled. Reason: ${v.reason ?? 'Customer request'}.`,
  }),
  owner_late_arrival: (v) => ({
    subject: `Late arrival: ${v.bookingCode}`,
    body: `Customer for ${v.bookingCode} is past the grace window.`,
  }),
};

const te: TemplateMap = {
  ...en,
  booking_confirmed: (v) => ({
    subject: `బుకింగ్ నిర్ధారించబడింది (${v.bookingCode})`,
    body: `${v.shopName}లో మీ అపాయింట్‌మెంట్ ${v.timeLabel}కు నిర్ధారించబడింది. కోడ్: ${v.bookingCode}.`,
  }),
  reminder_24h: (v) => ({
    subject: `జ్ఞాపిక: రేపు ${v.shopName}లో అపాయింట్‌మెంట్`,
    body: `మీ బుకింగ్ (${v.bookingCode}) రేపు ${v.timeLabel}కు ఉంది.`,
  }),
  reminder_2h: (v) => ({
    subject: `జ్ఞాపిక: 2 గంటల్లో మీ అపాయింట్‌మెంట్`,
    body: `${v.shopName}లో ${v.timeLabel}కు కలుద్దాం (${v.bookingCode}).`,
  }),
  refund_issued: (v) => ({
    subject: `రిఫండ్ జారీ చేయబడింది (${v.bookingCode})`,
    body: `బుకింగ్ ${v.bookingCode} కోసం ${v.amountLabel} రిఫండ్ జారీ చేయబడింది.`,
  }),
};

const hi: TemplateMap = {
  ...en,
  booking_confirmed: (v) => ({
    subject: `बुकिंग कन्फर्म हो गई (${v.bookingCode})`,
    body: `${v.shopName} में आपकी अपॉइंटमेंट ${v.timeLabel} के लिए कन्फर्म है। कोड: ${v.bookingCode}।`,
  }),
  reminder_24h: (v) => ({
    subject: `रिमाइंडर: कल ${v.shopName} में अपॉइंटमेंट`,
    body: `आपकी बुकिंग (${v.bookingCode}) कल ${v.timeLabel} पर है।`,
  }),
  reminder_2h: (v) => ({
    subject: `रिमाइंडर: 2 घंटे में आपकी अपॉइंटमेंट`,
    body: `${v.shopName} में ${v.timeLabel} पर मिलते हैं (${v.bookingCode})।`,
  }),
  refund_issued: (v) => ({
    subject: `रिफंड जारी किया गया (${v.bookingCode})`,
    body: `बुकिंग ${v.bookingCode} के लिए ${v.amountLabel} का रिफंड जारी किया गया है।`,
  }),
};

const ALL_TEMPLATES: Record<SupportedLocale, TemplateMap> = { en, te, hi };

export function renderNotificationTemplate(
  locale: SupportedLocale,
  eventType: NotificationEventType,
  vars: Record<string, string>,
): RenderedTemplate {
  const map = ALL_TEMPLATES[locale] ?? ALL_TEMPLATES.en;
  return map[eventType](vars);
}

/** Builds a click-to-chat WhatsApp link (v1 WhatsApp channel). */
export function buildWhatsAppClickToChatUrl(phoneE164: string, message: string): string {
  const digits = phoneE164.replace(/[^\d]/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

