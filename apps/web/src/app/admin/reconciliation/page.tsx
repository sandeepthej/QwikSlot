'use client';

import * as React from 'react';
import { AdminNav } from '@/components/admin-nav';
import { SiteHeader } from '@/components/site-header';
import { Card } from '@/components/ui/card';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { PUBLIC_API_URL, isSupabaseEnvConfigured } from '@/lib/utils';

export default function AdminReconciliationPage() {
  const [data, setData] = React.useState({
    paymentsCount: 0,
    refundsCount: 0,
    webhookEventsProcessed: 0,
    issues: [] as Array<{ id: string; issueType: string }>,
  });

  React.useEffect(() => {
    async function load() {
      if (!isSupabaseEnvConfigured()) return;
      const supabase = createSupabaseBrowserClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) return;
      const res = await fetch(`${PUBLIC_API_URL}/api/v1/admin/reconciliation`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (res.ok) {
        setData((await res.json()) as typeof data);
      }
    }
    void load();
  }, []);

  return (
    <div className="relative isolate min-h-screen">
      <SiteHeader area="admin" />
      <AdminNav />
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header>
          <h1 className="text-2xl font-bold tracking-tight">Payment Reconciliation</h1>
          <p className="text-sm text-fg-muted">
            Compares local ledger against Razorpay gateway status.
          </p>
        </header>
        <section className="grid gap-4 sm:grid-cols-4">
          <Card>
            <p className="text-xs uppercase text-fg-muted">Payments</p>
            <p className="mt-2 text-3xl font-bold">{data.paymentsCount}</p>
          </Card>
          <Card>
            <p className="text-xs uppercase text-fg-muted">Refunds</p>
            <p className="mt-2 text-3xl font-bold">{data.refundsCount}</p>
          </Card>
          <Card>
            <p className="text-xs uppercase text-fg-muted">Webhooks Processed</p>
            <p className="mt-2 text-3xl font-bold">{data.webhookEventsProcessed}</p>
          </Card>
          <Card>
            <p className="text-xs uppercase text-fg-muted">Mismatches</p>
            <p className="mt-2 text-3xl font-bold text-status-available">{data.issues.length}</p>
          </Card>
        </section>
      </main>
    </div>
  );
}
