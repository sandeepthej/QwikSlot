export const APP_NAME = 'SlotSync';
export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
export const DEFAULT_CURRENCY = 'INR';

export const USER_ROLES = ['customer', 'staff', 'owner', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const SHOP_STATUSES = ['pending', 'approved', 'rejected', 'suspended'] as const;
export type ShopStatus = (typeof SHOP_STATUSES)[number];

/** Derived resource states exposed by DB views (never hardcoded to a single resource kind). */
export const RESOURCE_STATES = [
  'available',
  'booked',
  'occupied',
  'blocked',
  'maintenance',
] as const;
export type ResourceState = (typeof RESOURCE_STATES)[number];

export const SUPPORTED_LOCALES = ['en', 'te', 'hi'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const LOCALE_LABELS: Record<SupportedLocale, string> = {
  en: 'English',
  te: 'తెలుగు',
  hi: 'हिन्दी',
};

/** Default landing route after sign-in for each role. */
export const ROLE_HOME_PATH: Record<UserRole, string> = {
  customer: '/account',
  staff: '/dashboard',
  owner: '/dashboard',
  admin: '/admin',
};

/** Allowed route prefixes per role. Public routes (/, /s/*, /login) are open to all. */
export const ROLE_ALLOWED_PREFIXES: Record<UserRole, readonly string[]> = {
  customer: ['/account'],
  staff: ['/dashboard'],
  owner: ['/dashboard'],
  admin: ['/admin'],
};

export function canRoleAccessPath(role: UserRole, pathname: string): boolean {
  const prefixes = ROLE_ALLOWED_PREFIXES[role];
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

