import Link from 'next/link';
import { Lock } from 'lucide-react';
import { ROLE_HOME_PATH } from '@slotsync/shared';
import { SiteHeader } from '@/components/site-header';
import { Card } from '@/components/ui/card';
import { getCurrentSessionProfile } from '@/lib/auth';

export default async function UnauthorizedPage() {
  const profile = await getCurrentSessionProfile();
  const safeHref = profile ? ROLE_HOME_PATH[profile.role] : '/login';

  return (
    <div className="min-h-screen bg-[#f5f6f8] text-slate-900 transition-colors duration-200 dark:bg-slate-950 dark:text-slate-100">
      <SiteHeader area="public" userEmail={profile?.email} userRole={profile?.role} />

      <main className="mx-auto flex min-h-[70vh] max-w-md items-center justify-center px-4 py-10">
        <Card className="w-full space-y-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-status-blocked-soft text-status-blocked">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold">Access restricted</h1>
          <p className="text-sm text-fg-muted">
            Your account role ({profile?.role ?? 'guest'}) does not have permission to view that
            area.
          </p>
          <Link
            href={safeHref}
            className="gloss-btn tap-target inline-flex w-full items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg shadow-md transition-all hover:bg-accent-hover"
          >
            Go to your area
          </Link>
        </Card>
      </main>
    </div>
  );
}

