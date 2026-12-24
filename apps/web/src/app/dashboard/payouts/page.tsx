'use client';

import * as React from 'react';
import { IndianRupee } from 'lucide-react';
import { formatInrFromPaise } from '@slotsync/shared';
import { OwnerNav } from '@/components/owner-nav';
import { SiteHeader } from '@/components/site-header';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';

export default function PayoutsPage() {
  const [summary] = React.useState({
    grossCapturedPaise: 0,
    totalRefundedPaise: 0,
    netPayablePaise: 0,
  });

  return (
    <div className="relative isolate min-h-screen">
      <SiteHeader area="dashboard" />
      <OwnerNav />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header>
          <h1 className="text-2xl font-bold tracking-tight">Payout Report</h1>
          <p className="text-sm text-fg-muted">
            Online deposits &amp; prepayments collected via platform Razorpay ledger (manual
            settlement in v1).
          </p>
        </header>

        <section className="grid gap-4 sm:grid-cols-3">
          <Card>
            <p className="text-xs font-medium uppercase text-fg-muted">Gross captured</p>
            <p className="mt-2 text-3xl font-bold">{formatInrFromPaise(summary.grossCapturedPaise)}</p>
          </Card>
          <Card>
            <p className="text-xs font-medium uppercase text-fg-muted">Refunded</p>
            <p className="mt-2 text-3xl font-bold text-status-blocked">
              {formatInrFromPaise(summary.totalRefundedPaise)}
            </p>
          </Card>
          <Card>
            <p className="text-xs font-medium uppercase text-fg-muted">Net payable</p>
            <p className="mt-2 text-3xl font-bold text-status-available">
              {formatInrFromPaise(summary.netPayablePaise)}
            </p>
          </Card>
        </section>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent online payments</CardTitle>
            <CardDescription>Verified strictly from Razorpay webhooks.</CardDescription>
          </CardHeader>
          <EmptyState
            icon={<IndianRupee className="h-5 w-5" aria-hidden="true" />}
            title="No online transactions yet"
            description="Connect Razorpay test keys and local Supabase to track deposits, prepayments, and refunds here."
          />
        </Card>
      </main>
    </div>
  );
}

