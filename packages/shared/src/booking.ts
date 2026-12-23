import { z } from 'zod';
import { indianPhoneSchema } from './schemas.js';

export const BOOKING_SOURCES = ['online', 'walkin', 'owner'] as const;
export type BookingSource = (typeof BOOKING_SOURCES)[number];

export const BOOKING_STATUSES = [
  'held',
  'confirmed',
  'checked_in',
  'in_service',
  'completed',
  'cancelled',
  'no_show',
  'expired',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const PAYMENT_STATUSES = [
  'unpaid',
  'pending',
  'paid',
  'partially_refunded',
  'refunded',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const slotSearchSchema = z.object({
  serviceIds: z.array(z.string().min(1)).min(1, 'Select at least one service'),
  staffId: z.string().min(1).default('any'),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
});

export const bookingHoldSchema = z.object({
  shopSlug: z.string().trim().min(1),
  serviceIds: z.array(z.string().min(1)).min(1),
  staffId: z.string().min(1).default('any'),
  startsAt: z.string().datetime({ offset: true }),
  customerName: z.string().trim().min(1, 'Enter your name').max(120),
  customerPhone: indianPhoneSchema,
  consentAccepted: z.literal(true, {
    errorMap: () => ({ message: 'Please accept the privacy notice to continue' }),
  }),
  notes: z.string().trim().max(300).default(''),
});

export const bookingConfirmSchema = z.object({
  otpVerified: z.boolean().default(true),
});

export const bookingCancelSchema = z.object({
  reason: z.string().trim().min(1, 'Please share a reason').max(300),
});

export const bookingRescheduleSchema = z.object({
  startsAt: z.string().datetime({ offset: true }),
});

/** Formats a UTC timestamp for human display in the shop's IANA timezone. */
export function formatInShopTimezone(isoUtc: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(isoUtc));
}

/** Builds a downloadable iCalendar (.ics) string for a confirmed booking. */
export function buildBookingIcs(input: {
  bookingCode: string;
  shopName: string;
  address: string;
  serviceSummary: string;
  startsAtIso: string;
  endsAtIso: string;
}): string {
  const fmt = (iso: string) =>
    new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SlotSync//Appointments//EN',
    'BEGIN:VEVENT',
    `UID:${input.bookingCode}@slotsync`,
    `DTSTAMP:${fmt(new Date().toISOString())}`,
    `DTSTART:${fmt(input.startsAtIso)}`,
    `DTEND:${fmt(input.endsAtIso)}`,
    `SUMMARY:${input.shopName} — ${input.serviceSummary}`,
    `DESCRIPTION:Booking code ${input.bookingCode}`,
    `LOCATION:${input.address}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export type SlotSearchInput = z.infer<typeof slotSearchSchema>;
export type BookingHoldInput = z.infer<typeof bookingHoldSchema>;
export type BookingCancelInput = z.infer<typeof bookingCancelSchema>;
export type BookingRescheduleInput = z.infer<typeof bookingRescheduleSchema>;

