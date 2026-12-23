import Link from 'next/link';
import { CalendarDays } from 'lucide-react';
import { formatInrFromPaise } from '@slotsync/shared';
import { NearbyShopsExplorer } from '@/components/nearby-shops-explorer';
import { SiteHeader } from '@/components/site-header';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { getCurrentSessionProfile } from '@/lib/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseEnvConfigured } from '@/lib/utils';

interface BookingSummaryRow {
  id: string;
  booking_code: string;
  status: string;
  starts_at: string;
  total_price_paise: number;
  shops: { name: string; slug: string } | { name: string; slug: string }[] | null;
}

export default async function AccountPage() {
  const profile = await getCurrentSessionProfile();
  let bookings: BookingSummaryRow[] = [];

  if (isSupabaseEnvConfigured() && profile) {
    const supabase = await createSupabaseServerClient();
    const { data: customer } = await supabase
      .from('customers')
      .select('id')
      .eq('profile_id', profile.id)
      .maybeSingle();

    if (customer?.id) {
      const { data } = await supabase
        .from('bookings')
        .select('id, booking_code, status, starts_at, total_price_paise, shops(name, slug)')
        .eq('customer_id', customer.id)
        .order('starts_at', { ascending: false })
        .limit(20);
      bookings = (data as BookingSummaryRow[] | null) ?? [];
    }
  }

  return (
    <div className="min-h-screen bg-bg">
      <SiteHeader
        area="account"
        userEmail={profile?.email ?? profile?.phone ?? 'Account'}
        userRole={profile?.role}
      />

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
        <header className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">
            Welcome, {profile?.fullName || 'Customer'}
          </h1>
          <p className="text-sm text-fg-muted">
            Find approved shops near your location and manage your appointments.
            {profile?.phone ? ` Signed in with ${profile.phone}.` : ''}
          </p>
        </header>

        <NearbyShopsExplorer />

        <Card>
          <CardHeader>
            <CardTitle>My Bookings</CardTitle>
            <CardDescription>
              Your upcoming and past appointments with manage links and receipts.
            </CardDescription>
          </CardHeader>

          {bookings.length === 0 ? (
            <EmptyState
              icon={<CalendarDays className="h-5 w-5" aria-hidden="true" />}
              title="No bookings yet"
              description="Pick a shop above to book your first live open slot."
            />
          ) : (
            <div className="space-y-3">
              {bookings.map((booking) => {
                const shop = Array.isArray(booking.shops) ? booking.shops[0] : booking.shops;
                return (
                  <div
                    key={booking.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-border bg-surface-muted/30 px-4 py-3 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-fg">
                        {shop?.name ?? 'Shop'} · <code>{booking.booking_code}</code>
                      </p>
                      <p className="text-xs text-fg-muted">
                        {new Date(booking.starts_at).toLocaleString('en-IN')} ·{' '}
                        {formatInrFromPaise(booking.total_price_paise)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs font-medium capitalize text-fg-muted">
                        {booking.status.replace('_', ' ')}
                      </span>
                      <Link
                        href={`/b/${booking.booking_code}`}
                        className="text-xs font-semibold text-accent hover:underline"
                      >
                        Manage
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
