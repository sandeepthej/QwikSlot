import { describe, expect, it } from 'vitest';
import {
  canRoleAccessPath,
  dictionaries,
  indianPhoneSchema,
  normalizeIndianPhone,
  otpVerifySchema,
  userRoleSchema,
} from './index.js';

describe('@slotsync/shared', () => {
  it('normalizes valid Indian mobile numbers to E.164', () => {
    expect(normalizeIndianPhone('9876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('98765 43210')).toBe('+919876543210');
    expect(normalizeIndianPhone('+91 98765-43210')).toBe('+919876543210');
    expect(normalizeIndianPhone('919876543210')).toBe('+919876543210');
  });

  it('rejects invalid mobile numbers', () => {
    expect(normalizeIndianPhone('1234567890')).toBeNull();
    expect(normalizeIndianPhone('98765')).toBeNull();
    const parsed = indianPhoneSchema.safeParse('5551234567');
    expect(parsed.success).toBe(false);
  });

  it('validates OTP verification payloads', () => {
    const ok = otpVerifySchema.safeParse({
      phone: '9876543210',
      code: '123456',
      fullName: 'Aarav',
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.phone).toBe('+919876543210');
    }

    expect(otpVerifySchema.safeParse({ phone: '9876543210', code: '12' }).success).toBe(false);
  });

  it('validates role access boundaries', () => {
    expect(userRoleSchema.parse('owner')).toBe('owner');
    expect(canRoleAccessPath('customer', '/account')).toBe(true);
    expect(canRoleAccessPath('customer', '/dashboard')).toBe(false);
    expect(canRoleAccessPath('customer', '/admin')).toBe(false);
    expect(canRoleAccessPath('owner', '/dashboard')).toBe(true);
    expect(canRoleAccessPath('owner', '/admin')).toBe(false);
    expect(canRoleAccessPath('staff', '/dashboard/queue')).toBe(true);
    expect(canRoleAccessPath('admin', '/admin')).toBe(true);
    expect(canRoleAccessPath('admin', '/dashboard')).toBe(false);
  });

  it('keeps top-level i18n dictionary keys in parity across en, te, hi', () => {
    const enKeys = Object.keys(dictionaries.en).sort();
    expect(Object.keys(dictionaries.te).sort()).toEqual(enKeys);
    expect(Object.keys(dictionaries.hi).sort()).toEqual(enKeys);
  });
});

