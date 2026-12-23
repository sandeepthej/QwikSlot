import { describe, expect, it } from 'vitest';
import {
  adminShopReviewSchema,
  formatInrFromPaise,
  rupeesToPaise,
  serviceCreateSchema,
  shopCreateSchema,
  slugifyShopName,
} from './index.js';

describe('@slotsync/shared catalog helpers & schemas', () => {
  it('formats integer paise to INR cleanly', () => {
    expect(formatInrFromPaise(25000)).toBe('₹250');
    expect(formatInrFromPaise(135050)).toBe('₹1,350.50');
    expect(rupeesToPaise(249.5)).toBe(24950);
  });

  it('slugifies shop names predictably', () => {
    expect(slugifyShopName('Classic Cuts & Shave!')).toBe('classic-cuts-shave');
  });

  it('validates shop onboarding payload with generic resource types', () => {
    const ok = shopCreateSchema.safeParse({
      name: 'Velvet Boutique',
      slug: 'velvet-boutique',
      category: 'boutique',
      phone: '+919000000099',
      addressLine: 'Gachibowli',
      city: 'Hyderabad',
      primaryResourceCode: 'fitting_room',
      primaryResourceLabel: 'Fitting Room',
      initialResourceCount: 3,
      initialStaffCount: 2,
    });
    expect(ok.success).toBe(true);
  });

  it('rejects service price with non-integer paise', () => {
    const bad = serviceCreateSchema.safeParse({
      category: 'Hair',
      name: 'Cut',
      pricePaise: 250.5,
      durationMinutes: 20,
      requiredResourceTypeId: '20000000-0000-4000-8000-000000000002',
    });
    expect(bad.success).toBe(false);
  });

  it('requires a reason when admin rejects or requests changes', () => {
    expect(adminShopReviewSchema.safeParse({ action: 'approve', reason: '' }).success).toBe(true);
    expect(adminShopReviewSchema.safeParse({ action: 'reject', reason: '' }).success).toBe(false);
    expect(
      adminShopReviewSchema.safeParse({
        action: 'reject',
        reason: 'Missing clear shopfront address details',
      }).success,
    ).toBe(true);
  });
});

