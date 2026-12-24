import Link from 'next/link';
import { ExternalLink, QrCode } from 'lucide-react';
import { OwnerNav } from '@/components/owner-nav';
import { SiteHeader } from '@/components/site-header';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { getCurrentSessionProfile } from '@/lib/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseEnvConfigured } from '@/lib/utils';

export default async function QrPage() {
  const profile = await getCurrentSessionProfile();
  let shop: { name: string; slug: string; status: string } | null = null;

  if (isSupabaseEnvConfigured() && profile) {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase
      .from('shops')
      .select('name, slug, status')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    shop = data as { name: string; slug: string; status: string } | null;
  }

  return (
    <div className="relative isolate min-h-screen">
      <SiteHeader area="dashboard" userEmail={profile?.email} userRole={profile?.role} />
      <OwnerNav />

      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
        <header>
          <h1 className="text-2xl font-bold tracking-tight">Booking Link &amp; Printable QR</h1>
          <p className="text-sm text-fg-muted">
            Place this QR poster at your counter so walk-in customers can jump straight to your
            public booking page.
          </p>
        </header>

        {!shop ? (
          <Card>
            <EmptyState
              icon={<QrCode className="h-5 w-5" aria-hidden="true" />}
              title="No shop registered yet"
              description="Submit your shop via the Setup Wizard to generate your public link and QR poster."
            />
          </Card>
        ) : (
          <Card className="space-y-5 text-center print:border-0 print:shadow-none">
            <CardHeader className="mb-0">
              <CardTitle>{shop.name}</CardTitle>
              <CardDescription>
                Scan or open the link below to book an appointment directly.
              </CardDescription>
            </CardHeader>

            <div className="mx-auto flex h-44 w-44 flex-col items-center justify-center rounded-card border-2 border-dashed border-accent/50 bg-accent-soft/40 p-4">
              <QrCode className="h-20 w-20 text-accent" aria-hidden="true" />
              <span className="mt-2 font-mono text-[11px] font-semibold text-fg">
                /s/{shop.slug}
              </span>
            </div>

            <div className="space-y-2">
              <p className="font-mono text-sm text-fg">/s/{shop.slug}</p>
              <p className="text-xs text-fg-muted">
                Status: <strong className="capitalize">{shop.status}</strong>
                {shop.status !== 'approved'
                  ? ' — link returns 404 publicly until Super Admin approval.'
                  : ' — live for customers.'}
              </p>
            </div>

            {shop.status === 'approved' && (
              <Link
                href={`/s/${shop.slug}`}
                className="tap-target inline-flex items-center gap-2 rounded-control bg-accent px-5 text-sm font-medium text-accent-fg"
              >
                Preview public page
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
          </Card>
        )}
      </main>
    </div>
  );
}

