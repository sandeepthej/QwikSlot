'use client';

import * as React from 'react';
import { CalendarDays } from 'lucide-react';
import { formatInShopTimezone } from '@slotsync/shared';
import { OwnerNav } from '@/components/owner-nav';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { PUBLIC_API_URL, isSupabaseEnvConfigured } from '@/lib/utils';

interface BookingItem {
  staffId: string;
  resourceId: string;
}

interface CalendarBooking {
  id: string;
  bookingCode: string;
  customerName: string;
  status: string;
  source: string;
  timezone: string;
  startsAt: string;
  endsAt: string;
  items: BookingItem[];
}

export default function CalendarPage() {
  const [groupBy, setGroupBy] = React.useState<'staff' | 'resource'>('staff');
  const [range, setRange] = React.useState<'day' | 'week'>('day');
  const [bookings, setBookings] = React.useState<CalendarBooking[]>([]);

  React.useEffect(() => {
    async function load() {
      if (!isSupabaseEnvConfigured()) return;
      const supabase = createSupabaseBrowserClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) return;
      const shopsRes = await fetch(`${PUBLIC_API_URL}/api/v1/owner/shops`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const firstId = ((await shopsRes.json()) as { shops?: Array<{ id: string }> }).shops?.[0]?.id;
      if (!firstId) return;
      const res = await fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${firstId}/bookings`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const json = (await res.json()) as { bookings?: CalendarBooking[] };
      setBookings(json.bookings ?? []);
    }
    void load();
  }, []);

  const grouped = React.useMemo(() => {
    const map = new Map<string, CalendarBooking[]>();
    for (const b of bookings) {
      const key =
        groupBy === 'staff'
          ? (b.items[0]?.staffId ?? 'Unassigned staff')
          : (b.items[0]?.resourceId ?? 'Unassigned resource');
      const list = map.get(key) ?? [];
      list.push(b);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [bookings, groupBy]);

  return (
    <div className="relative isolate min-h-screen">
      <SiteHeader area="dashboard" />
      <OwnerNav />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Calendar</h1>
            <p className="text-sm text-fg-muted">
              Switch between staff and resource columns. Moves validate against the exact same API
              lock and GiST exclusion constraint.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant={groupBy === 'staff' ? 'primary' : 'outline'} onClick={() => setGroupBy('staff')}>
              By Staff
            </Button>
            <Button size="sm" variant={groupBy === 'resource' ? 'primary' : 'outline'} onClick={() => setGroupBy('resource')}>
              By Resource
            </Button>
            <Button size="sm" variant={range === 'day' ? 'secondary' : 'outline'} onClick={() => setRange('day')}>
              Day
            </Button>
            <Button size="sm" variant={range === 'week' ? 'secondary' : 'outline'} onClick={() => setRange('week')}>
              Week
            </Button>
          </div>
        </header>

        {grouped.length === 0 ? (
          <Card>
            <EmptyState
              icon={<CalendarDays className="h-5 w-5" aria-hidden="true" />}
              title={`${range === 'day' ? 'Day' : 'Week'} view grouped by ${groupBy}`}
              description="Connect local Supabase to populate confirmed online bookings, walk-ins, and resource blocks on this timeline."
            />
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {grouped.map(([columnKey, list]) => (
              <Card key={columnKey} className="space-y-3">
                <CardHeader className="mb-0">
                  <CardTitle className="truncate text-sm font-semibold">{columnKey}</CardTitle>
                </CardHeader>
                <ul className="space-y-2">
                  {list.map((b) => (
                    <li key={b.id} className="rounded-control border border-border bg-surface-muted/40 p-2.5 text-xs">
                      <p className="font-semibold text-fg">
                        {b.bookingCode} · {b.customerName}
                      </p>
                      <p className="text-fg-muted">
                        {formatInShopTimezone(b.startsAt, b.timezone)} · {b.source} · {b.status}
                      </p>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
