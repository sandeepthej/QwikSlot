'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, Heart, Map as MapIcon, MapPin, Search, Sparkles, Store } from 'lucide-react';
import { SHOP_AUDIENCES, SHOP_CATEGORIES, formatInrFromPaise } from '@slotsync/shared';
import { LocationMap, type MapMarker } from '@/components/location-map';
import { useAppContext } from '@/components/providers';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { PUBLIC_API_URL } from '@/lib/utils';
import { readWishlist, subscribeWishlist, toggleWishlistShop } from '@/lib/wishlist';

interface NearbyShop {
  id: string;
  slug: string;
  name: string;
  category: string;
  audience?: string;
  city: string;
  address_line?: string;
  latitude?: number | null;
  longitude?: number | null;
  distance_km?: number | null;
  min_price_paise?: number | null;
}

const DEFAULT_CENTER = { lat: 17.4156, lng: 78.4482 }; // Hyderabad default

function GlossyShopCard({
  shop,
  liked,
  onToggleLike,
}: {
  shop: NearbyShop;
  liked: boolean;
  onToggleLike: (shop: NearbyShop) => void;
}) {
  return (
    <div className="group relative flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-teal-400/70 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-500/60">
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full border border-teal-500/20 bg-teal-500/10 px-2.5 py-0.5 text-xs font-semibold capitalize text-teal-800 dark:border-teal-400/30 dark:bg-teal-400/15 dark:text-teal-200">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              {shop.category}
            </span>
            {shop.audience && (
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${
                  shop.audience === 'women'
                    ? 'border-pink-500/20 bg-pink-500/10 text-pink-700 dark:border-pink-300/30 dark:text-pink-200'
                    : shop.audience === 'men'
                      ? 'border-sky-500/20 bg-sky-500/10 text-sky-700 dark:border-sky-300/30 dark:text-sky-200'
                      : 'border-violet-500/20 bg-violet-500/10 text-violet-700 dark:border-violet-300/30 dark:text-violet-200'
                }`}
              >
                {shop.audience}
              </span>
            )}
            {liked && (
              <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
                Saved
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onToggleLike(shop)}
            aria-label={liked ? `Remove ${shop.name} from wishlist` : `Save ${shop.name} to wishlist`}
            aria-pressed={liked}
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition ${
              liked
                ? 'border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300'
                : 'border-slate-200 bg-slate-50 text-slate-400 hover:border-rose-200 hover:text-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:text-rose-300'
            }`}
          >
            <Heart
              className={`h-4 w-4 ${liked ? 'fill-current' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>

        <div>
          <h3 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
            {shop.name}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {shop.address_line ? `${shop.address_line}, ` : ''}
            {shop.city}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {typeof shop.min_price_paise === 'number' && (
            <p className="inline-block rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800 dark:bg-slate-800 dark:text-teal-200">
              Starting from {formatInrFromPaise(shop.min_price_paise)}
            </p>
          )}
          {typeof shop.distance_km === 'number' && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <MapPin className="h-3 w-3 text-teal-600 dark:text-teal-300" aria-hidden="true" />
              {shop.distance_km.toFixed(1)} km
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 pt-1">
        <Link
          href={`/s/${shop.slug}/book`}
          className="tap-target inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-teal-700 dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400"
        >
          <span>Book slot</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
        <Link
          href={`/s/${shop.slug}`}
          className="tap-target inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          Details
        </Link>
      </div>
    </div>
  );
}

interface NearbyShopsExplorerProps {
  selectedAudience?: string;
  onAudienceChange?: (audience: string) => void;
}

export function NearbyShopsExplorer({
  selectedAudience,
  onAudienceChange,
}: NearbyShopsExplorerProps = {}) {
  const { t } = useAppContext();
  const [city, setCity] = React.useState('');
  const [audience, setAudienceState] = React.useState(selectedAudience ?? '');

  React.useEffect(() => {
    if (selectedAudience !== undefined) {
      setAudienceState(selectedAudience);
    }
  }, [selectedAudience]);

  function setAudience(next: string) {
    setAudienceState(next);
    onAudienceChange?.(next);
  }
  const [category, setCategory] = React.useState('');

  const visibleCategories = React.useMemo(() => {
    const base = SHOP_CATEGORIES.filter((c) => c !== 'other');
    if (audience === 'men') {
      return base.filter((c) => c !== 'boutique');
    }
    if (audience === 'women') {
      return base.filter((c) => c !== 'barber');
    }
    return base;
  }, [audience]);

  React.useEffect(() => {
    if (category && !visibleCategories.includes(category as (typeof visibleCategories)[number])) {
      setCategory('');
    }
  }, [category, visibleCategories]);
  const [shops, setShops] = React.useState<NearbyShop[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [statusNote, setStatusNote] = React.useState<string | null>(null);
  const [coords, setCoords] = React.useState<{ lat: number; lng: number } | null>(null);
  const [mapCenter, setMapCenter] = React.useState<{ lat: number; lng: number }>(DEFAULT_CENTER);
  const [showMap, setShowMap] = React.useState(true);
  const [wishlistIds, setWishlistIds] = React.useState<Set<string>>(new Set());

  React.useEffect(() => {
    setWishlistIds(new Set(readWishlist().map((item) => item.id)));
    return subscribeWishlist((items) => {
      setWishlistIds(new Set(items.map((item) => item.id)));
    });
  }, []);

  function handleToggleLike(shop: NearbyShop) {
    const next = toggleWishlistShop({
      id: shop.id,
      slug: shop.slug,
      name: shop.name,
      category: shop.category,
      audience: shop.audience,
      city: shop.city,
      address_line: shop.address_line,
      min_price_paise: shop.min_price_paise,
    });
    setWishlistIds(new Set(next.map((item) => item.id)));
  }

  const searchShops = React.useCallback(
    async (overrideCoords?: { lat: number; lng: number } | null) => {
      const activeCoords = overrideCoords === undefined ? coords : overrideCoords;
      setLoading(true);
      setStatusNote(null);
      try {
        const params = new URLSearchParams();
        if (city.trim()) params.set('city', city.trim());
        if (audience) params.set('audience', audience);
        if (category) params.set('category', category);
        if (activeCoords) {
          params.set('lat', String(activeCoords.lat));
          params.set('lng', String(activeCoords.lng));
        }
        const res = await fetch(`${PUBLIC_API_URL}/api/v1/shops/nearby?${params.toString()}`);
        const json = (await res.json()) as { shops?: NearbyShop[]; note?: string };
        const list = json.shops ?? [];
        setShops(list);
        if (!activeCoords) {
          const firstWithCoords = list.find(
            (s) => typeof s.latitude === 'number' && typeof s.longitude === 'number',
          );
          if (firstWithCoords && firstWithCoords.latitude != null && firstWithCoords.longitude != null) {
            setMapCenter({ lat: firstWithCoords.latitude, lng: firstWithCoords.longitude });
          }
        }
        if (json.note) setStatusNote(json.note);
      } catch {
        setStatusNote('Unable to reach the API server right now. Please try again in a moment.');
      } finally {
        setLoading(false);
      }
    },
    [city, audience, category, coords],
  );

  React.useEffect(() => {
    void searchShops();
  }, [searchShops]);

  function handleLocate() {
    if (!navigator.geolocation) {
      setStatusNote('Geolocation is unavailable in this browser. Click the map or search by area.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setCoords(next);
        setMapCenter(next);
        void searchShops(next);
      },
      () => setStatusNote('Location permission denied. Click on the map or search by city instead.'),
    );
  }

  function handlePinChange(next: { lat: number; lng: number }) {
    setCoords(next);
    setMapCenter(next);
    void searchShops(next);
  }

  const mapMarkers: MapMarker[] = React.useMemo(
    () =>
      shops
        .filter((s) => typeof s.latitude === 'number' && typeof s.longitude === 'number')
        .map((s) => ({
          id: s.id,
          lat: s.latitude as number,
          lng: s.longitude as number,
          title: s.name,
          subtitle: [
            s.audience ? `${s.audience.charAt(0).toUpperCase() + s.audience.slice(1)}` : null,
            s.category,
            typeof s.distance_km === 'number' ? `${s.distance_km.toFixed(1)} km away` : null,
            typeof s.min_price_paise === 'number' ? `From ${formatInrFromPaise(s.min_price_paise)}` : null,
          ]
            .filter(Boolean)
            .join(' · '),
          href: `/s/${s.slug}/book`,
          ctaLabel: 'Book slot',
        })),
    [shops],
  );

  return (
    <section className="space-y-6" aria-label="Nearby shops discovery">
      {/* Clean marketplace search, location & filter bar */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="relative z-10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                {t.home.nearbyHeading}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Search by area, filter by category, or drop a pin on the interactive map.
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowMap((v) => !v)}
              className="rounded-xl border-slate-900/15 bg-white/80 dark:border-white/20 dark:bg-slate-950/60"
            >
              <MapIcon className="h-4 w-4 text-teal-600 dark:text-teal-300" aria-hidden="true" />
              {showMap ? 'Hide map' : 'Show map'}
            </Button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void searchShops();
            }}
            className="flex flex-col gap-3 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder={t.home.searchPlaceholder}
                className="rounded-2xl border-slate-900/15 bg-white/85 pl-10 text-slate-900 shadow-inner backdrop-blur-md dark:border-white/20 dark:bg-slate-950/60 dark:text-white"
                aria-label={t.home.searchPlaceholder}
              />
            </div>
            <Button type="button" size="lg" onClick={handleLocate} className="rounded-2xl">
              <MapPin className="h-4 w-4" aria-hidden="true" />
              {t.home.locateCta}
            </Button>
          </form>

          {/* Primary Audience Categories: hidden when controlled by the top menu bar */}
          {selectedAudience === undefined && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by Men, Women, or Unisex">
                <span className="mr-1 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  For
                </span>
                <button
                  type="button"
                  onClick={() => setAudience('')}
                  className={`tap-target rounded-xl px-4 text-xs font-semibold transition-all duration-200 active:scale-95 ${
                    audience === ''
                      ? 'gloss-btn bg-gradient-to-r from-teal-600 to-emerald-500 text-white shadow-md dark:from-teal-300 dark:to-emerald-300 dark:text-[#04211e]'
                      : 'border border-slate-900/15 bg-white/75 text-slate-700 hover:bg-white dark:border-white/20 dark:bg-slate-950/55 dark:text-slate-200 dark:hover:bg-slate-900'
                  }`}
                >
                  All
                </button>
                {SHOP_AUDIENCES.map((aud) => (
                  <button
                    key={aud}
                    type="button"
                    onClick={() => setAudience(aud)}
                    className={`tap-target rounded-xl px-4 text-xs font-semibold capitalize transition-all duration-200 active:scale-95 ${
                      audience === aud
                        ? 'gloss-btn bg-gradient-to-r from-teal-600 to-emerald-500 text-white shadow-md dark:from-teal-300 dark:to-emerald-300 dark:text-[#04211e]'
                        : 'border border-slate-900/15 bg-white/75 text-slate-700 hover:bg-white dark:border-white/20 dark:bg-slate-950/55 dark:text-slate-200 dark:hover:bg-slate-900'
                    }`}
                  >
                    {aud}
                  </button>
                ))}
              </div>

              <span className="inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/75 px-3 py-1 text-xs font-semibold text-slate-800 shadow-sm dark:border-white/15 dark:bg-slate-950/55 dark:text-slate-200">
                <span className="relative flex h-2 w-2" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75 dark:bg-teal-300" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600 dark:bg-teal-300" />
                </span>
                {loading
                  ? 'Searching...'
                  : `${shops.length} ${shops.length === 1 ? 'shop' : 'shops'} ready`}
              </span>
            </div>
          )}

          {/* Secondary Shop Type Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by shop type">
              <span className="mr-1 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Type
              </span>
              <button
                type="button"
                onClick={() => setCategory('')}
                className={`tap-target rounded-xl px-3.5 text-xs font-semibold transition-all duration-200 active:scale-95 ${
                  category === ''
                    ? 'border border-teal-500/40 bg-teal-500/15 text-teal-800 dark:border-teal-300/40 dark:bg-teal-400/20 dark:text-teal-200'
                    : 'border border-slate-900/15 bg-white/75 text-slate-700 hover:bg-white dark:border-white/20 dark:bg-slate-950/55 dark:text-slate-200 dark:hover:bg-slate-900'
                }`}
              >
                All types
              </button>
              {visibleCategories.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className={`tap-target rounded-xl px-3.5 text-xs font-semibold capitalize transition-all duration-200 active:scale-95 ${
                    category === c
                      ? 'border border-teal-500/40 bg-teal-500/15 text-teal-800 dark:border-teal-300/40 dark:bg-teal-400/20 dark:text-teal-200'
                      : 'border border-slate-900/15 bg-white/75 text-slate-700 hover:bg-white dark:border-white/20 dark:bg-slate-950/55 dark:text-slate-200 dark:hover:bg-slate-900'
                  }`}
                >
                  {c}
                </button>
              ))}
              {coords && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setCoords(null);
                    void searchShops(null);
                  }}
                >
                  Clear map pin
                </Button>
              )}
            </div>

            {selectedAudience !== undefined && (
              <span className="inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/75 px-3 py-1 text-xs font-semibold text-slate-800 shadow-sm dark:border-white/15 dark:bg-slate-950/55 dark:text-slate-200">
                <span className="relative flex h-2 w-2" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75 dark:bg-teal-300" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600 dark:bg-teal-300" />
                </span>
                {loading
                  ? 'Searching...'
                  : `${shops.length} ${shops.length === 1 ? 'shop' : 'shops'} ready`}
              </span>
            )}
          </div>

          {statusNote && (
            <p className="text-xs font-medium text-amber-700 dark:text-amber-300">{statusNote}</p>
          )}
        </div>
      </div>

      {/* Balanced split layout: Interactive Map + 2-column Glossy Shop Grid */}
      <div className={showMap ? 'grid gap-6 lg:grid-cols-12 lg:items-start' : 'space-y-4'}>
        {showMap && (
          <div className="lg:col-span-5 lg:sticky lg:top-20">
            <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <LocationMap
                center={mapCenter}
                selectedPin={coords}
                interactivePin
                onPinChange={handlePinChange}
                markers={mapMarkers}
                heightClass="h-80 lg:h-[430px]"
              />
              <p className="mt-2.5 px-1 text-xs text-slate-500 dark:text-slate-400">
                Green pin = your location (click or drag anywhere). Blue pins = approved shops.
              </p>
            </div>
          </div>
        )}

        <div className={showMap ? 'lg:col-span-7' : ''}>
          {shops.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <EmptyState
                icon={<Store className="h-5 w-5" aria-hidden="true" />}
                title="No approved shops matched"
                description={statusNote ?? 'Try clearing filters or moving your pin on the map.'}
              />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {shops.map((shop) => (
                <GlossyShopCard
                  key={shop.id}
                  shop={shop}
                  liked={wishlistIds.has(shop.id)}
                  onToggleLike={handleToggleLike}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
