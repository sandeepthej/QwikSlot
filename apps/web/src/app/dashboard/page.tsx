import Link from 'next/link';
import { Armchair, CheckCircle2, Circle, Plus, Store } from 'lucide-react';
import { RESOURCE_STATES } from '@slotsync/shared';
import { OwnerNav } from '@/components/owner-nav';
import { SiteHeader } from '@/components/site-header';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ResourceStatusBadge } from '@/components/ui/feedback';
import { getCurrentSessionProfile } from '@/lib/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseEnvConfigured } from '@/lib/utils';

interface ShopRow {
  id: string;
  slug: string;
  name: string;
  category: string;
  status: string;
  timezone: string;
  review_note: string | null;
}

export default async function DashboardPage() {
  const profile = await getCurrentSessionProfile();
  let shops: ShopRow[] = [];
  let serviceCount = 0;
  let staffCount = 0;
  let resourceCount = 0;

  if (isSupabaseEnvConfigured() && profile) {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase
      .from('shops')
      .select('id, slug, name, category, status, timezone, review_note')
      .order('created_at', { ascending: false });
    shops = (data as ShopRow[] | null) ?? [];

    const activeShop = shops[0];
    if (activeShop) {
      const [svc, stf, res] = await Promise.all([
        supabase.from('services').select('id', { count: 'exact', head: true }).eq('shop_id', activeShop.id).eq('active', true),
        supabase.from('staff').select('id', { count: 'exact', head: true }).eq('shop_id', activeShop.id).eq('active', true),
        supabase.from('resources').select('id', { count: 'exact', head: true }).eq('shop_id', activeShop.id).eq('active', true),
      ]);
      serviceCount = svc.count ?? 0;
      staffCount = stf.count ?? 0;
      resourceCount = res.count ?? 0;
    }
  }

  const primaryShop = shops[0];
  const checklist = [
    { done: primaryShop?.status === 'approved', label: 'Shop approved by Super Admin', href: '/dashboard/onboarding' },
    { done: serviceCount > 0, label: 'Add services & combos', href: '/dashboard/services' },
    { done: staffCount > 0, label: 'Add staff members', href: '/dashboard/staff' },
    { done: resourceCount > 0, label: 'Verify bookable resources', href: '/dashboard/resources' },
    { done: primaryShop?.status === 'approved', label: 'Print QR code & share booking link', href: '/dashboard/qr' },
  ];

  return (
    <div className="relative isolate min-h-screen">
      <SiteHeader area="dashboard" userEmail={profile?.email} userRole={profile?.role} />
      <OwnerNav />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight">Shop Operations</h1>
            <p className="text-sm text-fg-muted">
              Welcome back, {profile?.fullName ?? 'Owner'} — configure your shop, staff, services,
              and resources.
            </p>
          </div>
          <Link
            href="/dashboard/onboarding"
            className="tap-target inline-flex items-center gap-2 rounded-control bg-accent px-4 text-sm font-medium text-accent-fg transition-colors hover:bg-accent-hover"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Register shop
          </Link>
        </header>

        {primaryShop && primaryShop.status !== 'approved' && (
          <div
            role="status"
            className="rounded-card border border-status-occupied/40 bg-status-occupied-soft px-4 py-3 text-sm text-status-occupied"
          >
            <strong>Review status: {primaryShop.status}.</strong>{' '}
            {primaryShop.review_note
              ? primaryShop.review_note
              : 'Your shop stays hidden from public discovery until a Super Admin approves it.'}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Your shops ({shops.length})</CardTitle>
              <CardDescription>
                Row level security ensures strict isolation across shops.
              </CardDescription>
            </CardHeader>

            {shops.length === 0 ? (
              <EmptyState
                icon={<Store className="h-5 w-5" aria-hidden="true" />}
                title="No shop registered yet"
                description="Use the Setup Wizard to submit your shop details, hours, and initial resources."
                action={
                  <Link
                    href="/dashboard/onboarding"
                    className="tap-target inline-flex items-center rounded-control bg-accent px-4 text-sm font-medium text-accent-fg"
                  >
                    Start Setup Wizard
                  </Link>
                }
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {shops.map((shop) => (
                  <div
                    key={shop.id}
                    className="rounded-control border border-border bg-surface-muted/40 p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-fg">{shop.name}</h3>
                      <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-xs font-medium capitalize text-fg-muted">
                        {shop.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-fg-muted">
                      /s/{shop.slug} · {shop.category} · {shop.timezone}
                    </p>
                    {shop.status === 'approved' && (
                      <Link
                        href={`/s/${shop.slug}`}
                        className="mt-3 inline-block text-xs font-semibold text-accent hover:underline"
                      >
                        Open public page →
                      </Link>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Setup Checklist</CardTitle>
              <CardDescription>Complete these steps to go live.</CardDescription>
            </CardHeader>
            <ul className="space-y-2.5">
              {checklist.map((item) => (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    className="flex items-center gap-2.5 rounded-control px-2 py-1.5 text-sm transition-colors hover:bg-surface-muted"
                  >
                    {item.done ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-status-available" aria-hidden="true" />
                    ) : (
                      <Circle className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden="true" />
                    )}
                    <span className={item.done ? 'text-fg-muted line-through' : 'text-fg'}>
                      {item.label}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Armchair className="h-4 w-4 text-accent" aria-hidden="true" />
              Resource status legend
            </CardTitle>
          </CardHeader>
          <div className="flex flex-wrap gap-2">
            {RESOURCE_STATES.map((state) => (
              <ResourceStatusBadge
                key={state}
                state={state}
                label={state.charAt(0).toUpperCase() + state.slice(1)}
              />
            ))}
          </div>
        </Card>
      </main>
    </div>
  );
}
