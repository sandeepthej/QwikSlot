'use client';

import * as React from 'react';
import Link from 'next/link';
import { Activity, Boxes, ListOrdered, Minus, Plus, SlidersHorizontal } from 'lucide-react';
import type { QuickCapacityDuration } from '@slotsync/shared';
import { OwnerNav } from '@/components/owner-nav';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { PUBLIC_API_URL, isSupabaseEnvConfigured } from '@/lib/utils';

export default function LiveTodayPage() {
  const [shopId, setShopId] = React.useState<string | null>(null);
  const [primaryResourceTypeId, setPrimaryResourceTypeId] = React.useState<string | null>(null);
  const [counts, setCounts] = React.useState({
    available: 0,
    occupied: 0,
    booked: 0,
    blocked: 0,
    queueLength: 0,
  });
  const [totalUnits, setTotalUnits] = React.useState(0);
  const [onlineCapacity, setOnlineCapacity] = React.useState(0);
  const [duration, setDuration] = React.useState<QuickCapacityDuration>('2h');
  const [capNote, setCapNote] = React.useState<string | null>(null);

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
      setShopId(firstId);

      const [boardRes, queueRes, typesRes] = await Promise.all([
        fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${firstId}/board`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        }),
        fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${firstId}/queue`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        }),
        fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${firstId}/resource-types`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        }),
      ]);
      const board = ((await boardRes.json()) as { resources?: Array<{ derivedStatus: string }> }).resources ?? [];
      const queue = ((await queueRes.json()) as { queue?: unknown[] }).queue ?? [];
      const types = ((await typesRes.json()) as { resourceTypes?: Array<{ id: string; isStaff: boolean }> }).resourceTypes ?? [];
      const primaryType = types.find((t) => !t.isStaff);

      setCounts({
        available: board.filter((r) => r.derivedStatus === 'available').length,
        occupied: board.filter((r) => r.derivedStatus === 'occupied').length,
        booked: board.filter((r) => r.derivedStatus === 'booked').length,
        blocked: board.filter((r) => r.derivedStatus === 'blocked' || r.derivedStatus === 'maintenance').length,
        queueLength: queue.length,
      });

      if (primaryType) {
        setPrimaryResourceTypeId(primaryType.id);
        const capRes = await fetch(
          `${PUBLIC_API_URL}/api/v1/owner/shops/${firstId}/capacity?resourceTypeId=${encodeURIComponent(primaryType.id)}`,
          { headers: { Authorization: `Bearer ${session.access_token}` } },
        );
        const capJson = (await capRes.json()) as {
          summary?: { totalUnits: number; onlineCapacity: number };
        };
        if (capJson.summary) {
          setTotalUnits(capJson.summary.totalUnits);
          setOnlineCapacity(capJson.summary.onlineCapacity);
        }
      }
    }
    void load();
  }, []);

  async function persistQuickCapacity(nextOnline: number, nextDuration: QuickCapacityDuration) {
    setOnlineCapacity(nextOnline);
    setDuration(nextDuration);
    if (!shopId || !primaryResourceTypeId || !isSupabaseEnvConfigured()) {
      setCapNote('Connect local Supabase to persist online capacity limits.');
      return;
    }
    const supabase = createSupabaseBrowserClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) return;

    const res = await fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${shopId}/capacity/quick`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        resourceTypeId: primaryResourceTypeId,
        onlineCapacity: nextOnline,
        duration: nextDuration,
        mode: 'auto_release',
      }),
    });
    const json = (await res.json()) as {
      error?: { message?: string };
      summary?: { totalUnits: number; onlineCapacity: number };
    };
    if (!res.ok) {
      setCapNote(json.error?.message ?? 'Could not save capacity setting.');
      return;
    }
    if (json.summary) {
      setTotalUnits(json.summary.totalUnits);
      setOnlineCapacity(json.summary.onlineCapacity);
    }
    setCapNote(`Saved: ${nextOnline} of ${totalUnits} units open online for ${nextDuration}.`);
  }

  return (
    <div className="relative isolate min-h-screen">
      <SiteHeader area="dashboard" />
      <OwnerNav />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header className="space-y-1">
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Activity className="h-6 w-6 text-accent" aria-hidden="true" />
            Live Today
          </h1>
          <p className="text-sm text-fg-muted">
            Realtime counter view of active resources, dynamic capacity, and walk-in queue.
          </p>
        </header>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5" aria-label="Live metrics">
          <Card>
            <p className="text-xs font-medium uppercase text-fg-muted">Available</p>
            <p className="mt-2 text-3xl font-bold text-status-available">{counts.available}</p>
          </Card>
          <Card>
            <p className="text-xs font-medium uppercase text-fg-muted">Occupied</p>
            <p className="mt-2 text-3xl font-bold text-status-occupied">{counts.occupied}</p>
          </Card>
          <Card>
            <p className="text-xs font-medium uppercase text-fg-muted">Booked</p>
            <p className="mt-2 text-3xl font-bold text-status-booked">{counts.booked}</p>
          </Card>
          <Card>
            <p className="text-xs font-medium uppercase text-fg-muted">Blocked</p>
            <p className="mt-2 text-3xl font-bold text-status-blocked">{counts.blocked}</p>
          </Card>
          <Card>
            <p className="text-xs font-medium uppercase text-fg-muted">In Queue</p>
            <p className="mt-2 text-3xl font-bold text-accent">{counts.queueLength}</p>
          </Card>
        </section>

        <Card className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-base font-semibold text-fg">
              <SlidersHorizontal className="h-4 w-4 text-accent" aria-hidden="true" />
              Online capacity: {onlineCapacity} of {totalUnits} units
            </h2>
            <p className="text-xs text-fg-muted">
              Protecting {Math.max(0, totalUnits - onlineCapacity)} unit(s) for walk-ins. Unused
              protected capacity auto-releases safely when idle.
            </p>
            {capNote && <p className="text-xs font-medium text-accent">{capNote}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              aria-label="Decrease online capacity"
              onClick={() => void persistQuickCapacity(Math.max(0, onlineCapacity - 1), duration)}
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </Button>
            <span className="w-8 text-center text-sm font-bold">{onlineCapacity}</span>
            <Button
              size="sm"
              variant="outline"
              aria-label="Increase online capacity"
              onClick={() =>
                void persistQuickCapacity(
                  totalUnits > 0 ? Math.min(totalUnits, onlineCapacity + 1) : onlineCapacity + 1,
                  duration,
                )
              }
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </Button>

            <select
              value={duration}
              onChange={(e) =>
                void persistQuickCapacity(onlineCapacity, e.target.value as QuickCapacityDuration)
              }
              aria-label="Protection duration"
              className="tap-target rounded-control border border-border bg-surface px-3 text-xs font-medium"
            >
              <option value="1h">Next 1 hour</option>
              <option value="2h">Next 2 hours</option>
              <option value="4h">Next 4 hours</option>
              <option value="rest_of_day">Rest of day</option>
            </select>

            <Link
              href="/dashboard/capacity"
              className="tap-target inline-flex items-center rounded-control border border-border px-3 text-xs font-semibold hover:bg-surface-muted"
            >
              Rule editor
            </Link>
          </div>
        </Card>

        <div className="grid gap-4 sm:grid-cols-2">
          <Link href="/dashboard/board">
            <Card className="h-full transition-colors hover:border-accent">
              <CardHeader className="mb-0">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Boxes className="h-4 w-4 text-accent" aria-hidden="true" />
                  Open Resource Board
                </CardTitle>
                <CardDescription>Block/unblock stations with conflict protection.</CardDescription>
              </CardHeader>
            </Card>
          </Link>
          <Link href="/dashboard/queue">
            <Card className="h-full transition-colors hover:border-accent">
              <CardHeader className="mb-0">
                <CardTitle className="flex items-center gap-2 text-base">
                  <ListOrdered className="h-4 w-4 text-accent" aria-hidden="true" />
                  Open Walk-in Queue
                </CardTitle>
                <CardDescription>Register walk-ins, start, complete, extend, or mark no-show.</CardDescription>
              </CardHeader>
            </Card>
          </Link>
        </div>
      </main>
    </div>
  );
}
