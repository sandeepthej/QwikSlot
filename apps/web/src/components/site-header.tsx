'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LogOut, Moon, Scissors, Sun } from 'lucide-react';
import { LOCALE_LABELS, SUPPORTED_LOCALES, type SupportedLocale } from '@slotsync/shared';
import { useAppContext } from './providers';
import { Button } from './ui/button';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { isSupabaseEnvConfigured } from '@/lib/utils';

interface SiteHeaderProps {
  area?: 'public' | 'account' | 'dashboard' | 'admin';
  userEmail?: string | null;
  userRole?: string | null;
  variant?: 'default' | 'overlay';
}

export function SiteHeader({
  area = 'public',
  userEmail,
  userRole,
  variant = 'default',
}: SiteHeaderProps) {
  const isOverlay = variant === 'overlay';
  const { theme, toggleTheme, locale, setLocale, t } = useAppContext();
  const router = useRouter();
  const [detectedUser, setDetectedUser] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (userEmail !== undefined || !isSupabaseEnvConfigured()) return;
    let active = true;
    const supabase = createSupabaseBrowserClient();
    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (active && data.user) {
          setDetectedUser(data.user.email ?? data.user.phone ?? 'Account');
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [userEmail]);

  const effectiveUser = userEmail ?? detectedUser;

  async function handleSignOut() {
    if (isSupabaseEnvConfigured()) {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
    }
    setDetectedUser(null);
    router.push('/');
    router.refresh();
  }

  return (
    <header
      className={
        isOverlay
          ? 'fixed inset-x-0 top-0 z-40 border-b-0 bg-transparent text-slate-900 shadow-none transition-colors duration-300 dark:text-white'
          : 'sticky top-0 z-40 border-b border-border bg-surface/85 backdrop-blur-xl transition-colors duration-300'
      }
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className={`tap-target inline-flex items-center gap-2.5 rounded-control font-bold tracking-tight transition-opacity hover:opacity-90 ${
              isOverlay
                ? 'text-slate-900 [text-shadow:0_1px_12px_rgba(255,255,255,0.9)] dark:text-white dark:[text-shadow:0_2px_12px_rgba(0,0,0,0.75)]'
                : 'text-fg'
            }`}
          >
            <span className="gloss-btn flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-teal-700 text-white shadow-[0_6px_16px_-4px_rgba(15,118,110,0.55),inset_0_1px_0_rgba(255,255,255,0.45)] dark:from-teal-300 dark:to-teal-600 dark:text-[#04211e]">
              <Scissors className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-lg">{t.appName}</span>
          </Link>

          {area === 'admin' && (
            <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent">
              Super Admin
            </span>
          )}
          {area === 'dashboard' && (
            <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-semibold text-fg-muted">
              {userRole === 'staff' ? t.dashboard.roleBadgeStaff : t.dashboard.roleBadgeOwner}
            </span>
          )}
        </div>

        <nav className="flex items-center gap-1.5 sm:gap-2" aria-label="Primary navigation">
          <label className="sr-only" htmlFor="locale-select">
            {t.common.language}
          </label>
          <select
            id="locale-select"
            value={locale}
            onChange={(e) => setLocale(e.target.value as SupportedLocale)}
            className={
              isOverlay
                ? 'tap-target hidden rounded-xl border border-slate-900/15 bg-white/75 px-3 text-xs font-semibold text-slate-900 shadow-sm backdrop-blur-md transition hover:bg-white sm:block dark:border-white/20 dark:bg-slate-900/60 dark:text-white dark:hover:bg-slate-900/80 [&>option]:bg-white [&>option]:text-slate-900 dark:[&>option]:bg-slate-900 dark:[&>option]:text-white'
                : 'tap-target hidden rounded-control border border-border bg-surface px-2 text-xs font-medium text-fg sm:block'
            }
            aria-label={t.common.language}
          >
            {SUPPORTED_LOCALES.map((loc) => (
              <option key={loc} value={loc}>
                {LOCALE_LABELS[loc]}
              </option>
            ))}
          </select>

          <Button
            variant="ghost"
            size="sm"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? t.common.themeLight : t.common.themeDark}
            title={theme === 'dark' ? t.common.themeLight : t.common.themeDark}
            className={
              isOverlay
                ? 'rounded-xl border border-slate-900/10 bg-white/60 text-slate-900 shadow-sm backdrop-blur-md hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-amber-200 dark:hover:bg-white/20'
                : 'rounded-xl border border-transparent hover:border-border'
            }
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>

          {effectiveUser ? (
            <Button
              variant="outline"
              size="sm"
              onClick={handleSignOut}
              className={
                isOverlay
                  ? 'rounded-xl border-slate-900/15 bg-white/75 text-slate-900 backdrop-blur-md hover:bg-white dark:border-white/20 dark:bg-slate-900/60 dark:text-white dark:hover:bg-slate-900/80'
                  : undefined
              }
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t.nav.signOut}</span>
            </Button>
          ) : (
            !isOverlay && (
              <Link
                href="/login"
                className="gloss-btn tap-target inline-flex items-center justify-center rounded-xl bg-gradient-to-b from-teal-500 to-teal-700 px-5 text-sm font-semibold text-white shadow-[0_8px_20px_-6px_rgba(15,118,110,0.65),inset_0_1px_0_rgba(255,255,255,0.4)] transition-all duration-200 hover:-translate-y-0.5 hover:from-teal-400 hover:to-teal-600 active:scale-[0.97] dark:from-teal-300 dark:to-teal-500 dark:text-[#04211e] dark:shadow-[0_8px_24px_-6px_rgba(45,212,191,0.6),inset_0_1px_0_rgba(255,255,255,0.6)]"
              >
                {t.nav.signIn}
              </Link>
            )
          )}
        </nav>
      </div>
    </header>
  );
}

