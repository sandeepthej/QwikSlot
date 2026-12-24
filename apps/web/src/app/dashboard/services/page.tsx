'use client';

import * as React from 'react';
import { Scissors } from 'lucide-react';
import { formatInrFromPaise, rupeesToPaise } from '@slotsync/shared';
import { OwnerNav } from '@/components/owner-nav';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { Input, Label } from '@/components/ui/input';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { PUBLIC_API_URL, isSupabaseEnvConfigured } from '@/lib/utils';

interface ServiceItem {
  id: string;
  category: string;
  name: string;
  description: string;
  pricePaise: number;
  durationMinutes: number;
  bufferAfterMinutes: number;
  isCombo: boolean;
  active: boolean;
}

interface ResourceTypeOption {
  id: string;
  displayLabel: string;
  isStaff: boolean;
}

export default function ServicesPage() {
  const [shopId, setShopId] = React.useState<string | null>(null);
  const [services, setServices] = React.useState<ServiceItem[]>([]);
  const [resourceTypes, setResourceTypes] = React.useState<ResourceTypeOption[]>([]);
  const [message, setMessage] = React.useState<string | null>(null);

  const [category, setCategory] = React.useState('Hair');
  const [name, setName] = React.useState('');
  const [priceRupees, setPriceRupees] = React.useState('250');
  const [durationMinutes, setDurationMinutes] = React.useState('20');
  const [bufferAfterMinutes, setBufferAfterMinutes] = React.useState('5');
  const [requiredResourceTypeId, setRequiredResourceTypeId] = React.useState('');
  const [isCombo, setIsCombo] = React.useState(false);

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

      const [svRes, rtRes] = await Promise.all([
        fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${firstId}/services`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        }),
        fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${firstId}/resource-types`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        }),
      ]);
      const svJson = (await svRes.json()) as { services?: ServiceItem[] };
      const rtJson = (await rtRes.json()) as { resourceTypes?: ResourceTypeOption[] };
      setServices(svJson.services ?? []);
      const nonStaff = (rtJson.resourceTypes ?? []).filter((r) => !r.isStaff);
      setResourceTypes(nonStaff);
      if (nonStaff[0]) setRequiredResourceTypeId(nonStaff[0].id);
    }
    void load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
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

    const res = await fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${shopId}/services`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        category,
        name,
        pricePaise: rupeesToPaise(Number(priceRupees) || 0),
        durationMinutes: Number(durationMinutes) || 15,
        bufferAfterMinutes: Number(bufferAfterMinutes) || 0,
        requiredResourceTypeId,
        isCombo,
      }),
    });
    const json = (await res.json()) as { service?: ServiceItem; error?: { message?: string } };
    if (!res.ok || !json.service) {
      setMessage(json.error?.message ?? 'Could not create service.');
      return;
    }
    setServices((prev) => [...prev, json.service!]);
    setName('');
    setMessage('Service added (audit log updated automatically).');
  }

  return (
    <div className="relative isolate min-h-screen">
      <SiteHeader area="dashboard" />
      <OwnerNav />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header>
          <h1 className="text-2xl font-bold tracking-tight">Services &amp; Combos</h1>
          <p className="text-sm text-fg-muted">
            Prices are entered in INR and stored accurately as integer paise in PostgreSQL.
          </p>
        </header>

        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Catalog ({services.length})</CardTitle>
              <CardDescription>Each service names a required generic resource type.</CardDescription>
            </CardHeader>

            {services.length === 0 ? (
              <EmptyState
                icon={<Scissors className="h-5 w-5" aria-hidden="true" />}
                title="No services yet"
                description="Add individual services or combos (such as Haircut + Wash) using the form."
              />
            ) : (
              <ul className="divide-y divide-border">
                {services.map((svc) => (
                  <li key={svc.id} className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <p className="font-medium text-fg">
                        {svc.name}{' '}
                        {svc.isCombo && (
                          <span className="ml-1 rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold uppercase text-accent">
                            Combo
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-fg-muted">
                        {svc.category} · {svc.durationMinutes} min
                        {svc.bufferAfterMinutes > 0 ? ` + ${svc.bufferAfterMinutes}m buffer` : ''}
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-fg">
                      {formatInrFromPaise(svc.pricePaise)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Add service</CardTitle>
            </CardHeader>
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <Label htmlFor="svc-name">Service name</Label>
                <Input
                  id="svc-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Haircut + Wash"
                />
              </div>
              <div>
                <Label htmlFor="svc-cat">Category</Label>
                <Input
                  id="svc-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="svc-price">Price (₹)</Label>
                  <Input
                    id="svc-price"
                    type="number"
                    min={0}
                    step="0.5"
                    value={priceRupees}
                    onChange={(e) => setPriceRupees(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="svc-dur">Duration (min)</Label>
                  <Input
                    id="svc-dur"
                    type="number"
                    min={5}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="svc-buf">Buffer after (min)</Label>
                <Input
                  id="svc-buf"
                  type="number"
                  min={0}
                  value={bufferAfterMinutes}
                  onChange={(e) => setBufferAfterMinutes(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="svc-rt">Required resource type</Label>
                <select
                  id="svc-rt"
                  value={requiredResourceTypeId}
                  onChange={(e) => setRequiredResourceTypeId(e.target.value)}
                  className="tap-target w-full rounded-control border border-border bg-surface px-3 text-sm"
                >
                  {resourceTypes.map((rt) => (
                    <option key={rt.id} value={rt.id}>
                      {rt.displayLabel}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-sm text-fg">
                <input
                  type="checkbox"
                  checked={isCombo}
                  onChange={(e) => setIsCombo(e.target.checked)}
                />
                Combo service
              </label>
              <Button type="submit" className="w-full">
                Save service
              </Button>
              {message && <p className="text-xs text-fg-muted">{message}</p>}
            </form>
          </Card>
        </div>
      </main>
    </div>
  );
}

