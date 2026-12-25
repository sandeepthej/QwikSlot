import {
  AccountExperience,
  type AccountBookingItem,
} from '@/components/account-experience';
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

  const bookingItems: AccountBookingItem[] = bookings.map((booking) => {
    const shop = Array.isArray(booking.shops) ? booking.shops[0] : booking.shops;
    return {
      id: booking.id,
      booking_code: booking.booking_code,
      status: booking.status,
      starts_at: booking.starts_at,
      total_price_paise: booking.total_price_paise,
      shopName: shop?.name ?? 'Shop',
      shopSlug: shop?.slug ?? '',
    };
  });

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

      <div className="relative z-10">
        <AccountExperience
          userName={profile?.fullName || 'Guest'}
          userEmail={profile?.email ?? null}
          userPhone={profile?.phone ?? null}
          userRole={profile?.role ?? 'customer'}
          bookings={bookingItems}
        />
      </div>
    </div>
  );
}
