'use client';

import * as React from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { CapacityMode } from '@slotsync/shared';
import { OwnerNav } from '@/components/owner-nav';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { Input, Label } from '@/components/ui/input';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { PUBLIC_API_URL, isSupabaseEnvConfigured } from '@/lib/utils';

interface StoredRule {
  id: string;
  resourceTypeId: string;
  protectedUnits: number;
  releaseAfterMinutes: number;
  minNoticeForReleaseMinutes: number;
  mode: CapacityMode;
  startsAt: string | null;
  endsAt: string | null;
}

interface ResourceTypeOption {
  id: string;
  displayLabel: string;
  isStaff: boolean;
}

export default function CapacityRulesPage() {
  const [shopId, setShopId] = React.useState<string | null>(null);
  const [types, setTypes] = React.useState<ResourceTypeOption[]>([]);
  const [rules, setRules] = React.useState<StoredRule[]>([]);
  const [resourceTypeId, setResourceTypeId] = React.useState('');
  const [protectedUnits, setProtectedUnits] = React.useState(1);
  const [releaseAfterMinutes, setReleaseAfterMinutes] = React.useState(15);
  const [minNoticeForReleaseMinutes, setMinNoticeForReleaseMinutes] = React.useState(30);
  const [mode, setMode] = React.useState<CapacityMode>('auto_release');
  const [startsAt, setStartsAt] = React.useState('17:00');
  const [endsAt, setEndsAt] = React.useState('21:00');
  const [message, setMessage] = React.useState<string | null>(null);

  const loadRules = React.useCallback(async () => {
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

    const [capRes, rtRes] = await Promise.all([
      fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${firstId}/capacity`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      }),
      fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${firstId}/resource-types`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      }),
    ]);
    const capJson = (await capRes.json()) as { rules?: StoredRule[] };
    const rtJson = (await rtRes.json()) as { resourceTypes?: ResourceTypeOption[] };
    setRules(capJson.rules ?? []);
    const physical = (rtJson.resourceTypes ?? []).filter((t) => !t.isStaff);
    setTypes(physical);
    if (physical[0] && !resourceTypeId) setResourceTypeId(physical[0].id);
  }, [resourceTypeId]);

  React.useEffect(() => {
    void loadRules();
  }, [loadRules]);

  async function addRule(e: React.FormEvent) {
    e.preventDefault();
    if (!shopId || !isSupabaseEnvConfigured()) {
      setMessage('Connect local Supabase to save capacity rules.');
      return;
    }
    const supabase = createSupabaseBrowserClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) return;

    const res = await fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${shopId}/capacity/rules`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        resourceTypeId,
        weekday: null,
        startsAt,
        endsAt,
        protectedUnits,
        releaseAfterMinutes,
        minNoticeForReleaseMinutes,
        mode,
      }),
    });
    const json = (await res.json()) as { rule?: StoredRule; error?: { message?: string } };
    if (!res.ok) {
      setMessage(json.error?.message ?? 'Could not save capacity rule.');
      return;
    }
    setMessage('Rule saved to PostgreSQL.');
    void loadRules();
  }

  async function runReleaseNow() {
    if (!shopId || !isSupabaseEnvConfigured()) return;
    const supabase = createSupabaseBrowserClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) return;
    const res = await fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${shopId}/capacity/run-release`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    const json = (await res.json()) as { releasedRules?: number; protectedRules?: number };
    setMessage(`Smart release evaluated: ${json.releasedRules ?? 0} released, ${json.protectedRules ?? 0} protected.`);
    void loadRules();
  }

  return (
    <div className="relative isolate min-h-screen">
      <SiteHeader area="dashboard" />
      <OwnerNav />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Walk-in Capacity Rules</h1>
            <p className="text-sm text-fg-muted">
              Protection is a count per resource type. Unused capacity auto-releases only for slots
              far enough ahead.
            </p>
          </div>
          <Button variant="outline" onClick={runReleaseNow}>
            Run smart release now
          </Button>
        </header>

        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Active rules ({rules.length})</CardTitle>
              <CardDescription>Idempotent smart release evaluates every minute.</CardDescription>
            </CardHeader>

            {rules.length === 0 ? (
              <EmptyState
                icon={<SlidersHorizontal className="h-5 w-5" aria-hidden="true" />}
                title="No protection rules yet"
                description="Create a rule to reserve walk-in capacity during peak hours."
              />
            ) : (
              <ul className="divide-y divide-border">
                {rules.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                    <div>
                      <p className="font-semibold text-fg">
                        Protect {r.protectedUnits} unit(s)
                        {r.startsAt && r.endsAt ? ` · ${r.startsAt}–${r.endsAt}` : ' · Quick override'}
                      </p>
                      <p className="text-xs text-fg-muted">
                        {r.mode === 'fixed'
                          ? 'Fixed (never auto-release)'
                          : `Auto-release after ${r.releaseAfterMinutes}m idle (min ${r.minNoticeForReleaseMinutes}m notice)`}
                      </p>
                    </div>
                    <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent">
                      {r.mode}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">New capacity rule</CardTitle>
            </CardHeader>
            <form onSubmit={addRule} className="space-y-3">
              <div>
                <Label htmlFor="cap-rt">Resource type</Label>
                <select
                  id="cap-rt"
                  value={resourceTypeId}
                  onChange={(e) => setResourceTypeId(e.target.value)}
                  className="tap-target w-full rounded-control border border-border bg-surface px-3 text-sm"
                >
                  {types.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.displayLabel}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="cap-start">From</Label>
                  <Input id="cap-start" type="time" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="cap-end">To</Label>
                  <Input id="cap-end" type="time" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
                </div>
              </div>
              <div>
                <Label htmlFor="cap-prot">Protected units</Label>
                <Input
                  id="cap-prot"
                  type="number"
                  min={0}
                  max={50}
                  value={protectedUnits}
                  onChange={(e) => setProtectedUnits(Number(e.target.value) || 0)}
                />
              </div>
              <div>
                <Label htmlFor="cap-rel">Release after idle (min)</Label>
                <Input
                  id="cap-rel"
                  type="number"
                  min={0}
                  value={releaseAfterMinutes}
                  onChange={(e) => setReleaseAfterMinutes(Number(e.target.value) || 0)}
                />
              </div>
              <div>
                <Label htmlFor="cap-notice">Min notice for release (min)</Label>
                <Input
                  id="cap-notice"
                  type="number"
                  min={0}
                  value={minNoticeForReleaseMinutes}
                  onChange={(e) => setMinNoticeForReleaseMinutes(Number(e.target.value) || 0)}
                />
              </div>
              <div>
                <Label htmlFor="cap-mode">Mode</Label>
                <select
                  id="cap-mode"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as CapacityMode)}
                  className="tap-target w-full rounded-control border border-border bg-surface px-3 text-sm"
                >
                  <option value="auto_release">Auto release when idle</option>
                  <option value="fixed">Fixed (never auto-release)</option>
                </select>
              </div>
              <Button type="submit" className="w-full">
                Save rule
              </Button>
              {message && <p className="text-xs text-fg-muted">{message}</p>}
            </form>
          </Card>
        </div>
      </main>
    </div>
  );
}
