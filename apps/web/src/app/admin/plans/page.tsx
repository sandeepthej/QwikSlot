'use client';

import * as React from 'react';
import { Flag } from 'lucide-react';
import { AdminNav } from '@/components/admin-nav';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { PUBLIC_API_URL, isSupabaseEnvConfigured } from '@/lib/utils';

interface FlagRow {
  key: string;
  enabled: boolean;
  minPlanCode: string;
  description: string;
}

export default function AdminPlansPage() {
  const [flags, setFlags] = React.useState<FlagRow[]>([]);

  const load = React.useCallback(async () => {
    if (!isSupabaseEnvConfigured()) return;
    const supabase = createSupabaseBrowserClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) return;
    const res = await fetch(`${PUBLIC_API_URL}/api/v1/admin/plans`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    if (res.ok) {
      const json = (await res.json()) as { featureFlags?: FlagRow[] };
      setFlags(json.featureFlags ?? []);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  async function toggleFlag(flag: FlagRow) {
    if (!isSupabaseEnvConfigured()) return;
    const supabase = createSupabaseBrowserClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) return;
    await fetch(`${PUBLIC_API_URL}/api/v1/admin/feature-flags/${flag.key}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ enabled: !flag.enabled }),
    });
    void load();
  }

  return (
    <div className="relative isolate min-h-screen">
      <SiteHeader area="admin" />
      <AdminNav />
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header>
          <h1 className="text-2xl font-bold tracking-tight">Plans &amp; Feature Flags</h1>
          <p className="text-sm text-fg-muted">Gate Pro-only features cleanly without code changes.</p>
        </header>
        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <h2 className="text-lg font-semibold">Free Starter</h2>
            <p className="text-sm text-fg-muted">₹0 / month</p>
            <ul className="mt-3 space-y-1 text-sm text-fg">
              <li>• Online booking wizard</li>
              <li>• Walk-in queue &amp; tokens</li>
              <li>• Basic operational view</li>
            </ul>
          </Card>
          <Card className="border-accent">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Flag className="h-4 w-4 text-accent" aria-hidden="true" />
              Pro Studio
            </h2>
            <p className="text-sm text-fg-muted">₹999 / month</p>
            <ul className="mt-3 space-y-1 text-sm text-fg">
              <li>• Everything in Free</li>
              <li>• Downloadable CSV reports</li>
              <li>• Advanced dynamic capacity rules</li>
              <li>• GSTIN line items on PDF receipts</li>
            </ul>
          </Card>
        </div>

        {flags.length > 0 && (
          <Card>
            <h2 className="mb-3 text-base font-semibold">Live Feature Flags</h2>
            <ul className="divide-y divide-border">
              {flags.map((f) => (
                <li key={f.key} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                  <div>
                    <p className="font-mono font-semibold text-fg">{f.key}</p>
                    <p className="text-xs text-fg-muted">
                      Min plan: {f.minPlanCode} · {f.description}
                    </p>
                  </div>
                  <Button size="sm" variant={f.enabled ? 'secondary' : 'outline'} onClick={() => void toggleFlag(f)}>
                    {f.enabled ? 'Enabled' : 'Disabled'}
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </main>
    </div>
  );
}
