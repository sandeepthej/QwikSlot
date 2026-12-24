'use client';

import * as React from 'react';
import { LifeBuoy } from 'lucide-react';
import { AdminNav } from '@/components/admin-nav';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { PUBLIC_API_URL, isSupabaseEnvConfigured } from '@/lib/utils';

interface ComplaintRow {
  id: string;
  subject: string;
  message: string;
  status: string;
  replies: Array<{ message: string; createdAt: string }>;
}

export default function AdminSupportPage() {
  const [tickets, setTickets] = React.useState<ComplaintRow[]>([]);
  const [replies, setReplies] = React.useState<Record<string, string>>({});

  const load = React.useCallback(async () => {
    if (!isSupabaseEnvConfigured()) return;
    const supabase = createSupabaseBrowserClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) return;
    const res = await fetch(`${PUBLIC_API_URL}/api/v1/admin/complaints`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    if (res.ok) {
      const json = (await res.json()) as { complaints?: ComplaintRow[] };
      setTickets(json.complaints ?? []);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  async function sendReply(id: string) {
    const msg = (replies[id] ?? '').trim();
    if (!msg || !isSupabaseEnvConfigured()) return;
    const supabase = createSupabaseBrowserClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) return;
    await fetch(`${PUBLIC_API_URL}/api/v1/admin/complaints/${id}/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ message: msg }),
    });
    setReplies((prev) => ({ ...prev, [id]: '' }));
    void load();
  }

  return (
    <div className="relative isolate min-h-screen">
      <SiteHeader area="admin" />
      <AdminNav />
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header>
          <h1 className="text-2xl font-bold tracking-tight">Support Tickets</h1>
          <p className="text-sm text-fg-muted">
            Complaints raised by customers and shop owners with full conversation logs.
          </p>
        </header>
        {tickets.length === 0 ? (
          <Card>
            <EmptyState
              icon={<LifeBuoy className="h-5 w-5" aria-hidden="true" />}
              title="No open tickets"
              description="Incoming complaints appear here for replies and resolution."
            />
          </Card>
        ) : (
          <div className="space-y-4">
            {tickets.map((t) => (
              <Card key={t.id} className="space-y-3">
                <CardHeader className="mb-0 flex flex-row justify-between">
                  <div>
                    <CardTitle className="text-base">{t.subject}</CardTitle>
                    <CardDescription>{t.message}</CardDescription>
                  </div>
                  <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-semibold capitalize">
                    {t.status}
                  </span>
                </CardHeader>
                <div className="flex gap-2">
                  <Input
                    value={replies[t.id] ?? ''}
                    onChange={(e) => setReplies((prev) => ({ ...prev, [t.id]: e.target.value }))}
                    placeholder="Write a reply..."
                  />
                  <Button size="sm" onClick={() => void sendReply(t.id)}>
                    Reply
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
