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
    <div className="min-h-screen bg-[#f5f6f8] text-slate-900 transition-colors duration-300 dark:bg-slate-950 dark:text-slate-100">
      <AccountExperience
        userName={profile?.fullName || 'Guest'}
        userEmail={profile?.email ?? null}
        userPhone={profile?.phone ?? null}
        userRole={profile?.role ?? 'customer'}
        bookings={bookingItems}
      />
    </div>
  );
}
