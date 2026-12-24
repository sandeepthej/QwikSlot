import Link from 'next/link';
import { CalendarDays, Sparkles } from 'lucide-react';
import { formatInrFromPaise } from '@slotsync/shared';
import { NearbyShopsExplorer } from '@/components/nearby-shops-explorer';
import { SiteHeader } from '@/components/site-header';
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
    <div className="relative min-h-screen overflow-hidden bg-slate-100 transition-colors duration-300 dark:bg-slate-950">
      {/* Full-bleed luxury spa/salon background photo */}
      <img
        src="/images/customer-dashboard-bg.jpg"
        alt=""
        aria-hidden="true"
        fetchPriority="high"
        className="pointer-events-none fixed inset-0 h-full w-full scale-[1.02] object-cover object-center brightness-[1.02] contrast-[1.03] saturate-[1.05] transition-[filter] duration-500 dark:brightness-[0.4] dark:contrast-[1.12] dark:saturate-[1.08]"
      />

      {/* Dual-mode luminous veil */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-gradient-to-b from-white/55 via-white/35 to-white/65 transition-colors duration-500 dark:from-slate-950/65 dark:via-slate-950/45 dark:to-slate-950/75"
      />

      {/* Soft ambient floating glow orbs */}
      <div
        aria-hidden="true"
        className="ambient-orb pointer-events-none fixed -top-20 left-[10%] h-80 w-80 rounded-full bg-teal-300/30 blur-3xl dark:bg-teal-400/20"
      />
      <div
        aria-hidden="true"
        className="ambient-orb-slow pointer-events-none fixed -bottom-24 right-[8%] h-80 w-80 rounded-full bg-rose-300/25 blur-3xl dark:bg-cyan-400/15"
      />

      <div className="relative z-10 flex min-h-screen flex-col">
        <SiteHeader
          area="account"
          variant="overlay"
          userEmail={profile?.email ?? profile?.phone ?? 'Account'}
          userRole={profile?.role}
        />

        <main className="mx-auto w-full max-w-6xl space-y-8 px-4 pb-14 pt-24 sm:px-6">
          {/* Welcome Hero Banner */}
          <header className="relative overflow-hidden rounded-3xl border border-white/80 bg-white/70 p-6 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.16),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-2xl sm:p-7 dark:border-white/20 dark:bg-slate-900/55 dark:shadow-[0_20px_50px_-15px_rgba(0,0,0,0.55)]">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-500/25 bg-teal-500/10 px-3 py-0.5 text-xs font-semibold text-teal-800 dark:border-teal-300/35 dark:bg-teal-400/15 dark:text-teal-200">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  Customer Dashboard
                </span>
                <h1 className="text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
                  Welcome, {profile?.fullName || 'Guest'}
                </h1>
                <p className="text-sm text-slate-700 dark:text-slate-200">
                  Discover approved salons, barbers &amp; studios near you and manage live bookings.
                  {profile?.phone ? ` Signed in with ${profile.phone}.` : ''}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <div className="rounded-2xl border border-white/80 bg-white/80 px-4 py-2.5 text-center shadow-sm backdrop-blur-md dark:border-white/15 dark:bg-slate-950/55">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    My Bookings
                  </p>
                  <p className="text-xl font-bold text-teal-700 dark:text-teal-300">
                    {bookings.length}
                  </p>
                </div>
              </div>
            </div>
          </header>

          {/* Nearby Shops + Interactive Map */}
          <NearbyShopsExplorer />

          {/* My Bookings Glass Card */}
          <section
            aria-label="My Bookings"
            className="relative overflow-hidden rounded-3xl border border-white/80 bg-white/75 p-6 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-2xl dark:border-white/20 dark:bg-slate-900/55 dark:shadow-[0_24px_60px_-15px_rgba(0,0,0,0.6)]"
          >
            <div className="mb-4">
              <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                My Bookings
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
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
                {bookings.map((booking) => {
                  const shop = Array.isArray(booking.shops) ? booking.shops[0] : booking.shops;
                  return (
                    <div
                      key={booking.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/75 bg-white/70 px-4 py-3 text-sm shadow-sm backdrop-blur-md transition hover:-translate-y-0.5 hover:bg-white dark:border-white/15 dark:bg-slate-950/50 dark:hover:bg-slate-900/80"
                    >
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {shop?.name ?? 'Shop'} · <code>{booking.booking_code}</code>
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {new Date(booking.starts_at).toLocaleString('en-IN')} ·{' '}
                          {formatInrFromPaise(booking.total_price_paise)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="rounded-full border border-teal-500/25 bg-teal-500/10 px-2.5 py-0.5 text-xs font-semibold capitalize text-teal-800 dark:border-teal-300/30 dark:text-teal-200">
                          {booking.status.replace('_', ' ')}
                        </span>
                        <Link
                          href={`/b/${booking.booking_code}`}
                          className="gloss-btn rounded-xl bg-gradient-to-r from-teal-600 to-emerald-500 px-3 py-1.5 text-xs font-semibold text-white shadow-sm dark:from-teal-300 dark:to-emerald-300 dark:text-[#04211e]"
                        >
                          Manage
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
