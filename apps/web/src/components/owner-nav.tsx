'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  BarChart3,
  Boxes,
  CalendarDays,
  ClipboardList,
  IndianRupee,
  LayoutDashboard,
  ListOrdered,
  QrCode,
  Scissors,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { GlossyBackdrop } from '@/components/glossy-backdrop';
import { cn } from '@/lib/utils';

const ITEMS = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/dashboard/live', label: 'Live Today', icon: Activity },
  { href: '/dashboard/board', label: 'Resource Board', icon: Boxes },
  { href: '/dashboard/calendar', label: 'Calendar', icon: CalendarDays },
  { href: '/dashboard/queue', label: 'Walk-in Queue', icon: ListOrdered },
  { href: '/dashboard/capacity', label: 'Capacity', icon: SlidersHorizontal },
  { href: '/dashboard/payouts', label: 'Payouts', icon: IndianRupee },
  { href: '/dashboard/reports', label: 'Reports', icon: BarChart3 },
  { href: '/dashboard/onboarding', label: 'Setup Wizard', icon: ClipboardList },
  { href: '/dashboard/services', label: 'Services', icon: Scissors },
  { href: '/dashboard/staff', label: 'Staff', icon: Users },
  { href: '/dashboard/resources', label: 'Resources', icon: Boxes },
  { href: '/dashboard/qr', label: 'QR & Link', icon: QrCode },
];

export function OwnerNav() {
  const pathname = usePathname();

  return (
    <>
      <GlossyBackdrop imageSrc="/images/owner-luxe-bg.jpg" />
      <nav
        aria-label="Owner dashboard sections"
        className="relative z-10 border-b border-white/60 bg-white/65 backdrop-blur-xl dark:border-white/15 dark:bg-slate-950/60"
      >
        <div className="mx-auto flex max-w-6xl gap-1.5 overflow-x-auto px-4 py-2 sm:px-6">
          {ITEMS.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  'tap-target inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 text-sm font-medium transition-all duration-200',
                  active
                    ? 'gloss-btn bg-teal-700 text-white shadow-sm dark:bg-teal-500 dark:text-slate-950'
                    : 'text-slate-700 hover:bg-white/70 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/10 dark:hover:text-white',
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}

