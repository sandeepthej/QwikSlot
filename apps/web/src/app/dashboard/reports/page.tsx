'use client';

import * as React from 'react';
import { BarChart3, Download } from 'lucide-react';
import { OwnerNav } from '@/components/owner-nav';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { PUBLIC_API_URL, isSupabaseEnvConfigured } from '@/lib/utils';

export default function ReportsPage() {
  const [message, setMessage] = React.useState<string | null>(null);

  async function handleExportCsv() {
    setMessage(null);
    if (!isSupabaseEnvConfigured()) {
      setMessage('Connect local Supabase to export CSV reports.');
      return;
    }
    const supabase = createSupabaseBrowserClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) return;

    const shopsRes = await fetch(`${PUBLIC_API_URL}/api/v1/owner/shops`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    const shopId = ((await shopsRes.json()) as { shops?: Array<{ id: string }> }).shops?.[0]?.id;
    if (!shopId) {
      setMessage('Register a shop first.');
      return;
    }

    const res = await fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${shopId}/reports/export.csv`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    if (res.status === 403) {
      setMessage('CSV report export requires the Pro plan (upgrade on Plans & Billing).');
      return;
    }
    if (!res.ok) {
      setMessage('Could not export report.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `slotsync-report-${shopId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setMessage('CSV report downloaded.');
  }

  return (
    <div className="relative isolate min-h-screen">
      <SiteHeader area="dashboard" />
      <OwnerNav />
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header>
          <h1 className="text-2xl font-bold tracking-tight">Reports &amp; CSV Export</h1>
          <p className="text-sm text-fg-muted">
            Bookings, revenue, busiest hours, online vs walk-in share. CSV export is gated by the
            Pro plan feature flag.
          </p>
        </header>
        <Card className="flex flex-wrap items-center justify-between gap-4">
          <CardHeader className="mb-0">
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-4 w-4 text-accent" aria-hidden="true" />
              Export shop bookings CSV
            </CardTitle>
            <CardDescription>Formula-injection safe download for spreadsheet analysis.</CardDescription>
          </CardHeader>
          <Button onClick={handleExportCsv}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Download CSV
          </Button>
        </Card>
        {message && (
          <p role="status" className="rounded-control border border-border bg-surface px-4 py-2.5 text-sm">
            {message}
          </p>
        )}
      </main>
    </div>
  );
}
