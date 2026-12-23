'use client';

import * as React from 'react';
import Link from 'next/link';
import { MapPin, Search, Store } from 'lucide-react';
import { SHOP_CATEGORIES, formatInrFromPaise } from '@slotsync/shared';
import { LocationMap, type MapMarker } from '@/components/location-map';
import { useAppContext } from '@/components/providers';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { PUBLIC_API_URL } from '@/lib/utils';

interface NearbyShop {
  id: string;
  slug: string;
  name: string;
  category: string;
  city: string;
  address_line?: string;
  latitude?: number | null;
  longitude?: number | null;
  distance_km?: number | null;
  min_price_paise?: number | null;
}

const DEFAULT_CENTER = { lat: 17.4156, lng: 78.4482 }; // Hyderabad default

export function NearbyShopsExplorer() {
  const { t } = useAppContext();
  const [city, setCity] = React.useState('');
  const [category, setCategory] = React.useState('');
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
    [city, category, coords],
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
    <section className="space-y-5" aria-label="Nearby shops discovery">
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">{t.home.nearbyHeading}</h2>
            <p className="text-sm text-fg-muted">
              Use GPS or click anywhere on the map to find approved shops with live open slots.
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={() => setShowMap((v) => !v)}>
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
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder={t.home.searchPlaceholder}
              className="pl-10"
              aria-label={t.home.searchPlaceholder}
            />
          </div>
          <Button type="button" size="lg" onClick={handleLocate}>
            <MapPin className="h-4 w-4" aria-hidden="true" />
            {t.home.locateCta}
          </Button>
        </form>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by category">
          <Button
            size="sm"
            variant={category === '' ? 'primary' : 'outline'}
            onClick={() => setCategory('')}
          >
            All
          </Button>
          {SHOP_CATEGORIES.filter((c) => c !== 'other').map((c) => (
            <Button
              key={c}
              size="sm"
              variant={category === c ? 'primary' : 'outline'}
              onClick={() => setCategory(c)}
              className="capitalize"
            >
              {c}
            </Button>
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

        {showMap && (
          <div className="space-y-1.5">
            <LocationMap
              center={mapCenter}
              selectedPin={coords}
              interactivePin
              onPinChange={handlePinChange}
              markers={mapMarkers}
              heightClass="h-80"
            />
            <p className="text-xs text-fg-muted">
              Green pin = your location (click or drag anywhere to search that area). Blue pins =
              approved shops.
            </p>
          </div>
        )}
      </Card>

      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-fg-muted">
          {loading
            ? 'Searching nearby shops...'
            : `${shops.length} approved ${shops.length === 1 ? 'shop' : 'shops'} found`}
        </p>
        {statusNote && <p className="text-xs text-status-occupied">{statusNote}</p>}
      </div>

      {shops.length === 0 ? (
        <EmptyState
          icon={<Store className="h-5 w-5" aria-hidden="true" />}
          title="No approved shops matched"
          description={statusNote ?? 'Try clearing filters or moving your pin on the map.'}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shops.map((shop) => (
            <Card key={shop.id} className="flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold capitalize text-accent">
                    {shop.category}
                  </span>
                  {typeof shop.distance_km === 'number' && (
                    <span className="text-xs font-medium text-fg-muted">
                      {shop.distance_km.toFixed(1)} km away
                    </span>
                  )}
                </div>
                <h3 className="mt-2 text-lg font-semibold text-fg">{shop.name}</h3>
                <p className="text-xs text-fg-muted">
                  {shop.address_line ? `${shop.address_line}, ` : ''}
                  {shop.city}
                </p>
                {typeof shop.min_price_paise === 'number' && (
                  <p className="mt-2 text-sm font-medium text-fg">
                    From {formatInrFromPaise(shop.min_price_paise)}
                  </p>
                )}
              </div>
              <div className="flex gap-2">
                <Link
                  href={`/s/${shop.slug}/book`}
                  className="tap-target inline-flex flex-1 items-center justify-center rounded-control bg-accent px-3 text-sm font-medium text-accent-fg hover:bg-accent-hover"
                >
                  Book slot
                </Link>
                <Link
                  href={`/s/${shop.slug}`}
                  className="tap-target inline-flex items-center justify-center rounded-control border border-border px-3 text-sm font-medium text-fg hover:bg-surface-muted"
                >
                  Details
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
