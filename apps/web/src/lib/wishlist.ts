export interface WishlistShop {
  id: string;
  slug: string;
  name: string;
  category: string;
  audience?: string;
  city: string;
  address_line?: string;
  min_price_paise?: number | null;
}

const STORAGE_KEY = 'slotsync_wishlist_shops_v1';
const CHANGE_EVENT = 'slotsync-wishlist-change';

export function readWishlist(): WishlistShop[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WishlistShop[]) : [];
  } catch {
    return [];
  }
}

export function writeWishlist(items: WishlistShop[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
  } catch {
    // ignore storage quota errors
  }
}

export function toggleWishlistShop(shop: WishlistShop): WishlistShop[] {
  const current = readWishlist();
  const exists = current.some((item) => item.id === shop.id);
  const next = exists
    ? current.filter((item) => item.id !== shop.id)
    : [shop, ...current];
  writeWishlist(next);
  return next;
}

export function subscribeWishlist(callback: (items: WishlistShop[]) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => callback(readWishlist());
  window.addEventListener(CHANGE_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(CHANGE_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}
