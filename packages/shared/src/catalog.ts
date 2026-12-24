import { z } from 'zod';
import { DEFAULT_TIMEZONE } from './constants.js';

export const PAYMENT_MODES = ['pay_at_shop', 'deposit', 'full_prepayment'] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const DEPOSIT_TYPES = ['fixed', 'percentage'] as const;
export type DepositType = (typeof DEPOSIT_TYPES)[number];

export const MULTI_SERVICE_MODES = ['single_staff_sequence', 'split_across_staff'] as const;
export type MultiServiceMode = (typeof MULTI_SERVICE_MODES)[number];

export const WALKIN_PRIORITY_MODES = ['honour_appointments', 'fifo_queue'] as const;
export type WalkinPriorityMode = (typeof WALKIN_PRIORITY_MODES)[number];

export const SHOP_CATEGORIES = ['barber', 'salon', 'spa', 'boutique', 'other'] as const;
export type ShopCategory = (typeof SHOP_CATEGORIES)[number];

export const SHOP_AUDIENCES = ['men', 'women', 'unisex'] as const;
export type ShopAudience = (typeof SHOP_AUDIENCES)[number];

export const WEEKDAY_LABELS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/** Formats integer paise to INR string, e.g. 25000 -> "₹250" or 25050 -> "₹250.50". */
export function formatInrFromPaise(paise: number): string {
  const rupees = paise / 100;
  const hasFraction = paise % 100 !== 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  }).format(rupees);
}

/** Converts rupees input (e.g. 250 or 250.5) to exact integer paise. */
export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

/** Converts a shop name into a URL-safe slug (e.g. "Classic Cuts!" -> "classic-cuts"). */
export function slugifyShopName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

const timeStringSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'Time must be HH:MM');

export const shopHourItemSchema = z
  .object({
    weekday: z.number().int().min(0).max(6),
    opensAt: timeStringSchema,
    closesAt: timeStringSchema,
    isClosed: z.boolean(),
  })
  .refine((row) => row.isClosed || row.opensAt < row.closesAt, {
    message: 'Opening time must be earlier than closing time',
  });

export const shopCreateSchema = z.object({
  name: z.string().trim().min(2, 'Shop name is required').max(120),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers, and hyphens only')
    .min(2)
    .max(60),
  category: z.enum(SHOP_CATEGORIES).default('salon'),
  audience: z.enum(SHOP_AUDIENCES).default('unisex'),
  description: z.string().trim().max(500).default(''),
  phone: z.string().trim().min(8).max(20),
  addressLine: z.string().trim().min(3, 'Address is required').max(200),
  city: z.string().trim().min(2, 'City is required').max(80),
  state: z.string().trim().min(2).max(80).default('Telangana'),
  postalCode: z.string().trim().max(12).default(''),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  timezone: z.string().trim().min(3).default(DEFAULT_TIMEZONE),
  primaryResourceLabel: z.string().trim().min(1).max(40).default('Station'),
  primaryResourceCode: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]*$/)
    .default('chair'),
  initialResourceCount: z.number().int().min(1).max(50).default(2),
  initialStaffCount: z.number().int().min(1).max(50).default(1),
  hours: z.array(shopHourItemSchema).length(7).optional(),
});

export const shopHoursUpdateSchema = z.object({
  hours: z.array(shopHourItemSchema).length(7),
});

export const shopClosureCreateSchema = z
  .object({
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    reason: z.string().trim().max(200).default('Holiday'),
  })
  .refine((val) => new Date(val.startsAt) < new Date(val.endsAt), {
    message: 'Closure start must be before end',
  });

export const resourceTypeCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]*$/, 'Code must start with a letter and use lowercase/underscores'),
  displayLabel: z.string().trim().min(1).max(60),
  isStaff: z.boolean().default(false),
});

export const resourceCreateSchema = z.object({
  resourceTypeId: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  sortOrder: z.number().int().min(0).default(0),
});

export const resourceUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  active: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

export const staffCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  phone: z.string().trim().max(20).default(''),
  email: z.string().trim().email().or(z.literal('')).default(''),
  bio: z.string().trim().max(300).default(''),
  defaultResourceId: z.string().uuid().nullable().optional(),
});

export const staffUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  phone: z.string().trim().max(20).optional(),
  email: z.string().trim().email().or(z.literal('')).optional(),
  bio: z.string().trim().max(300).optional(),
  defaultResourceId: z.string().uuid().nullable().optional(),
  active: z.boolean().optional(),
});

export const serviceStaffAssignmentSchema = z.object({
  staffId: z.string().uuid(),
  priceOverridePaise: z.number().int().min(0).nullable().optional(),
  durationOverrideMinutes: z.number().int().min(5).max(480).nullable().optional(),
});

export const serviceCreateSchema = z.object({
  category: z.string().trim().min(1).max(60).default('General'),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(400).default(''),
  pricePaise: z.number().int().min(0),
  durationMinutes: z.number().int().min(5).max(480),
  bufferAfterMinutes: z.number().int().min(0).max(120).default(0),
  requiredResourceTypeId: z.string().uuid(),
  isCombo: z.boolean().default(false),
  comboServiceIds: z.array(z.string().uuid()).default([]),
  staffAssignments: z.array(serviceStaffAssignmentSchema).default([]),
});

export const serviceUpdateSchema = z.object({
  category: z.string().trim().min(1).max(60).optional(),
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(400).optional(),
  pricePaise: z.number().int().min(0).optional(),
  durationMinutes: z.number().int().min(5).max(480).optional(),
  bufferAfterMinutes: z.number().int().min(0).max(120).optional(),
  requiredResourceTypeId: z.string().uuid().optional(),
  isCombo: z.boolean().optional(),
  comboServiceIds: z.array(z.string().uuid()).optional(),
  active: z.boolean().optional(),
});

export const adminShopReviewSchema = z
  .object({
    action: z.enum(['approve', 'reject', 'request_changes']),
    reason: z.string().trim().max(500).default(''),
  })
  .refine(
    (val) => val.action === 'approve' || val.reason.trim().length >= 5,
    {
      message: 'A clear reason (at least 5 characters) is required when rejecting or requesting changes',
      path: ['reason'],
    },
  );

export type ShopCreateInput = z.infer<typeof shopCreateSchema>;
export type ShopHoursUpdateInput = z.infer<typeof shopHoursUpdateSchema>;
export type ShopClosureCreateInput = z.infer<typeof shopClosureCreateSchema>;
export type ResourceTypeCreateInput = z.infer<typeof resourceTypeCreateSchema>;
export type ResourceCreateInput = z.infer<typeof resourceCreateSchema>;
export type ResourceUpdateInput = z.infer<typeof resourceUpdateSchema>;
export type StaffCreateInput = z.infer<typeof staffCreateSchema>;
export type StaffUpdateInput = z.infer<typeof staffUpdateSchema>;
export type ServiceCreateInput = z.infer<typeof serviceCreateSchema>;
export type ServiceUpdateInput = z.infer<typeof serviceUpdateSchema>;
export type AdminShopReviewInput = z.infer<typeof adminShopReviewSchema>;

