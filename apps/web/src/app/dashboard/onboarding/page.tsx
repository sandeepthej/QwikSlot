'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, MapPin, Search } from 'lucide-react';
import {
  SHOP_AUDIENCES,
  SHOP_CATEGORIES,
  WEEKDAY_LABELS,
  slugifyShopName,
  type ShopAudience,
  type ShopCategory,
} from '@slotsync/shared';
import { LocationMap } from '@/components/location-map';
import { OwnerNav } from '@/components/owner-nav';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { PUBLIC_API_URL, isSupabaseEnvConfigured } from '@/lib/utils';

type Step = 1 | 2 | 3 | 4;

interface HourRow {
  weekday: number;
  opensAt: string;
  closesAt: string;
  isClosed: boolean;
}

const DEFAULT_HOURS: HourRow[] = WEEKDAY_LABELS.map((_, weekday) => ({
  weekday,
  opensAt: weekday === 0 ? '10:00' : '09:00',
  closesAt: weekday === 0 ? '18:00' : '21:00',
  isClosed: false,
}));

export default function OnboardingWizardPage() {
  const router = useRouter();
  const [step, setStep] = React.useState<Step>(1);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  const [name, setName] = React.useState('');
  const [slug, setSlug] = React.useState('');
  const [category, setCategory] = React.useState<ShopCategory>('barber');
  const [audience, setAudience] = React.useState<ShopAudience>('unisex');
  const [phone, setPhone] = React.useState('');
  const [description, setDescription] = React.useState('');

  const [addressLine, setAddressLine] = React.useState('');
  const [city, setCity] = React.useState('Hyderabad');
  const [stateName, setStateName] = React.useState('Telangana');
  const [postalCode, setPostalCode] = React.useState('');
  const [latitude, setLatitude] = React.useState('17.4156');
  const [longitude, setLongitude] = React.useState('78.4482');
  const [mapQuery, setMapQuery] = React.useState('');
  const [searchingMap, setSearchingMap] = React.useState(false);

  const [hours, setHours] = React.useState<HourRow[]>(DEFAULT_HOURS);
  const [primaryResourceLabel, setPrimaryResourceLabel] = React.useState('Station');
  const [primaryResourceCode, setPrimaryResourceCode] = React.useState('chair');
  const [initialResourceCount, setInitialResourceCount] = React.useState(2);
  const [initialStaffCount, setInitialStaffCount] = React.useState(1);

  async function reverseGeocode(lat: number, lng: number) {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`,
        { headers: { Accept: 'application/json' } },
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        address?: {
          road?: string;
          suburb?: string;
          neighbourhood?: string;
          city?: string;
          town?: string;
          village?: string;
          state?: string;
          postcode?: string;
        };
      };
      const addr = data.address;
      if (!addr) return;
      const street = [addr.road, addr.suburb ?? addr.neighbourhood].filter(Boolean).join(', ');
      if (street && !addressLine) setAddressLine(street);
      if (addr.city ?? addr.town ?? addr.village) {
        setCity(addr.city ?? addr.town ?? addr.village ?? city);
      }
      if (addr.state) setStateName(addr.state);
      if (addr.postcode) setPostalCode(addr.postcode);
    } catch {
      // Optional enrichment only; coordinates remain saved.
    }
  }

  async function searchPlaceOnMap() {
    const q = mapQuery.trim() || [addressLine, city, stateName].filter(Boolean).join(', ');
    if (!q) return;
    setSearchingMap(true);
    setError(null);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(q)}`,
        { headers: { Accept: 'application/json' } },
      );
      const list = (await res.json()) as Array<{ lat: string; lon: string; display_name: string }>;
      const first = list[0];
      if (!first) {
        setError('Could not find that address on the map. Try dragging the pin directly.');
        return;
      }
      const lat = Number(first.lat);
      const lng = Number(first.lon);
      setLatitude(lat.toFixed(6));
      setLongitude(lng.toFixed(6));
      void reverseGeocode(lat, lng);
    } catch {
      setError('Unable to reach the map search service. You can still drag the pin.');
    } finally {
      setSearchingMap(false);
    }
  }

  function useGpsLocation() {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        setError(null);
        void reverseGeocode(pos.coords.latitude, pos.coords.longitude);
      },
      () => setError('Location permission denied. Click or drag the pin on the map instead.'),
    );
  }

  async function handleSubmit() {
    setError(null);
    setSuccess(null);

    if (!isSupabaseEnvConfigured()) {
      setError('Connect local Supabase before submitting a shop registration.');
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        setError('Please sign in as an owner first.');
        return;
      }

      const payload = {
        name,
        slug: slug || slugifyShopName(name),
        category,
        audience,
        description,
        phone,
        addressLine,
        city,
        state: stateName,
        postalCode,
        ...(latitude && longitude
          ? { latitude: Number(latitude), longitude: Number(longitude) }
          : {}),
        primaryResourceLabel,
        primaryResourceCode,
        initialResourceCount,
        initialStaffCount,
        hours,
      };

      const res = await fetch(`${PUBLIC_API_URL}/api/v1/owner/shops`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(payload),
      });

      const json = (await res.json()) as { error?: { message?: string }; shop?: { slug: string } };
      if (!res.ok) {
        setError(json.error?.message ?? 'Could not submit shop registration.');
        return;
      }

      setSuccess(
        `Submitted "${name}" for Super Admin review. Public link /s/${json.shop?.slug ?? slug} will activate once approved.`,
      );
      setTimeout(() => router.push('/dashboard'), 1200);
    } catch {
      setError('Network error submitting shop registration.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative isolate min-h-screen">
      <SiteHeader area="dashboard" />
      <OwnerNav />

      <main className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6">
        <header className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">Shop Setup Wizard</h1>
          <p className="text-sm text-fg-muted">
            Step {step} of 4 — submitted shops stay in <code>pending</code> until approved by the
            Super Admin.
          </p>
        </header>

        <div className="grid grid-cols-4 gap-2" aria-label="Wizard progress">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className={`h-1.5 rounded-full ${idx <= step ? 'bg-accent' : 'bg-surface-muted'}`}
            />
          ))}
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-control border border-status-blocked/30 bg-status-blocked-soft px-3 py-2.5 text-sm text-status-blocked"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-control border border-status-available/30 bg-status-available-soft px-3 py-2.5 text-sm text-status-available"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{success}</span>
          </div>
        )}

        <Card>
          {step === 1 && (
            <div className="space-y-4">
              <CardHeader>
                <CardTitle>Shop Details</CardTitle>
                <CardDescription>Basic public identity and contact number.</CardDescription>
              </CardHeader>

              <div>
                <Label htmlFor="shop-name">Shop name</Label>
                <Input
                  id="shop-name"
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!slug) setSlug(slugifyShopName(e.target.value));
                  }}
                  placeholder="Classic Cuts Studio"
                />
              </div>

              <div>
                <Label htmlFor="shop-slug">Booking link slug</Label>
                <Input
                  id="shop-slug"
                  value={slug}
                  onChange={(e) => setSlug(slugifyShopName(e.target.value))}
                  placeholder="classic-cuts-hyd"
                />
                <p className="mt-1 text-xs text-fg-muted">Public URL: /s/{slug || 'your-shop'}</p>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <Label htmlFor="shop-category">Category</Label>
                  <select
                    id="shop-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ShopCategory)}
                    className="tap-target w-full rounded-control border border-border bg-surface px-3 text-sm"
                  >
                    {SHOP_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c.charAt(0).toUpperCase() + c.slice(1)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <Label htmlFor="shop-audience">Serves</Label>
                  <select
                    id="shop-audience"
                    value={audience}
                    onChange={(e) => setAudience(e.target.value as ShopAudience)}
                    className="tap-target w-full rounded-control border border-border bg-surface px-3 text-sm"
                  >
                    {SHOP_AUDIENCES.map((a) => (
                      <option key={a} value={a}>
                        {a.charAt(0).toUpperCase() + a.slice(1)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <Label htmlFor="shop-phone">Shop mobile number</Label>
                  <Input
                    id="shop-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="shop-desc">Short description</Label>
                <Input
                  id="shop-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Precision fades, shaves, and relaxing hair washes."
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <CardHeader>
                <CardTitle>Address &amp; Map Pin</CardTitle>
                <CardDescription>Used for PostGIS nearby discovery after approval.</CardDescription>
              </CardHeader>

              <div>
                <Label htmlFor="shop-addr">Street address</Label>
                <Input
                  id="shop-addr"
                  value={addressLine}
                  onChange={(e) => setAddressLine(e.target.value)}
                  placeholder="Road No 12, Banjara Hills"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <Label htmlFor="shop-city">City</Label>
                  <Input id="shop-city" value={city} onChange={(e) => setCity(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="shop-state">State</Label>
                  <Input
                    id="shop-state"
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="shop-pin">Postal code</Label>
                  <Input
                    id="shop-pin"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    placeholder="500034"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="map-search">Search address or area on map</Label>
                <div className="flex gap-2">
                  <Input
                    id="map-search"
                    value={mapQuery}
                    onChange={(e) => setMapQuery(e.target.value)}
                    placeholder="e.g. Banjara Hills, Hyderabad"
                  />
                  <Button type="button" variant="outline" onClick={searchPlaceOnMap} disabled={searchingMap}>
                    <Search className="h-4 w-4" aria-hidden="true" />
                    {searchingMap ? 'Finding...' : 'Find'}
                  </Button>
                </div>
                <LocationMap
                  center={{
                    lat: Number(latitude) || 17.4156,
                    lng: Number(longitude) || 78.4482,
                  }}
                  selectedPin={{
                    lat: Number(latitude) || 17.4156,
                    lng: Number(longitude) || 78.4482,
                  }}
                  interactivePin
                  onPinChange={(coords) => {
                    setLatitude(coords.lat.toFixed(6));
                    setLongitude(coords.lng.toFixed(6));
                    void reverseGeocode(coords.lat, coords.lng);
                  }}
                  heightClass="h-64"
                />
                <p className="text-xs text-fg-muted">
                  Click anywhere or drag the pin to place your shop accurately.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="shop-lat">Latitude</Label>
                  <Input
                    id="shop-lat"
                    value={latitude}
                    onChange={(e) => setLatitude(e.target.value)}
                    placeholder="17.4156"
                  />
                </div>
                <div>
                  <Label htmlFor="shop-lng">Longitude</Label>
                  <Input
                    id="shop-lng"
                    value={longitude}
                    onChange={(e) => setLongitude(e.target.value)}
                    placeholder="78.4482"
                  />
                </div>
              </div>

              <Button type="button" variant="outline" onClick={useGpsLocation}>
                <MapPin className="h-4 w-4" aria-hidden="true" />
                Autofill from GPS
              </Button>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <CardHeader>
                <CardTitle>Weekly Opening Hours</CardTitle>
                <CardDescription>Toggle any closed weekday or adjust timings.</CardDescription>
              </CardHeader>

              <div className="space-y-2">
                {hours.map((row, idx) => (
                  <div
                    key={row.weekday}
                    className="grid grid-cols-[100px_1fr_1fr_auto] items-center gap-2 rounded-control border border-border bg-surface-muted/30 px-3 py-2 text-sm"
                  >
                    <span className="font-medium">{WEEKDAY_LABELS[row.weekday]}</span>
                    <Input
                      type="time"
                      disabled={row.isClosed}
                      value={row.opensAt}
                      onChange={(e) => {
                        const next = [...hours];
                        next[idx] = { ...row, opensAt: e.target.value };
                        setHours(next);
                      }}
                      aria-label={`${WEEKDAY_LABELS[row.weekday]} open time`}
                    />
                    <Input
                      type="time"
                      disabled={row.isClosed}
                      value={row.closesAt}
                      onChange={(e) => {
                        const next = [...hours];
                        next[idx] = { ...row, closesAt: e.target.value };
                        setHours(next);
                      }}
                      aria-label={`${WEEKDAY_LABELS[row.weekday]} close time`}
                    />
                    <label className="flex items-center gap-1.5 text-xs text-fg-muted">
                      <input
                        type="checkbox"
                        checked={row.isClosed}
                        onChange={(e) => {
                          const next = [...hours];
                          next[idx] = { ...row, isClosed: e.target.checked };
                          setHours(next);
                        }}
                      />
                      Closed
                    </label>
                  </div>
                ))}
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <CardHeader>
                <CardTitle>Initial Resources &amp; Team</CardTitle>
                <CardDescription>
                  Define what gets booked (e.g. Station, Chair, Fitting Room). You can add more
                  resource types anytime.
                </CardDescription>
              </CardHeader>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="res-label">Display label</Label>
                  <Input
                    id="res-label"
                    value={primaryResourceLabel}
                    onChange={(e) => setPrimaryResourceLabel(e.target.value)}
                    placeholder="Fitting Room"
                  />
                </div>
                <div>
                  <Label htmlFor="res-code">Resource type code</Label>
                  <Input
                    id="res-code"
                    value={primaryResourceCode}
                    onChange={(e) =>
                      setPrimaryResourceCode(
                        e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'),
                      )
                    }
                    placeholder="fitting_room"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="res-count">Initial bookable units</Label>
                  <Input
                    id="res-count"
                    type="number"
                    min={1}
                    max={50}
                    value={initialResourceCount}
                    onChange={(e) => setInitialResourceCount(Number(e.target.value) || 1)}
                  />
                </div>
                <div>
                  <Label htmlFor="staff-count">Planned staff members</Label>
                  <Input
                    id="staff-count"
                    type="number"
                    min={1}
                    max={50}
                    value={initialStaffCount}
                    onChange={(e) => setInitialStaffCount(Number(e.target.value) || 1)}
                  />
                </div>
              </div>
            </div>
          )}

          <div className="mt-6 flex items-center justify-between gap-3 border-t border-border pt-4">
            <Button
              variant="outline"
              disabled={step === 1}
              onClick={() => setStep((prev) => Math.max(1, prev - 1) as Step)}
            >
              Back
            </Button>

            {step < 4 ? (
              <Button onClick={() => setStep((prev) => Math.min(4, prev + 1) as Step)}>
                Continue
              </Button>
            ) : (
              <Button disabled={submitting} onClick={handleSubmit}>
                {submitting ? 'Submitting...' : 'Submit for approval'}
              </Button>
            )}
          </div>
        </Card>
      </main>
    </div>
  );
}

