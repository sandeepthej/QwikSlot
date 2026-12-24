'use client';

import * as React from 'react';
import { Boxes } from 'lucide-react';
import type { ResourceState } from '@slotsync/shared';
import { OwnerNav } from '@/components/owner-nav';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ResourceStatusBadge } from '@/components/ui/feedback';
import { Input, Label } from '@/components/ui/input';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { PUBLIC_API_URL, isSupabaseEnvConfigured } from '@/lib/utils';

interface BoardCard {
  resourceId: string;
  name: string;
  derivedStatus: ResourceState;
  activeBlock: { id: string; kind: 'manual' | 'maintenance'; reason: string } | null;
  currentBookingCode: string | null;
  nextBookingCode: string | null;
}

interface AffectedBooking {
  bookingCode: string;
  customerName: string;
  status: string;
}

export default function ResourceBoardPage() {
  const [shopId, setShopId] = React.useState<string | null>(null);
  const [cards, setCards] = React.useState<BoardCard[]>([]);
  const [selectedResourceId, setSelectedResourceId] = React.useState('');
  const [kind, setKind] = React.useState<'manual' | 'maintenance'>('manual');
  const [reason, setReason] = React.useState('');
  const [hours, setHours] = React.useState(2);
  const [conflicts, setConflicts] = React.useState<AffectedBooking[]>([]);
  const [message, setMessage] = React.useState<string | null>(null);

  const loadBoard = React.useCallback(async () => {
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

    const boardRes = await fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${firstId}/board`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    const data = ((await boardRes.json()) as { resources?: BoardCard[] }).resources ?? [];
    setCards(data);
    if (data[0] && !selectedResourceId) setSelectedResourceId(data[0].resourceId);
  }, [selectedResourceId]);

  React.useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  async function handleBlock(e: React.FormEvent) {
    e.preventDefault();
    setConflicts([]);
    setMessage(null);
    if (!shopId || !isSupabaseEnvConfigured()) {
      setMessage('Connect local Supabase to manage live resource blocks.');
      return;
    }
    const supabase = createSupabaseBrowserClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) return;

    const now = new Date();
    const ends = new Date(now.getTime() + hours * 3_600_000);
    const res = await fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${shopId}/blocks`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        resourceId: selectedResourceId,
        startsAt: now.toISOString(),
        endsAt: ends.toISOString(),
        kind,
        reason,
      }),
    });
    const json = (await res.json()) as {
      error?: { code?: string; message?: string };
      affectedBookings?: AffectedBooking[];
    };
    if (res.status === 409 && json.affectedBookings) {
      setConflicts(json.affectedBookings);
      setMessage('Block refused: resolve overlapping bookings first.');
      return;
    }
    if (!res.ok) {
      setMessage(json.error?.message ?? 'Could not create block.');
      return;
    }
    setReason('');
    setMessage('Resource blocked and affected slots removed for customers.');
    void loadBoard();
  }

  return (
    <div className="relative isolate min-h-screen">
      <SiteHeader area="dashboard" />
      <OwnerNav />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header>
          <h1 className="text-2xl font-bold tracking-tight">Live Resource Board</h1>
          <p className="text-sm text-fg-muted">
            Statuses are derived live from blocks and active allocations. Blocking never cancels
            bookings automatically.
          </p>
        </header>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-2">
            {cards.length === 0 ? (
              <Card className="sm:col-span-2">
                <EmptyState
                  icon={<Boxes className="h-5 w-5" aria-hidden="true" />}
                  title="No live resources loaded"
                  description="Connect local Supabase to view derived statuses for your shop's resources."
                />
              </Card>
            ) : (
              cards.map((card) => (
                <Card key={card.resourceId} className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-semibold text-fg">{card.name}</h2>
                    <ResourceStatusBadge
                      state={card.derivedStatus}
                      label={card.derivedStatus.charAt(0).toUpperCase() + card.derivedStatus.slice(1)}
                    />
                  </div>
                  <p className="text-xs text-fg-muted">
                    {card.activeBlock
                      ? `${card.activeBlock.kind}: ${card.activeBlock.reason}`
                      : card.currentBookingCode
                        ? `Current: ${card.currentBookingCode}`
                        : card.nextBookingCode
                          ? `Next: ${card.nextBookingCode}`
                          : 'Open for walk-ins or online booking'}
                  </p>
                </Card>
              ))
            )}
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Block / Maintenance</CardTitle>
              <CardDescription>Requires a reason. Checks overlaps first.</CardDescription>
            </CardHeader>
            <form onSubmit={handleBlock} className="space-y-3">
              <div>
                <Label htmlFor="blk-res">Resource</Label>
                <select
                  id="blk-res"
                  value={selectedResourceId}
                  onChange={(e) => setSelectedResourceId(e.target.value)}
                  className="tap-target w-full rounded-control border border-border bg-surface px-3 text-sm"
                >
                  {cards.map((c) => (
                    <option key={c.resourceId} value={c.resourceId}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="blk-kind">Kind</Label>
                  <select
                    id="blk-kind"
                    value={kind}
                    onChange={(e) => setKind(e.target.value as 'manual' | 'maintenance')}
                    className="tap-target w-full rounded-control border border-border bg-surface px-3 text-sm"
                  >
                    <option value="manual">Manual block</option>
                    <option value="maintenance">Maintenance</option>
                  </select>
                </div>
                <div>
                  <Label htmlFor="blk-hrs">Duration (hrs)</Label>
                  <Input
                    id="blk-hrs"
                    type="number"
                    min={1}
                    max={12}
                    value={hours}
                    onChange={(e) => setHours(Number(e.target.value) || 1)}
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="blk-reason">Reason</Label>
                <Input
                  id="blk-reason"
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Equipment repair"
                />
              </div>
              <Button type="submit" className="w-full">
                Apply block
              </Button>
              {message && <p className="text-xs text-fg-muted">{message}</p>}
              {conflicts.length > 0 && (
                <div className="rounded-control border border-status-blocked/30 bg-status-blocked-soft p-3 text-xs text-status-blocked">
                  <p className="font-semibold">Affected bookings to resolve first:</p>
                  <ul className="mt-1 space-y-1">
                    {conflicts.map((b) => (
                      <li key={b.bookingCode}>
                        {b.bookingCode} — {b.customerName} ({b.status})
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </form>
          </Card>
        </div>
      </main>
    </div>
  );
}

