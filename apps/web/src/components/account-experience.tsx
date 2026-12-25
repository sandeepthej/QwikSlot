'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Heart,
  LogOut,
  MapPin,
  Moon,
  Scissors,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  LOCALE_LABELS,
  SUPPORTED_LOCALES,
  formatInrFromPaise,
  type SupportedLocale,
} from '@slotsync/shared';
import { NearbyShopsExplorer } from '@/components/nearby-shops-explorer';
import { useAppContext } from '@/components/providers';
import { EmptyState } from '@/components/ui/feedback';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { PUBLIC_API_URL, isSupabaseEnvConfigured } from '@/lib/utils';
import {
  readWishlist,
  subscribeWishlist,
  toggleWishlistShop,
  type WishlistShop,
} from '@/lib/wishlist';

export interface AccountBookingItem {
  id: string;
  booking_code: string;
  status: string;
  starts_at: string;
  total_price_paise: number;
  shopName: string;
  shopSlug: string;
}

interface RecommendedShop {
  id: string;
  slug: string;
  name: string;
  category: string;
  audience?: string;
  city: string;
  min_price_paise?: number | null;
}

interface AccountExperienceProps {
  userName: string;
  userEmail: string | null;
  userPhone: string | null;
  userRole: string;
  bookings: AccountBookingItem[];
}

function getShopCoverImage(shop: { slug: string; category: string }): string {
  if (shop.slug.includes('classic-cuts')) return '/images/hero-studio.jpg';
  if (shop.slug.includes('glow-salon')) return '/images/customer-dashboard-bg.jpg';
  if (shop.slug.includes('quick-trim')) return '/images/owner-luxe-bg.jpg';
  if (shop.slug.includes('velvet-boutique')) return '/images/book-boutique-bg.webp';
  if (shop.category === 'boutique') return '/images/book-boutique-bg.webp';
  if (shop.category === 'spa') return '/images/admin-spa-bg.webp';
  if (shop.category === 'barber') return '/images/hero-studio.jpg';
  return '/images/customer-dashboard-bg.jpg';
}

const MENU_CATEGORIES = [
  { key: '', label: 'All' },
  { key: 'men', label: 'Men' },
  { key: 'women', label: 'Women' },
] as const;

const HERO_ADS = [
  {
    id: 'first-booking',
    badge: 'LIMITED TIME OFFER',
    headline: 'FLAT 30% OFF*',
    subheadline: 'ON YOUR 1ST SALON OR GROOMING BOOKING',
    promoCode: 'QWIK30',
    ctaLabel: 'Book Now',
    targetAudience: '',
    bgClass: 'from-slate-900 via-teal-900 to-emerald-900 text-white',
    accentClass: 'bg-amber-400 text-slate-950',
  },
  {
    id: 'mens-grooming',
    badge: "MEN'S GROOMING FEST",
    headline: 'SIGNATURE FADES & BEARD CARE',
    subheadline: 'Top-rated barbers & executive lounges starting at ₹100',
    promoCode: 'MEN20',
    ctaLabel: 'Explore Men',
    targetAudience: 'men',
    bgClass: 'from-slate-900 via-sky-950 to-slate-800 text-white',
    accentClass: 'bg-sky-400 text-slate-950',
  },
  {
    id: 'womens-beauty',
    badge: "WOMEN'S LUXURY SPA",
    headline: 'GLOW FACIALS & HAIR COUTURE',
    subheadline: 'Curated salons, spas & bridal studios near you',
    promoCode: 'GLOW25',
    ctaLabel: 'Explore Women',
    targetAudience: 'women',
    bgClass: 'from-rose-950 via-pink-900 to-slate-900 text-white',
    accentClass: 'bg-rose-300 text-slate-950',
  },
] as const;

export function AccountExperience({
  userName,
  userEmail,
  userPhone,
  userRole,
  bookings,
}: AccountExperienceProps) {
  const { theme, toggleTheme, locale, setLocale, t } = useAppContext();
  const router = useRouter();

  const [view, setView] = React.useState<'showcase' | 'explore'>('showcase');
  const [selectedAudience, setSelectedAudience] = React.useState<string>('');
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [profileOpen, setProfileOpen] = React.useState(false);
  const [wishlistOpen, setWishlistOpen] = React.useState(false);
  const [wishlist, setWishlist] = React.useState<WishlistShop[]>([]);
  const [recommendedShops, setRecommendedShops] = React.useState<RecommendedShop[]>([]);
  const [adIndex, setAdIndex] = React.useState(0);

  React.useEffect(() => {
    const timer = window.setInterval(() => {
      setAdIndex((prev) => (prev + 1) % HERO_ADS.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  const settingsRef = React.useRef<HTMLDivElement | null>(null);
  const bookingsSectionRef = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    setWishlist(readWishlist());
    return subscribeWishlist(setWishlist);
  }, []);

  React.useEffect(() => {
    let active = true;
    fetch(`${PUBLIC_API_URL}/api/v1/shops/nearby`)
      .then((res) => res.json())
      .then((json: { shops?: RecommendedShop[] }) => {
        if (active && Array.isArray(json.shops)) {
          setRecommendedShops(json.shops.slice(0, 4));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  React.useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  function enterCategory(audienceKey: string) {
    setSelectedAudience(audienceKey);
    setView('explore');
    setSettingsOpen(false);
    setWishlistOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSignOut() {
    setSettingsOpen(false);
    if (isSupabaseEnvConfigured()) {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
    }
    router.push('/');
    router.refresh();
  }

  const activeCategoryLabel =
    MENU_CATEGORIES.find((item) => item.key === selectedAudience)?.label ?? 'All';

  return (
    <div className="relative flex min-h-screen flex-col">
      {/* Top Marketplace Menu Bar (AJIO / Swiggy / Flipkart style) */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md transition-colors duration-200 dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Left: Brand Logo */}
          <button
            type="button"
            onClick={() => {
              setView('showcase');
              setSettingsOpen(false);
            }}
            className="tap-target inline-flex items-center gap-2.5 rounded-xl text-left font-bold tracking-tight text-slate-900 transition-opacity hover:opacity-85 dark:text-white"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-white shadow-sm dark:bg-teal-500 dark:text-slate-950">
              <Scissors className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-lg">{t.appName}</span>
          </button>

          {/* Center: Menu Bar Categories (ALL · MEN · WOMEN) */}
          <nav
            aria-label="Category navigation"
            className="hidden items-center gap-1 md:flex"
          >
            {MENU_CATEGORIES.map((item) => {
              const isActive = view === 'explore' && selectedAudience === item.key;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => enterCategory(item.key)}
                  className={`relative rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${
                    isActive
                      ? 'bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute inset-x-3 bottom-0.5 h-0.5 rounded-full bg-teal-600 dark:bg-teal-400" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Language, Theme, Wishlist, Settings */}
          <div className="flex items-center gap-2">
            <label className="sr-only" htmlFor="account-locale-select">
              {t.common.language}
            </label>
            <select
              id="account-locale-select"
              value={locale}
              onChange={(e) => setLocale(e.target.value as SupportedLocale)}
              className="tap-target hidden rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:block dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              aria-label={t.common.language}
            >
              {SUPPORTED_LOCALES.map((loc) => (
                <option key={loc} value={loc}>
                  {LOCALE_LABELS[loc]}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="tap-target inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-2.5 text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            {/* Wishlist Button beside Settings */}
            <button
              type="button"
              onClick={() => {
                setSettingsOpen(false);
                setWishlistOpen(true);
              }}
              aria-label={`Wishlist (${wishlist.length} saved shops)`}
              className="tap-target relative inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:border-rose-200 hover:bg-rose-50/60 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/10 dark:hover:text-rose-300"
            >
              <Heart
                className={`h-4 w-4 ${
                  wishlist.length > 0 ? 'fill-rose-500 text-rose-500' : 'text-slate-500 dark:text-slate-400'
                }`}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Wishlist</span>
              {wishlist.length > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[11px] font-bold text-white">
                  {wishlist.length}
                </span>
              )}
            </button>

            {/* Settings Dropdown */}
            <div className="relative" ref={settingsRef}>
              <button
                type="button"
                onClick={() => setSettingsOpen((prev) => !prev)}
                aria-expanded={settingsOpen}
                aria-haspopup="menu"
                className="tap-target inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Settings className="h-4 w-4 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                <span className="hidden sm:inline">Settings</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-200 ${
                    settingsOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {settingsOpen && (
                <div
                  role="menu"
                  aria-label="Account settings"
                  className="absolute right-0 mt-2 w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-900"
                >
                  <div className="border-b border-slate-100 px-3 py-2 dark:border-slate-800">
                    <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {userName}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {userPhone ?? userEmail ?? 'Customer Account'}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setSettingsOpen(false);
                      setProfileOpen(true);
                    }}
                    className="mt-1 flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <User className="h-4 w-4 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                    Our Profile
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleSignOut}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Category Bar */}
        <div className="flex items-center justify-center gap-2 border-t border-slate-100 px-4 py-2 md:hidden dark:border-slate-800">
          {MENU_CATEGORIES.map((item) => {
            const isActive = view === 'explore' && selectedAudience === item.key;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => enterCategory(item.key)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-bold uppercase tracking-wide transition ${
                  isActive
                    ? 'bg-teal-600 text-white dark:bg-teal-500 dark:text-slate-950'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-7 sm:px-6">
        {view === 'showcase' ? (
          <div className="space-y-8">
            {/* Big Advertisement Carousel (AJIO / Flipkart / Swiggy style) */}
            {(() => {
              const activeAd = HERO_ADS[adIndex] ?? HERO_ADS[0];
              return (
                <section
                  aria-label="Featured salon offers"
                  className={`relative overflow-hidden rounded-2xl bg-gradient-to-r ${activeAd.bgClass} px-6 py-10 shadow-md sm:px-12 sm:py-14`}
                >
                  <div className="relative z-10 flex flex-col justify-between gap-6 md:flex-row md:items-center">
                    <div className="max-w-xl space-y-3">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider ${activeAd.accentClass}`}
                      >
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        {activeAd.badge}
                      </span>
                      <h1 className="text-3xl font-black tracking-tight sm:text-5xl">
                        {activeAd.headline}
                      </h1>
                      <p className="text-sm font-medium text-white/85 sm:text-base">
                        {activeAd.subheadline}
                      </p>
                      <div className="flex flex-wrap items-center gap-3 pt-2">
                        <button
                          type="button"
                          onClick={() => enterCategory(activeAd.targetAudience)}
                          className="tap-target inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-slate-100"
                        >
                          <span>{activeAd.ctaLabel}</span>
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <span className="rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-semibold tracking-wide text-white backdrop-blur-sm">
                          Use Code:{' '}
                          <strong className="ml-1 font-extrabold text-amber-300">
                            {activeAd.promoCode}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="hidden flex-col items-end gap-2 md:flex">
                      <div className="rounded-2xl border border-white/20 bg-white/10 px-6 py-5 text-right backdrop-blur-sm">
                        <p className="text-[11px] font-semibold uppercase tracking-widest text-white/75">
                          QwikSlot Exclusive
                        </p>
                        <p className="mt-1 text-2xl font-black tracking-tight">
                          Instant Live Slots
                        </p>
                        <p className="mt-1 text-xs text-white/80">
                          Zero waiting · Verified studios
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Carousel Controls */}
                  <button
                    type="button"
                    onClick={() =>
                      setAdIndex((prev) => (prev - 1 + HERO_ADS.length) % HERO_ADS.length)
                    }
                    aria-label="Previous advertisement"
                    className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-black/30 p-2 text-white transition hover:bg-black/50"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdIndex((prev) => (prev + 1) % HERO_ADS.length)}
                    aria-label="Next advertisement"
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/30 p-2 text-white transition hover:bg-black/50"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>

                  {/* Slide Dots */}
                  <div className="mt-6 flex items-center justify-center gap-2">
                    {HERO_ADS.map((ad, idx) => (
                      <button
                        key={ad.id}
                        type="button"
                        onClick={() => setAdIndex(idx)}
                        aria-label={`Show slide ${idx + 1}`}
                        className={`h-2 rounded-full transition-all ${
                          idx === adIndex ? 'w-7 bg-white' : 'w-2 bg-white/40 hover:bg-white/70'
                        }`}
                      />
                    ))}
                  </div>
                </section>
              );
            })()}

            {/* Saved Wishlist Quick-Rebook Strip (if any) */}
            {wishlist.length > 0 && (
              <section aria-label="Your Wishlist" className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Heart className="h-4 w-4 fill-rose-500 text-rose-500" aria-hidden="true" />
                    <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                      Your Saved Shops
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setWishlistOpen(true)}
                    className="text-xs font-semibold text-teal-700 hover:underline dark:text-teal-300"
                  >
                    View all ({wishlist.length})
                  </button>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {wishlist.slice(0, 3).map((shop) => (
                    <div
                      key={shop.id}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {shop.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {shop.city} · <span className="capitalize">{shop.category}</span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setWishlist(toggleWishlistShop(shop))}
                          aria-label={`Remove ${shop.name} from wishlist`}
                          className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                        >
                          <Heart className="h-4 w-4 fill-current" aria-hidden="true" />
                        </button>
                      </div>
                      <Link
                        href={`/s/${shop.slug}/book`}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-teal-700 dark:bg-teal-500 dark:text-slate-950"
                      >
                        Book again
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Promoted / Recommended Shops Strip */}
            {recommendedShops.length > 0 && (
              <section aria-label="Recommended studios" className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Award className="h-4 w-4 text-amber-500" aria-hidden="true" />
                    <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                      Recommended Near You
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => enterCategory('')}
                    className="text-xs font-semibold text-teal-700 hover:underline dark:text-teal-300"
                  >
                    See all on map
                  </button>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {recommendedShops.map((shop) => {
                    const isLiked = wishlist.some((item) => item.id === shop.id);
                    const coverImage = getShopCoverImage(shop);
                    return (
                      <div
                        key={shop.id}
                        className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm transition hover:border-teal-400/70 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div>
                          <div className="relative h-36 w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                            <img
                              src={coverImage}
                              alt={shop.name}
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                            <span className="absolute left-2.5 top-2.5 rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 shadow-sm dark:bg-slate-900/90 dark:text-amber-300">
                              Recommended
                            </span>
                            <button
                              type="button"
                              onClick={() => setWishlist(toggleWishlistShop(shop))}
                              aria-label={
                                isLiked
                                  ? `Remove ${shop.name} from wishlist`
                                  : `Save ${shop.name} to wishlist`
                              }
                              className={`absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 shadow-sm transition dark:bg-slate-900/90 ${
                                isLiked
                                  ? 'text-rose-500'
                                  : 'text-slate-500 hover:text-rose-500 dark:text-slate-300'
                              }`}
                            >
                              <Heart
                                className={`h-4 w-4 ${isLiked ? 'fill-current' : ''}`}
                                aria-hidden="true"
                              />
                            </button>
                          </div>

                          <div className="space-y-1 p-4 pb-2">
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                              {shop.name}
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {shop.city} · <span className="capitalize">{shop.category}</span>
                            </p>
                            {typeof shop.min_price_paise === 'number' && (
                              <p className="text-xs font-semibold text-slate-700 dark:text-teal-300">
                                From {formatInrFromPaise(shop.min_price_paise)}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="p-4 pt-2">
                          <Link
                            href={`/s/${shop.slug}/book`}
                            className="inline-flex w-full items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 transition hover:bg-teal-600 hover:text-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-teal-500 dark:hover:text-slate-950"
                          >
                            Book slot
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {/* Inside View Context Header */}
            <header className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setView('showcase')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Back to Home
                  </button>
                  <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                    {activeCategoryLabel === 'All'
                      ? 'All Approved Salons & Studios'
                      : `${activeCategoryLabel}'s Salons & Studios`}
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    Explore nearby shops on the live map, save favorites to your Wishlist, and book
                    your slot.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    bookingsSectionRef.current?.scrollIntoView({ behavior: 'smooth' })
                  }
                  className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-center transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    My Bookings
                  </p>
                  <p className="text-xl font-bold text-teal-700 dark:text-teal-300">
                    {bookings.length}
                  </p>
                </button>
              </div>
            </header>

            {/* Shops + Interactive Map */}
            <NearbyShopsExplorer
              selectedAudience={selectedAudience}
              onAudienceChange={setSelectedAudience}
            />

            {/* My Bookings Card */}
            <section
              ref={bookingsSectionRef}
              aria-label="My Bookings"
              className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-4">
                <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                  My Bookings
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Your upcoming and past appointments with manage links and receipts.
                </p>
              </div>

              {bookings.length === 0 ? (
                <EmptyState
                  icon={<CalendarDays className="h-5 w-5" aria-hidden="true" />}
                  title="No bookings yet"
                  description="Pick a shop above to book your first live open slot."
                />
              ) : (
                <div className="space-y-3">
                  {bookings.map((booking) => (
                    <div
                      key={booking.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:bg-slate-800/70"
                    >
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {booking.shopName} · <code>{booking.booking_code}</code>
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {new Date(booking.starts_at).toLocaleString('en-IN')} ·{' '}
                          {formatInrFromPaise(booking.total_price_paise)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold capitalize text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
                          {booking.status.replace('_', ' ')}
                        </span>
                        <Link
                          href={`/b/${booking.booking_code}`}
                          className="rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-teal-700 dark:bg-teal-500 dark:text-slate-950"
                        >
                          Manage
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Wishlist Modal */}
      {wishlistOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="wishlist-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"
        >
          <div className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setWishlistOpen(false)}
              aria-label="Close wishlist"
              className="absolute right-4 top-4 rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-500 dark:bg-rose-500/15 dark:text-rose-300">
                <Heart className="h-5 w-5 fill-current" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="wishlist-modal-title"
                  className="text-lg font-bold text-slate-900 dark:text-white"
                >
                  My Wishlist ({wishlist.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Your liked salons &amp; studios for quick booking next time.
                </p>
              </div>
            </div>

            {wishlist.length === 0 ? (
              <div className="mt-6 rounded-xl border border-dashed border-slate-200 p-6 text-center dark:border-slate-700">
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  No saved shops yet
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Tap the heart icon on any salon card to save it here.
                </p>
                <button
                  type="button"
                  onClick={() => enterCategory('')}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 dark:bg-teal-500 dark:text-slate-950"
                >
                  Browse Shops
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <div className="mt-5 max-h-80 space-y-2.5 overflow-y-auto pr-1">
                {wishlist.map((shop) => (
                  <div
                    key={shop.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        {shop.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {shop.city} · <span className="capitalize">{shop.category}</span>
                        {typeof shop.min_price_paise === 'number'
                          ? ` · From ${formatInrFromPaise(shop.min_price_paise)}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/s/${shop.slug}/book`}
                        onClick={() => setWishlistOpen(false)}
                        className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 dark:bg-teal-500 dark:text-slate-950"
                      >
                        Book
                      </Link>
                      <button
                        type="button"
                        onClick={() => setWishlist(toggleWishlistShop(shop))}
                        aria-label={`Remove ${shop.name} from wishlist`}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Our Profile Modal (opened from Settings -> Our Profile) */}
      {profileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="our-profile-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"
        >
          <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setProfileOpen(false)}
              aria-label="Close profile dialog"
              className="absolute right-4 top-4 rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-600 text-white dark:bg-teal-500 dark:text-slate-950">
                <User className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="our-profile-title"
                  className="text-lg font-bold text-slate-900 dark:text-white"
                >
                  Our Profile
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Signed-in QwikSlot account details
                </p>
              </div>
            </div>

            <dl className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400">Name</dt>
                <dd className="font-semibold text-slate-900 dark:text-white">{userName}</dd>
              </div>
              {userPhone && (
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400">Mobile</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white">{userPhone}</dd>
                </div>
              )}
              {userEmail && (
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400">Email</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white">{userEmail}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400">Role</dt>
                <dd className="font-semibold capitalize text-teal-700 dark:text-teal-300">
                  {userRole}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400">Total Bookings</dt>
                <dd className="font-semibold text-slate-900 dark:text-white">{bookings.length}</dd>
              </div>
            </dl>

            <div className="mt-5 flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  enterCategory('');
                }}
                className="flex-1 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-teal-700 dark:bg-teal-500 dark:text-slate-950"
              >
                <span className="inline-flex items-center justify-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  Browse Shops &amp; Map
                </span>
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
