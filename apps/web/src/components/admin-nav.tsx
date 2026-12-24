'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BarChart3, CheckSquare, CreditCard, Flag, LayoutGrid, LifeBuoy } from 'lucide-react';
import { GlossyBackdrop } from '@/components/glossy-backdrop';
import { cn } from '@/lib/utils';

const ITEMS = [
  { href: '/admin', label: 'Overview', icon: LayoutGrid },
  { href: '/admin/approvals', label: 'Shop Approvals', icon: CheckSquare },
  { href: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/admin/reconciliation', label: 'Reconciliation', icon: CreditCard },
  { href: '/admin/support', label: 'Support', icon: LifeBuoy },
  { href: '/admin/plans', label: 'Plans & Flags', icon: Flag },
];

export function AdminNav() {
  const pathname = usePathname();

  return (
    <>
      <GlossyBackdrop imageSrc="/images/admin-spa-bg.webp" />
      <nav
        aria-label="Admin console sections"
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

