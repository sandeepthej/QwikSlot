import { redirect } from 'next/navigation';
import { ROLE_HOME_PATH } from '@slotsync/shared';
import { LandingGateway } from '@/components/landing-gateway';
import { getCurrentSessionProfile } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const profile = await getCurrentSessionProfile();

  if (profile) {
    redirect(ROLE_HOME_PATH[profile.role]);
  }

  return <LandingGateway />;
}
