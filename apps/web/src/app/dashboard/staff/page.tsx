'use client';

import * as React from 'react';
import { Users } from 'lucide-react';
import { OwnerNav } from '@/components/owner-nav';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { Input, Label } from '@/components/ui/input';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { PUBLIC_API_URL, isSupabaseEnvConfigured } from '@/lib/utils';

interface StaffItem {
  id: string;
  name: string;
  phone: string;
  bio: string;
  active: boolean;
}

export default function StaffPage() {
  const [shopId, setShopId] = React.useState<string | null>(null);
  const [staff, setStaff] = React.useState<StaffItem[]>([]);
  const [name, setName] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [bio, setBio] = React.useState('');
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

      const res = await fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${firstId}/staff`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const json = (await res.json()) as { staff?: StaffItem[] };
      setStaff(json.staff ?? []);
    }
    void load();
  }, []);

  async function handleAddStaff(e: React.FormEvent) {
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

    const res = await fetch(`${PUBLIC_API_URL}/api/v1/owner/shops/${shopId}/staff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ name, phone, bio }),
    });
    const json = (await res.json()) as { staff?: StaffItem; error?: { message?: string } };
    if (!res.ok || !json.staff) {
      setMessage(json.error?.message ?? 'Could not add staff member.');
      return;
    }
    setStaff((prev) => [...prev, json.staff!]);
    setName('');
    setPhone('');
    setBio('');
    setMessage('Staff member added with a linked staff resource.');
  }

  return (
    <div className="relative isolate min-h-screen">
      <SiteHeader area="dashboard" />
      <OwnerNav />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header>
          <h1 className="text-2xl font-bold tracking-tight">Staff</h1>
          <p className="text-sm text-fg-muted">
            Every employee automatically receives a linked row in <code>resources</code> so staff
            and stations share the exact same conflict-free engine.
          </p>
        </header>

        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Team ({staff.length})</CardTitle>
            </CardHeader>
            {staff.length === 0 ? (
              <EmptyState
                icon={<Users className="h-5 w-5" aria-hidden="true" />}
                title="No staff added yet"
                description="Add employees to assign services, hours, breaks, and default resources."
              />
            ) : (
              <ul className="divide-y divide-border">
                {staff.map((member) => (
                  <li key={member.id} className="py-3">
                    <p className="font-medium text-fg">{member.name}</p>
                    <p className="text-xs text-fg-muted">
                      {member.bio || 'No bio yet'} {member.phone ? `· ${member.phone}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Add staff member</CardTitle>
              <CardDescription>Creates employee + staff resource atomically.</CardDescription>
            </CardHeader>
            <form onSubmit={handleAddStaff} className="space-y-3">
              <div>
                <Label htmlFor="st-name">Full name</Label>
                <Input
                  id="st-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Arjun Nair"
                />
              </div>
              <div>
                <Label htmlFor="st-phone">Phone</Label>
                <Input
                  id="st-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 90000 00012"
                />
              </div>
              <div>
                <Label htmlFor="st-bio">Specialty / bio</Label>
                <Input
                  id="st-bio"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Scissor cuts & beard sculpting"
                />
              </div>
              <Button type="submit" className="w-full">
                Add team member
              </Button>
              {message && <p className="text-xs text-fg-muted">{message}</p>}
            </form>
          </Card>
        </div>
      </main>
    </div>
  );
}

