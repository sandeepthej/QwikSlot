import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { AdminNav } from '@/components/admin-nav';
import { SiteHeader } from '@/components/site-header';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getCurrentSessionProfile } from '@/lib/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseEnvConfigured } from '@/lib/utils';

export default async function AdminPage() {
  const profile = await getCurrentSessionProfile();

  let totalShops = 0;
  let pendingShops = 0;
  let approvedShops = 0;

  if (isSupabaseEnvConfigured() && profile?.role === 'admin') {
    const supabase = await createSupabaseServerClient();
    const [all, pending, approved] = await Promise.all([
      supabase.from('shops').select('*', { count: 'exact', head: true }),
      supabase.from('shops').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('shops').select('*', { count: 'exact', head: true }).eq('status', 'approved'),
    ]);
    totalShops = all.count ?? 0;
    pendingShops = pending.count ?? 0;
    approvedShops = approved.count ?? 0;
  }

  return (
    <div className="relative isolate min-h-screen">
      <SiteHeader area="admin" userEmail={profile?.email} userRole={profile?.role} />
      <AdminNav />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">Platform Console</h1>
          <p className="text-sm text-fg-muted">
            Governance view for Super Admin ({profile?.email}).
          </p>
        </header>

        <section className="grid gap-4 sm:grid-cols-3" aria-label="Platform metrics">
          <Card>
            <p className="text-xs font-medium uppercase tracking-wide text-fg-muted">Total shops</p>
            <p className="mt-2 text-3xl font-bold">{totalShops}</p>
          </Card>
          <Card>
            <p className="text-xs font-medium uppercase tracking-wide text-fg-muted">
              Pending review
            </p>
            <p className="mt-2 text-3xl font-bold text-status-occupied">{pendingShops}</p>
          </Card>
          <Card>
            <p className="text-xs font-medium uppercase tracking-wide text-fg-muted">Approved</p>
            <p className="mt-2 text-3xl font-bold text-status-available">{approvedShops}</p>
          </Card>
        </section>

        <Card className="flex flex-wrap items-center justify-between gap-4">
          <CardHeader className="mb-0">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4 text-accent" aria-hidden="true" />
              Shop Approval Queue
            </CardTitle>
            <CardDescription>
              Review pending registrations, verify details, and approve or reject with an audited
              reason.
            </CardDescription>
          </CardHeader>
          <Link
            href="/admin/approvals"
            className="tap-target inline-flex items-center rounded-control bg-accent px-4 text-sm font-medium text-accent-fg"
          >
            Open queue
          </Link>
        </Card>
      </main>
    </div>
  );
}
