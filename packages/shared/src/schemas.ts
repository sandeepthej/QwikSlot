import { z } from 'zod';
import { SHOP_STATUSES, SUPPORTED_LOCALES, USER_ROLES } from './constants.js';

export const userRoleSchema = z.enum(USER_ROLES);
export const shopStatusSchema = z.enum(SHOP_STATUSES);
export const localeSchema = z.enum(SUPPORTED_LOCALES);

/**
 * Normalizes an Indian mobile number to E.164 (`+91XXXXXXXXXX`).
 * Accepts `9876543210`, `+919876543210`, `919876543210`, with optional spaces/dashes.
 */
export function normalizeIndianPhone(raw: string): string | null {
  const digits = raw.replace(/[\s\-()]/g, '');
  if (/^\+91[6-9]\d{9}$/.test(digits)) {
    return digits;
  }
  if (/^91[6-9]\d{9}$/.test(digits)) {
    return `+${digits}`;
  }
  if (/^[6-9]\d{9}$/.test(digits)) {
    return `+91${digits}`;
  }
  return null;
}

export const indianPhoneSchema = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const normalized = normalizeIndianPhone(value);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Enter a valid 10-digit Indian mobile number',
      });
      return z.NEVER;
    }
    return normalized;
  });

export const emailLoginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const otpRequestSchema = z.object({
  phone: indianPhoneSchema,
});

export const otpVerifySchema = z.object({
  phone: indianPhoneSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
  fullName: z.string().trim().min(1).max(120).optional(),
});

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
  requestId: z.string().optional(),
});

export type EmailLoginInput = z.infer<typeof emailLoginSchema>;
export type OtpRequestInput = z.infer<typeof otpRequestSchema>;
export type OtpVerifyInput = z.infer<typeof otpVerifySchema>;
export type ApiErrorResponse = z.infer<typeof apiErrorSchema>;

