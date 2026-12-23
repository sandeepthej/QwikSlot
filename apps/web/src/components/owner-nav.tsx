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
    <nav
      aria-label="Owner dashboard sections"
      className="border-b border-border bg-surface/60"
    >
      <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 py-2 sm:px-6">
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                'tap-target inline-flex shrink-0 items-center gap-2 rounded-control px-3.5 text-sm font-medium transition-colors',
                active
                  ? 'bg-accent-soft text-accent'
                  : 'text-fg-muted hover:bg-surface-muted hover:text-fg',
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

