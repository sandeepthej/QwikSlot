'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, Map as MapIcon, MapPin, Search, Sparkles, Store } from 'lucide-react';
import { SHOP_AUDIENCES, SHOP_CATEGORIES, formatInrFromPaise } from '@slotsync/shared';
import { LocationMap, type MapMarker } from '@/components/location-map';
import { useAppContext } from '@/components/providers';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { PUBLIC_API_URL } from '@/lib/utils';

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

function GlossyShopCard({ shop, index }: { shop: NearbyShop; index: number }) {
  const cardRef = React.useRef<HTMLDivElement | null>(null);
  const [spot, setSpot] = React.useState<{ x: number; y: number; active: boolean }>({
    x: 50,
    y: 50,
    active: false,
  });

  function handleMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    setSpot({
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
      active: true,
    });
  }

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMove}
      onMouseLeave={() => setSpot((prev) => ({ ...prev, active: false }))}
      style={{ animationDelay: `${index * 70}ms` }}
      className="group relative flex flex-col justify-between gap-5 overflow-hidden rounded-3xl border border-white/80 bg-white/75 p-6 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.16),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl transition-all duration-300 ease-out hover:-translate-y-1.5 hover:border-teal-400/75 hover:bg-white/85 hover:shadow-[0_28px_60px_-15px_rgba(15,118,110,0.28),inset_0_1px_0_rgba(255,255,255,1)] dark:border-white/20 dark:bg-slate-900/55 dark:shadow-[0_20px_50px_-15px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.28)] dark:hover:border-teal-300/65 dark:hover:bg-slate-900/70 dark:hover:shadow-[0_28px_60px_-15px_rgba(45,212,191,0.28)]"
    >
      {/* Top glass sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-white/50 to-transparent dark:from-white/10"
      />
      {/* Interactive cursor-tracking spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: spot.active ? 1 : 0,
          background: `radial-gradient(240px circle at ${spot.x}% ${spot.y}%, rgba(45, 212, 191, 0.22), transparent 70%)`,
        }}
      />

      <div className="relative z-10 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-500/25 bg-teal-500/10 px-3 py-0.5 text-xs font-semibold capitalize text-teal-800 dark:border-teal-300/30 dark:bg-teal-400/15 dark:text-teal-200">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              {shop.category}
            </span>
            {shop.audience && (
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${
                  shop.audience === 'women'
                    ? 'border-pink-500/25 bg-pink-500/10 text-pink-700 dark:border-pink-300/30 dark:text-pink-200'
                    : shop.audience === 'men'
                      ? 'border-sky-500/25 bg-sky-500/10 text-sky-700 dark:border-sky-300/30 dark:text-sky-200'
                      : 'border-violet-500/25 bg-violet-500/10 text-violet-700 dark:border-violet-300/30 dark:text-violet-200'
                }`}
              >
                {shop.audience}
              </span>
            )}
          </div>
          {typeof shop.distance_km === 'number' && (
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-900/10 bg-white/70 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:border-white/15 dark:bg-slate-950/50 dark:text-slate-200">
              <MapPin className="h-3 w-3 text-teal-600 dark:text-teal-300" aria-hidden="true" />
              {shop.distance_km.toFixed(1)} km
            </span>
          )}
        </div>

        <div>
          <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            {shop.name}
          </h3>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
            {shop.address_line ? `${shop.address_line}, ` : ''}
            {shop.city}
          </p>
        </div>

        {typeof shop.min_price_paise === 'number' && (
          <p className="inline-block rounded-xl border border-slate-900/10 bg-white/65 px-2.5 py-1 text-xs font-semibold text-slate-900 dark:border-white/15 dark:bg-slate-950/45 dark:text-teal-200">
            Starting from {formatInrFromPaise(shop.min_price_paise)}
          </p>
        )}
      </div>

      <div className="relative z-10 flex items-center gap-2.5 pt-1">
        <Link
          href={`/s/${shop.slug}/book`}
          className="gloss-btn tap-target inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-teal-600 via-emerald-500 to-teal-500 px-4 text-sm font-semibold text-white shadow-[0_10px_22px_-6px_rgba(15,118,110,0.6),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all duration-200 hover:-translate-y-0.5 hover:from-teal-500 hover:to-cyan-500 active:scale-[0.98] dark:from-teal-300 dark:via-emerald-300 dark:to-cyan-300 dark:text-[#04211e] dark:shadow-[0_10px_24px_-6px_rgba(45,212,191,0.5)]"
        >
          <span>Book slot</span>
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
        <Link
          href={`/s/${shop.slug}`}
          className="tap-target inline-flex items-center justify-center rounded-2xl border border-slate-900/15 bg-white/75 px-4 text-sm font-semibold text-slate-800 shadow-sm backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-teal-500/40 hover:bg-white active:scale-[0.98] dark:border-white/20 dark:bg-slate-950/55 dark:text-slate-100 dark:hover:bg-slate-900/80"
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
      {/* Frosted glass search, location & filter console */}
      <div className="relative overflow-hidden rounded-3xl border border-white/80 bg-white/75 p-6 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-2xl dark:border-white/20 dark:bg-slate-900/55 dark:shadow-[0_24px_60px_-15px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.28)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-white/45 to-transparent dark:from-white/10"
        />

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
            <div className="overflow-hidden rounded-3xl border border-white/80 bg-white/75 p-3 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.18)] backdrop-blur-xl dark:border-white/20 dark:bg-slate-900/55">
              <LocationMap
                center={mapCenter}
                selectedPin={coords}
                interactivePin
                onPinChange={handlePinChange}
                markers={mapMarkers}
                heightClass="h-80 lg:h-[430px]"
              />
              <p className="mt-2.5 px-1 text-xs text-slate-600 dark:text-slate-300">
                Green pin = your location (click or drag anywhere). Blue pins = approved shops.
              </p>
            </div>
          </div>
        )}

        <div className={showMap ? 'lg:col-span-7' : ''}>
          {shops.length === 0 ? (
            <div className="rounded-3xl border border-white/80 bg-white/75 p-6 backdrop-blur-xl dark:border-white/20 dark:bg-slate-900/55">
              <EmptyState
                icon={<Store className="h-5 w-5" aria-hidden="true" />}
                title="No approved shops matched"
                description={statusNote ?? 'Try clearing filters or moving your pin on the map.'}
              />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {shops.map((shop, idx) => (
                <GlossyShopCard key={shop.id} shop={shop} index={idx} />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
