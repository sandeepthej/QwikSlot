'use client';

import * as React from 'react';
import { CheckSquare, MapPin } from 'lucide-react';
import { AdminNav } from '@/components/admin-nav';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { Input, Label } from '@/components/ui/input';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { PUBLIC_API_URL, isSupabaseEnvConfigured } from '@/lib/utils';

interface AdminShop {
  id: string;
  name: string;
  slug: string;
  category: string;
  phone: string;
  addressLine: string;
  city: string;
  state: string;
  status: string;
  reviewNote: string | null;
}

export default function AdminApprovalsPage() {
  const [filter, setFilter] = React.useState<'pending' | 'all'>('pending');
  const [shops, setShops] = React.useState<AdminShop[]>([]);
  const [reasons, setReasons] = React.useState<Record<string, string>>({});
  const [message, setMessage] = React.useState<string | null>(null);

  const loadShops = React.useCallback(async () => {
    if (!isSupabaseEnvConfigured()) return;
    const supabase = createSupabaseBrowserClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) return;

    const query = filter === 'pending' ? '?status=pending' : '';
    const res = await fetch(`${PUBLIC_API_URL}/api/v1/admin/shops${query}`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    const json = (await res.json()) as { shops?: AdminShop[] };
    setShops(json.shops ?? []);
  }, [filter]);

  React.useEffect(() => {
    void loadShops();
  }, [loadShops]);

  async function handleReview(shopId: string, action: 'approve' | 'reject' | 'request_changes') {
    if (!isSupabaseEnvConfigured()) {
      setMessage('Connect local Supabase to review shops.');
      return;
    }
    const reason = (reasons[shopId] ?? '').trim();
    if (action !== 'approve' && reason.length < 5) {
      setMessage('Please enter a clear reason (at least 5 characters) before rejecting or requesting changes.');
      return;
    }
    const supabase = createSupabaseBrowserClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) return;

    const res = await fetch(`${PUBLIC_API_URL}/api/v1/admin/shops/${shopId}/review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ action, reason }),
    });
    const json = (await res.json()) as { error?: { message?: string }; shop?: AdminShop };
    if (!res.ok) {
      setMessage(json.error?.message ?? 'Review action failed.');
      return;
    }
    setMessage(`Updated "${json.shop?.name ?? shopId}" (${action}). Logged to status_history & audit_log.`);
    void loadShops();
  }

  return (
    <div className="relative isolate min-h-screen">
      <SiteHeader area="admin" />
      <AdminNav />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Shop Approvals</h1>
            <p className="text-sm text-fg-muted">
              Every approval, rejection, or change request is written to <code>status_history</code>{' '}
              and <code>audit_log</code>.
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={filter === 'pending' ? 'primary' : 'outline'}
              onClick={() => setFilter('pending')}
            >
              Pending only
            </Button>
            <Button
              size="sm"
              variant={filter === 'all' ? 'primary' : 'outline'}
              onClick={() => setFilter('all')}
            >
              All shops
            </Button>
          </div>
        </header>

        {message && (
          <p
            role="status"
            className="rounded-control border border-border bg-surface px-4 py-2.5 text-sm text-fg"
          >
            {message}
          </p>
        )}

        {shops.length === 0 ? (
          <Card>
            <EmptyState
              icon={<CheckSquare className="h-5 w-5" aria-hidden="true" />}
              title="No shops in queue"
              description={
                filter === 'pending'
                  ? 'Pending registrations (such as seeded Velvet Boutique Studio) appear here when local Supabase is connected.'
                  : 'No shops found.'
              }
            />
          </Card>
        ) : (
          <div className="space-y-4">
            {shops.map((shop) => (
              <Card key={shop.id} className="space-y-4">
                <CardHeader className="mb-0 flex flex-row items-start justify-between gap-4">
                  <div>
                    <CardTitle>{shop.name}</CardTitle>
                    <CardDescription>
                      /s/{shop.slug} · {shop.category} · {shop.phone}
                    </CardDescription>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-fg-muted">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      {shop.addressLine}, {shop.city}, {shop.state}
                    </p>
                  </div>
                  <span className="rounded-full border border-border bg-surface-muted px-2.5 py-0.5 text-xs font-semibold capitalize text-fg-muted">
                    {shop.status}
                  </span>
                </CardHeader>

                <div>
                  <Label htmlFor={`reason-${shop.id}`}>Review note / reason</Label>
                  <Input
                    id={`reason-${shop.id}`}
                    value={reasons[shop.id] ?? ''}
                    onChange={(e) =>
                      setReasons((prev) => ({ ...prev, [shop.id]: e.target.value }))
                    }
                    placeholder="Required when rejecting or requesting changes"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => handleReview(shop.id, 'approve')}>
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleReview(shop.id, 'request_changes')}
                  >
                    Request changes
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => handleReview(shop.id, 'reject')}
                  >
                    Reject
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

