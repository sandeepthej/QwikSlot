'use client';

import * as React from 'react';
import { ListOrdered } from 'lucide-react';
import { formatInrFromPaise } from '@slotsync/shared';
import { OwnerNav } from '@/components/owner-nav';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { Input, Label } from '@/components/ui/input';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { PUBLIC_API_URL, isSupabaseEnvConfigured } from '@/lib/utils';

interface QueueRow {
  tokenNumber: number;
  bookingId: string;
  bookingCode: string;
  customerName: string;
  source: string;
  bookingStatus: string;
  estimatedWaitMinutes: number;
}

interface ServiceOption {
  id: string;
  name: string;
  pricePaise: number;
  durationMinutes: number;
}

export default function QueuePage() {
  const [shopId, setShopId] = React.useState<string | null>(null);
  const [queue, setQueue] = React.useState<QueueRow[]>([]);
  const [services, setServices] = React.useState<ServiceOption[]>([]);
  const [selectedServiceIds, setSelectedServiceIds] = React.useState<string[]>([]);
  const [customerName, setCustomerName] = React.useState('');
  const [customerPhone, setCustomerPhone] = React.useState('');
  const [message, setMessage] = React.useState<string | null>(null);

  const loadQueue = React.useCallback(async () => {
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

    const [qRes, svRes] = await Promise.all([
      fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${firstId}/queue`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      }),
      fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${firstId}/services`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      }),
    ]);
    const qData = ((await qRes.json()) as { queue?: QueueRow[] }).queue ?? [];
    const svData = ((await svRes.json()) as { services?: ServiceOption[] }).services ?? [];
    setQueue(qData);
    setServices(svData);
  }, []);

  React.useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  async function handleAddWalkin(e: React.FormEvent) {
    e.preventDefault();
    if (!shopId || !isSupabaseEnvConfigured()) {
      setMessage('Connect local Supabase to assign live walk-in tokens.');
      return;
    }
    if (!customerName.trim() || selectedServiceIds.length === 0) {
      setMessage('Enter a guest name and select at least one service.');
      return;
    }
    const supabase = createSupabaseBrowserClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) return;

    const res = await fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${shopId}/walkins`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        serviceIds: selectedServiceIds,
        preferredStaffId: 'any',
      }),
    });
    const json = (await res.json()) as {
      tokenNumber?: number;
      error?: { message?: string };
    };
    if (!res.ok) {
      setMessage(json.error?.message ?? 'Could not register walk-in.');
      return;
    }
    setCustomerName('');
    setCustomerPhone('');
    setSelectedServiceIds([]);
    setMessage(`Assigned walk-in token #${json.tokenNumber ?? ''}.`);
    void loadQueue();
  }

  async function queueAction(bookingId: string, action: 'start' | 'complete' | 'no-show' | 'extend', minutes?: number) {
    if (!shopId || !isSupabaseEnvConfigured()) return;
    const supabase = createSupabaseBrowserClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) return;

    const res = await fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${shopId}/bookings/${bookingId}/${action}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: action === 'extend' ? JSON.stringify({ minutes }) : '{}',
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      setMessage(json.error?.message ?? `Action ${action} requires attention.`);
      return;
    }
    setMessage(`Updated booking (${action}${minutes ? ` +${minutes}m` : ''}).`);
    void loadQueue();
  }

  return (
    <div className="relative isolate min-h-screen">
      <SiteHeader area="dashboard" />
      <OwnerNav />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header>
          <h1 className="text-2xl font-bold tracking-tight">Walk-in Queue</h1>
          <p className="text-sm text-fg-muted">
            Walk-ins and online bookings share the exact same scheduling engine and exclusion
            constraints.
          </p>
        </header>

        {message && (
          <p role="status" className="rounded-control border border-border bg-surface px-4 py-2.5 text-sm">
            {message}
          </p>
        )}

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {queue.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<ListOrdered className="h-5 w-5" aria-hidden="true" />}
                  title="Queue is empty"
                  description="Active online bookings and walk-in tokens appear here with estimated waits."
                />
              </Card>
            ) : (
              queue.map((row) => (
                <Card key={row.bookingId} className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-fg">
                        #{row.tokenNumber} · {row.customerName}
                      </p>
                      <p className="text-xs text-fg-muted">
                        {row.bookingCode} · {row.source} · Est. wait {row.estimatedWaitMinutes} min
                      </p>
                    </div>
                    <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-semibold capitalize">
                      {row.bookingStatus.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => void queueAction(row.bookingId, 'start')}>
                      Start
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => void queueAction(row.bookingId, 'complete')}>
                      Complete
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => void queueAction(row.bookingId, 'extend', 5)}>
                      +5m
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => void queueAction(row.bookingId, 'extend', 10)}>
                      +10m
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => void queueAction(row.bookingId, 'no-show')}>
                      No-show
                    </Button>
                  </div>
                </Card>
              ))
            )}
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Add walk-in</CardTitle>
              <CardDescription>Finds earliest feasible slot ignoring online notice.</CardDescription>
            </CardHeader>
            <form onSubmit={handleAddWalkin} className="space-y-3">
              <div>
                <Label htmlFor="wi-name">Name</Label>
                <Input
                  id="wi-name"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Guest name"
                />
              </div>
              <div>
                <Label htmlFor="wi-phone">Mobile (optional)</Label>
                <Input
                  id="wi-phone"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="98765 43210"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Services</Label>
                {services.length === 0 ? (
                  <p className="text-xs text-fg-muted">Services load once Supabase is connected.</p>
                ) : (
                  <div className="max-h-40 space-y-1 overflow-y-auto">
                    {services.map((svc) => (
                      <label key={svc.id} className="flex items-center justify-between gap-2 rounded border border-border px-2.5 py-1.5 text-xs">
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={selectedServiceIds.includes(svc.id)}
                            onChange={(e) =>
                              setSelectedServiceIds((prev) =>
                                e.target.checked ? [...prev, svc.id] : prev.filter((id) => id !== svc.id),
                              )
                            }
                          />
                          {svc.name}
                        </span>
                        <span className="font-semibold">{formatInrFromPaise(svc.pricePaise)}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
              <Button type="submit" className="w-full">
                Assign token
              </Button>
            </form>
          </Card>
        </div>
      </main>
    </div>
  );
}
