'use client';

import * as React from 'react';
import { Boxes } from 'lucide-react';
import { OwnerNav } from '@/components/owner-nav';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { Input, Label } from '@/components/ui/input';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { PUBLIC_API_URL, isSupabaseEnvConfigured } from '@/lib/utils';

interface ResourceTypeRow {
  id: string;
  code: string;
  displayLabel: string;
  isStaff: boolean;
}

interface ResourceRow {
  id: string;
  resourceTypeId: string;
  name: string;
  active: boolean;
}

export default function ResourcesPage() {
  const [shopId, setShopId] = React.useState<string | null>(null);
  const [types, setTypes] = React.useState<ResourceTypeRow[]>([]);
  const [resources, setResources] = React.useState<ResourceRow[]>([]);
  const [newName, setNewName] = React.useState('');
  const [selectedTypeId, setSelectedTypeId] = React.useState('');
  const [newTypeLabel, setNewTypeLabel] = React.useState('');
  const [newTypeCode, setNewTypeCode] = React.useState('');
  const [message, setMessage] = React.useState<string | null>(null);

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
      const shopsJson = (await shopsRes.json()) as { shops?: Array<{ id: string }> };
      const firstId = shopsJson.shops?.[0]?.id;
      if (!firstId) return;
      setShopId(firstId);

      const [rtRes, rRes] = await Promise.all([
        fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${firstId}/resource-types`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        }),
        fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${firstId}/resources`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        }),
      ]);
      const rtJson = (await rtRes.json()) as { resourceTypes?: ResourceTypeRow[] };
      const rJson = (await rRes.json()) as { resources?: ResourceRow[] };
      setTypes(rtJson.resourceTypes ?? []);
      setResources(rJson.resources ?? []);
      const firstNonStaff = (rtJson.resourceTypes ?? []).find((t) => !t.isStaff);
      if (firstNonStaff) setSelectedTypeId(firstNonStaff.id);
    }
    void load();
  }, []);

  async function handleAddType(e: React.FormEvent) {
    e.preventDefault();
    if (!shopId || !isSupabaseEnvConfigured()) {
      setMessage('Connect local Supabase and register a shop first.');
      return;
    }
    const supabase = createSupabaseBrowserClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) return;

    const res = await fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${shopId}/resource-types`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ code: newTypeCode, displayLabel: newTypeLabel, isStaff: false }),
    });
    const json = (await res.json()) as {
      resourceType?: ResourceTypeRow;
      error?: { message?: string };
    };
    if (!res.ok || !json.resourceType) {
      setMessage(json.error?.message ?? 'Could not add resource type.');
      return;
    }
    setTypes((prev) => [...prev, json.resourceType!]);
    setNewTypeLabel('');
    setNewTypeCode('');
    setMessage('Added generic resource type.');
  }

  async function handleAddResource(e: React.FormEvent) {
    e.preventDefault();
    if (!shopId || !isSupabaseEnvConfigured()) {
      setMessage('Connect local Supabase and register a shop first.');
      return;
    }
    const supabase = createSupabaseBrowserClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) return;

    const res = await fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${shopId}/resources`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ resourceTypeId: selectedTypeId, name: newName }),
    });
    const json = (await res.json()) as { resource?: ResourceRow; error?: { message?: string } };
    if (!res.ok || !json.resource) {
      setMessage(json.error?.message ?? 'Could not add resource.');
      return;
    }
    setResources((prev) => [...prev, json.resource!]);
    setNewName('');
    setMessage('Resource added (audit log recorded).');
  }

  const typeLabelMap = new Map(types.map((t) => [t.id, t.displayLabel]));

  return (
    <div className="relative isolate min-h-screen">
      <SiteHeader area="dashboard" />
      <OwnerNav />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header>
          <h1 className="text-2xl font-bold tracking-tight">Resources &amp; Types</h1>
          <p className="text-sm text-fg-muted">
            Everything bookable is a generic resource row — works for salons, barber shops, spas,
            or boutique fitting rooms without code changes.
          </p>
        </header>

        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Active resources ({resources.length})</CardTitle>
            </CardHeader>
            {resources.length === 0 ? (
              <EmptyState
                icon={<Boxes className="h-5 w-5" aria-hidden="true" />}
                title="No resources loaded"
                description="Register a shop via the Setup Wizard to populate initial resources."
              />
            ) : (
              <ul className="divide-y divide-border">
                {resources.map((r) => (
                  <li key={r.id} className="flex items-center justify-between py-3">
                    <div>
                      <p className="font-medium text-fg">{r.name}</p>
                      <p className="text-xs text-fg-muted">
                        Type: {typeLabelMap.get(r.resourceTypeId) ?? 'Resource'}
                      </p>
                    </div>
                    <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-medium text-fg-muted">
                      {r.active ? 'Active' : 'Inactive'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Add resource</CardTitle>
              </CardHeader>
              <form onSubmit={handleAddResource} className="space-y-3">
                <div>
                  <Label htmlFor="r-type">Resource type</Label>
                  <select
                    id="r-type"
                    value={selectedTypeId}
                    onChange={(e) => setSelectedTypeId(e.target.value)}
                    className="tap-target w-full rounded-control border border-border bg-surface px-3 text-sm"
                  >
                    {types
                      .filter((t) => !t.isStaff)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.displayLabel}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <Label htmlFor="r-name">Name</Label>
                  <Input
                    id="r-name"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Station 3"
                  />
                </div>
                <Button type="submit" className="w-full">
                  Add resource
                </Button>
              </form>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Add resource type</CardTitle>
                <CardDescription>E.g. Wash Basin, Fitting Room, Spa Bed.</CardDescription>
              </CardHeader>
              <form onSubmit={handleAddType} className="space-y-3">
                <div>
                  <Label htmlFor="rt-label">Display label</Label>
                  <Input
                    id="rt-label"
                    required
                    value={newTypeLabel}
                    onChange={(e) => {
                      setNewTypeLabel(e.target.value);
                      setNewTypeCode(
                        e.target.value
                          .toLowerCase()
                          .trim()
                          .replace(/[^a-z0-9]+/g, '_'),
                      );
                    }}
                    placeholder="Wash Basin"
                  />
                </div>
                <div>
                  <Label htmlFor="rt-code">Code</Label>
                  <Input
                    id="rt-code"
                    required
                    value={newTypeCode}
                    onChange={(e) => setNewTypeCode(e.target.value)}
                    placeholder="wash_basin"
                  />
                </div>
                <Button variant="outline" type="submit" className="w-full">
                  Create type
                </Button>
                {message && <p className="text-xs text-fg-muted">{message}</p>}
              </form>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}

