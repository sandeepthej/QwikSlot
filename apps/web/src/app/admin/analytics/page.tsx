'use client';

import * as React from 'react';
import { formatInrFromPaise } from '@slotsync/shared';
import { AdminNav } from '@/components/admin-nav';
import { SiteHeader } from '@/components/site-header';
import { Card } from '@/components/ui/card';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { PUBLIC_API_URL, isSupabaseEnvConfigured } from '@/lib/utils';

export default function AdminAnalyticsPage() {
  const [totals, setTotals] = React.useState({
    shops: 0,
    bookings: 0,
    completed: 0,
    cancelled: 0,
    noShow: 0,
    online: 0,
    walkin: 0,
    grossBookedPaise: 0,
    openComplaints: 0,
  });

  React.useEffect(() => {
    async function load() {
      if (!isSupabaseEnvConfigured()) return;
      const supabase = createSupabaseBrowserClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) return;
      const res = await fetch(`${PUBLIC_API_URL}/api/v1/admin/analytics`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const json = (await res.json()) as { totals?: typeof totals };
      if (json.totals) setTotals(json.totals);
    }
    void load();
  }, []);

  return (
    <div className="relative isolate min-h-screen">
      <SiteHeader area="admin" />
      <AdminNav />
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header>
          <h1 className="text-2xl font-bold tracking-tight">Platform Analytics</h1>
          <p className="text-sm text-fg-muted">Live totals matching the PostgreSQL ledger.</p>
        </header>
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <p className="text-xs uppercase text-fg-muted">Total Bookings</p>
            <p className="mt-2 text-3xl font-bold">{totals.bookings}</p>
          </Card>
          <Card>
            <p className="text-xs uppercase text-fg-muted">Online / Walk-in</p>
            <p className="mt-2 text-3xl font-bold">{totals.online} / {totals.walkin}</p>
          </Card>
          <Card>
            <p className="text-xs uppercase text-fg-muted">Gross Booked</p>
            <p className="mt-2 text-3xl font-bold text-status-available">
              {formatInrFromPaise(totals.grossBookedPaise)}
            </p>
          </Card>
          <Card>
            <p className="text-xs uppercase text-fg-muted">Open Tickets</p>
            <p className="mt-2 text-3xl font-bold text-status-occupied">{totals.openComplaints}</p>
          </Card>
        </section>
      </main>
    </div>
  );
}
