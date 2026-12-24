import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Clock, ExternalLink, MapPin, Phone, Scissors, Users } from 'lucide-react';
import { WEEKDAY_LABELS, formatInrFromPaise } from '@slotsync/shared';
import { GlossyBackdrop } from '@/components/glossy-backdrop';
import { LocationMap } from '@/components/location-map';
import { SiteHeader } from '@/components/site-header';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseEnvConfigured } from '@/lib/utils';

export const dynamic = 'force-dynamic';

interface PublicShopPageProps {
  params: Promise<{ 'shop-slug': string }>;
}

export default async function PublicShopPage({ params }: PublicShopPageProps) {
  const { 'shop-slug': slug } = await params;

  if (!isSupabaseEnvConfigured()) {
    notFound();
  }

  const supabase = await createSupabaseServerClient();

  // Reads strictly from security-invoker=false view filtered to status = 'approved'.
  const { data: shop } = await supabase
    .from('public_approved_shops')
    .select(
      'id, slug, name, category, description, phone, address_line, city, state, postal_code, timezone',
    )
    .eq('slug', slug)
    .maybeSingle();

  if (!shop) {
    notFound();
  }

  const [hoursRes, servicesRes, staffRes, coordsRes] = await Promise.all([
    supabase
      .from('public_approved_shop_hours')
      .select('weekday, opens_at, closes_at, is_closed')
      .eq('shop_id', shop.id)
      .order('weekday'),
    supabase
      .from('public_approved_services')
      .select(
        'id, category, name, description, price_paise, duration_minutes, required_resource_type_label, is_combo',
      )
      .eq('shop_id', shop.id)
      .order('sort_order'),
    supabase
      .from('public_approved_staff')
      .select('id, name, bio')
      .eq('shop_id', shop.id)
      .order('name'),
    supabase.rpc('find_nearby_approved_shops', {
      p_lat: null,
      p_lng: null,
      p_radius_km: 500,
      p_category: null,
      p_city: null,
      p_max_price_paise: null,
    }),
  ]);

  const matchedCoord = (
    (coordsRes.data as Array<{ slug: string; latitude: number | null; longitude: number | null }> | null) ??
    []
  ).find((row) => row.slug === slug);
  const shopLat = typeof matchedCoord?.latitude === 'number' ? matchedCoord.latitude : null;
  const shopLng = typeof matchedCoord?.longitude === 'number' ? matchedCoord.longitude : null;

  const servicesByCategory = new Map<
    string,
    Array<{
      id: string;
      name: string;
      description: string;
      price_paise: number;
      duration_minutes: number;
      required_resource_type_label: string;
      is_combo: boolean;
    }>
  >();

  for (const svc of servicesRes.data ?? []) {
    const key = String(svc.category);
    const list = servicesByCategory.get(key) ?? [];
    list.push({
      id: String(svc.id),
      name: String(svc.name),
      description: String(svc.description ?? ''),
      price_paise: Number(svc.price_paise),
      duration_minutes: Number(svc.duration_minutes),
      required_resource_type_label: String(svc.required_resource_type_label),
      is_combo: Boolean(svc.is_combo),
    });
    servicesByCategory.set(key, list);
  }

  return (
    <div className="relative isolate min-h-screen">
      <GlossyBackdrop imageSrc="/images/book-boutique-bg.webp" />
      <SiteHeader area="public" />

      <main className="relative z-10 mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        <section className="rounded-3xl border border-white/80 bg-white/75 p-6 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.16),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl sm:p-8 dark:border-white/15 dark:bg-slate-900/65 dark:shadow-[0_20px_50px_-15px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.2)]">
          <div className="space-y-3">
            <span className="inline-block rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold capitalize text-accent">
              {String(shop.category)}
            </span>
            <h1 className="text-3xl font-bold tracking-tight">{String(shop.name)}</h1>
            {shop.description && <p className="text-sm text-fg-muted">{String(shop.description)}</p>}
            <div className="flex flex-wrap gap-4 pt-1 text-sm text-fg-muted">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-accent" aria-hidden="true" />
                {String(shop.address_line)}, {String(shop.city)}, {String(shop.state)}{' '}
                {String(shop.postal_code)}
              </span>
              {shop.phone && (
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="h-4 w-4 text-accent" aria-hidden="true" />
                  {String(shop.phone)}
                </span>
              )}
            </div>
            <div className="pt-2">
              <Link
                href={`/s/${String(shop.slug)}/book`}
                className="gloss-btn tap-target inline-flex items-center justify-center rounded-xl bg-accent px-6 text-sm font-semibold text-accent-fg shadow-md transition-all hover:bg-accent-hover"
              >
                Book appointment
              </Link>
            </div>
          </div>
        </section>

        {shopLat !== null && shopLng !== null && (
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <MapPin className="h-4 w-4 text-accent" aria-hidden="true" />
                Location
              </CardTitle>
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${shopLat},${shopLng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
              >
                Get directions
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
            <LocationMap
              center={{ lat: shopLat, lng: shopLng }}
              zoom={15}
              heightClass="h-56"
              markers={[
                {
                  id: String(shop.id),
                  lat: shopLat,
                  lng: shopLng,
                  title: String(shop.name),
                  subtitle: `${String(shop.address_line)}, ${String(shop.city)}`,
                },
              ]}
            />
          </Card>
        )}

        <section className="space-y-4">
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <Scissors className="h-5 w-5 text-accent" aria-hidden="true" />
            Services
          </h2>

          {Array.from(servicesByCategory.entries()).map(([category, items]) => (
            <Card key={category}>
              <CardHeader className="mb-2">
                <CardTitle className="text-base">{category}</CardTitle>
              </CardHeader>
              <ul className="divide-y divide-border">
                {items.map((svc) => (
                  <li key={svc.id} className="flex items-start justify-between gap-4 py-3">
                    <div>
                      <p className="font-medium text-fg">
                        {svc.name}{' '}
                        {svc.is_combo && (
                          <span className="ml-1 rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold uppercase text-accent">
                            Combo
                          </span>
                        )}
                      </p>
                      {svc.description && (
                        <p className="mt-0.5 text-xs text-fg-muted">{svc.description}</p>
                      )}
                      <p className="mt-1 text-xs text-fg-muted">
                        {svc.duration_minutes} min · {svc.required_resource_type_label}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold text-fg">
                      {formatInrFromPaise(svc.price_paise)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </section>

        <div className="grid gap-6 sm:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Users className="h-4 w-4 text-accent" aria-hidden="true" />
                Team
              </CardTitle>
              <CardDescription>Professionals at this shop</CardDescription>
            </CardHeader>
            <ul className="space-y-3">
              {(staffRes.data ?? []).map((st) => (
                <li key={String(st.id)}>
                  <p className="text-sm font-medium text-fg">{String(st.name)}</p>
                  {st.bio && <p className="text-xs text-fg-muted">{String(st.bio)}</p>}
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Clock className="h-4 w-4 text-accent" aria-hidden="true" />
                Opening Hours
              </CardTitle>
              <CardDescription>{String(shop.timezone)}</CardDescription>
            </CardHeader>
            <ul className="space-y-1.5 text-sm">
              {(hoursRes.data ?? []).map((h) => (
                <li key={Number(h.weekday)} className="flex justify-between gap-2">
                  <span className="text-fg-muted">{WEEKDAY_LABELS[Number(h.weekday)]}</span>
                  <span className="font-medium text-fg">
                    {h.is_closed
                      ? 'Closed'
                      : `${String(h.opens_at).slice(0, 5)} – ${String(h.closes_at).slice(0, 5)}`}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </main>
    </div>
  );
}

