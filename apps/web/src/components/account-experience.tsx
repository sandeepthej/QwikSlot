'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChevronDown,
  Crown,
  Droplets,
  Flower2,
  LogOut,
  MapPin,
  Moon,
  Scissors,
  Settings,
  Sparkles,
  Sun,
  User,
  X,
} from 'lucide-react';
import {
  LOCALE_LABELS,
  SUPPORTED_LOCALES,
  formatInrFromPaise,
  type SupportedLocale,
} from '@slotsync/shared';
import { NearbyShopsExplorer } from '@/components/nearby-shops-explorer';
import { useAppContext } from '@/components/providers';
import { EmptyState } from '@/components/ui/feedback';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { isSupabaseEnvConfigured } from '@/lib/utils';

export interface AccountBookingItem {
  id: string;
  booking_code: string;
  status: string;
  starts_at: string;
  total_price_paise: number;
  shopName: string;
  shopSlug: string;
}

interface AccountExperienceProps {
  userName: string;
  userEmail: string | null;
  userPhone: string | null;
  userRole: string;
  bookings: AccountBookingItem[];
}

const MENU_CATEGORIES = [
  { key: '', label: 'All', subtitle: 'Every approved studio' },
  { key: 'men', label: 'Men', subtitle: 'Barbers & grooming' },
  { key: 'women', label: 'Women', subtitle: 'Salons, hair & beauty' },
  { key: 'unisex', label: 'Unisex', subtitle: 'Modern studios & spas' },
] as const;

const SHOWCASE_PORTALS = [
  {
    key: 'men',
    title: 'Men',
    tagline: 'Precision fades, beard sculpting & executive grooming',
    accent: 'from-sky-500/20 via-teal-500/15 to-emerald-500/20',
    border: 'hover:border-sky-400/70 dark:hover:border-sky-300/60',
    badge: 'border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-200',
    icon: Scissors,
  },
  {
    key: 'women',
    title: 'Women',
    tagline: 'Luxury hair couture, botanical facials & bridal care',
    accent: 'from-pink-500/20 via-rose-400/15 to-amber-400/20',
    border: 'hover:border-pink-400/70 dark:hover:border-pink-300/60',
    badge: 'border-pink-500/30 bg-pink-500/10 text-pink-800 dark:text-pink-200',
    icon: Flower2,
  },
  {
    key: 'unisex',
    title: 'Unisex',
    tagline: 'Contemporary styling lounges & holistic wellness spas',
    accent: 'from-violet-500/20 via-teal-500/15 to-cyan-500/20',
    border: 'hover:border-violet-400/70 dark:hover:border-violet-300/60',
    badge: 'border-violet-500/30 bg-violet-500/10 text-violet-800 dark:text-violet-200',
    icon: Crown,
  },
] as const;

export function AccountExperience({
  userName,
  userEmail,
  userPhone,
  userRole,
  bookings,
}: AccountExperienceProps) {
  const { theme, toggleTheme, locale, setLocale, t } = useAppContext();
  const router = useRouter();

  const [view, setView] = React.useState<'showcase' | 'explore'>('showcase');
  const [selectedAudience, setSelectedAudience] = React.useState<string>('');
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [profileOpen, setProfileOpen] = React.useState(false);
  const [tilt, setTilt] = React.useState({ rx: 0, ry: 0 });

  const settingsRef = React.useRef<HTMLDivElement | null>(null);
  const bookingsSectionRef = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  function enterCategory(audienceKey: string) {
    setSelectedAudience(audienceKey);
    setView('explore');
    setSettingsOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleStageMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -py * 14, ry: px * 16 });
  }

  async function handleSignOut() {
    setSettingsOpen(false);
    if (isSupabaseEnvConfigured()) {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
    }
    router.push('/');
    router.refresh();
  }

  const activeCategoryLabel =
    MENU_CATEGORIES.find((item) => item.key === selectedAudience)?.label ?? 'All';

  return (
    <div className="relative flex min-h-screen flex-col">
      {/* Top AJIO-inspired Menu Bar */}
      <header className="sticky top-0 z-40 border-b border-white/60 bg-white/75 backdrop-blur-2xl transition-colors duration-300 dark:border-white/15 dark:bg-slate-950/75">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Left: Brand Logo (returns to 3D Showcase) */}
          <button
            type="button"
            onClick={() => {
              setView('showcase');
              setSettingsOpen(false);
            }}
            className="tap-target inline-flex items-center gap-2.5 rounded-xl text-left font-bold tracking-tight text-slate-900 transition-opacity hover:opacity-90 dark:text-white"
          >
            <span className="gloss-btn flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-teal-700 text-white shadow-[0_6px_16px_-4px_rgba(15,118,110,0.55),inset_0_1px_0_rgba(255,255,255,0.45)] dark:from-teal-300 dark:to-teal-600 dark:text-[#04211e]">
              <Scissors className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-lg">{t.appName}</span>
          </button>

          {/* Center: Menu Bar Categories (ALL · MEN · WOMEN · UNISEX) */}
          <nav
            aria-label="Category navigation"
            className="hidden items-center gap-1 rounded-2xl border border-slate-900/10 bg-white/70 p-1 shadow-inner backdrop-blur-md md:flex dark:border-white/15 dark:bg-slate-900/70"
          >
            {MENU_CATEGORIES.map((item) => {
              const isActive = view === 'explore' && selectedAudience === item.key;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => enterCategory(item.key)}
                  className={`rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wider transition-all duration-200 ${
                    isActive
                      ? 'gloss-btn bg-gradient-to-r from-teal-600 to-emerald-500 text-white shadow-sm dark:from-teal-300 dark:to-emerald-300 dark:text-[#04211e]'
                      : 'text-slate-700 hover:bg-slate-900/5 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/10 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Right: Language, Theme, Settings (Our Profile + Sign out) */}
          <div className="flex items-center gap-2">
            <label className="sr-only" htmlFor="account-locale-select">
              {t.common.language}
            </label>
            <select
              id="account-locale-select"
              value={locale}
              onChange={(e) => setLocale(e.target.value as SupportedLocale)}
              className="tap-target hidden rounded-xl border border-slate-900/15 bg-white/80 px-2.5 text-xs font-semibold text-slate-900 shadow-sm backdrop-blur-md transition hover:bg-white sm:block dark:border-white/20 dark:bg-slate-900/70 dark:text-white dark:hover:bg-slate-900 [&>option]:bg-white [&>option]:text-slate-900 dark:[&>option]:bg-slate-900 dark:[&>option]:text-white"
              aria-label={t.common.language}
            >
              {SUPPORTED_LOCALES.map((loc) => (
                <option key={loc} value={loc}>
                  {LOCALE_LABELS[loc]}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="tap-target inline-flex items-center justify-center rounded-xl border border-slate-900/15 bg-white/80 px-2.5 text-slate-900 shadow-sm backdrop-blur-md transition hover:bg-white dark:border-white/20 dark:bg-slate-900/70 dark:text-white dark:hover:bg-slate-900"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            {/* Settings Dropdown */}
            <div className="relative" ref={settingsRef}>
              <button
                type="button"
                onClick={() => setSettingsOpen((prev) => !prev)}
                aria-expanded={settingsOpen}
                aria-haspopup="menu"
                className="tap-target inline-flex items-center gap-1.5 rounded-xl border border-slate-900/15 bg-white/85 px-3 text-xs font-semibold text-slate-900 shadow-sm backdrop-blur-md transition hover:bg-white dark:border-white/20 dark:bg-slate-900/75 dark:text-white dark:hover:bg-slate-900"
              >
                <Settings className="h-4 w-4 text-teal-600 dark:text-teal-300" aria-hidden="true" />
                <span className="hidden sm:inline">Settings</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-200 ${
                    settingsOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {settingsOpen && (
                <div
                  role="menu"
                  aria-label="Account settings"
                  className="absolute right-0 mt-2 w-56 overflow-hidden rounded-2xl border border-white/80 bg-white/95 p-1.5 shadow-[0_20px_50px_-12px_rgba(15,23,42,0.28)] backdrop-blur-2xl dark:border-white/20 dark:bg-slate-900/95 dark:shadow-[0_20px_50px_-12px_rgba(0,0,0,0.75)]"
                >
                  <div className="border-b border-slate-900/10 px-3 py-2 dark:border-white/10">
                    <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {userName}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {userPhone ?? userEmail ?? 'Customer Account'}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setSettingsOpen(false);
                      setProfileOpen(true);
                    }}
                    className="mt-1 flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-slate-800 transition hover:bg-teal-500/10 hover:text-teal-800 dark:text-slate-100 dark:hover:bg-teal-400/15 dark:hover:text-teal-200"
                  >
                    <User className="h-4 w-4 text-teal-600 dark:text-teal-300" aria-hidden="true" />
                    Our Profile
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleSignOut}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-rose-700 transition hover:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/15"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Category Bar */}
        <div className="flex items-center justify-center gap-1.5 border-t border-slate-900/5 px-4 py-2 md:hidden dark:border-white/10">
          {MENU_CATEGORIES.map((item) => {
            const isActive = view === 'explore' && selectedAudience === item.key;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => enterCategory(item.key)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold uppercase tracking-wide transition ${
                  isActive
                    ? 'bg-teal-600 text-white dark:bg-teal-300 dark:text-[#04211e]'
                    : 'bg-white/60 text-slate-700 dark:bg-slate-900/60 dark:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-8 sm:px-6">
        {view === 'showcase' ? (
          <div className="space-y-10">
            {/* Animated 3D Salon & Beauty Care Showcase Hero */}
            <section
              onMouseMove={handleStageMove}
              onMouseLeave={() => setTilt({ rx: 0, ry: 0 })}
              className="relative overflow-hidden rounded-[2rem] border border-white/80 bg-white/65 p-6 shadow-[0_30px_80px_-20px_rgba(15,23,42,0.22),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-2xl sm:p-10 dark:border-white/20 dark:bg-slate-900/55 dark:shadow-[0_30px_80px_-20px_rgba(0,0,0,0.65)]"
            >
              <div className="grid items-center gap-10 lg:grid-cols-12">
                {/* Left Copy */}
                <div className="space-y-5 lg:col-span-6">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-500/25 bg-teal-500/10 px-3.5 py-1 text-xs font-semibold text-teal-800 dark:border-teal-300/35 dark:bg-teal-400/15 dark:text-teal-200">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Welcome back, {userName}
                  </span>

                  <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-slate-950 sm:text-5xl dark:text-white">
                    Salon &amp; Beauty Care,{' '}
                    <span className="bg-gradient-to-r from-teal-600 via-emerald-500 to-cyan-600 bg-clip-text text-transparent dark:from-teal-300 dark:via-emerald-200 dark:to-cyan-300">
                      Reimagined in 3D
                    </span>
                  </h1>

                  <p className="max-w-xl text-sm leading-relaxed text-slate-700 sm:text-base dark:text-slate-200">
                    Choose <strong>All</strong>, <strong>Men</strong>, <strong>Women</strong>, or{' '}
                    <strong>Unisex</strong> from the menu bar above—or pick a studio experience
                    below—to explore live maps, curated salons, and instant slot bookings.
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => enterCategory('')}
                      className="gloss-btn tap-target inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-teal-600 via-emerald-500 to-teal-500 px-6 py-3 text-sm font-semibold text-white shadow-[0_14px_30px_-8px_rgba(15,118,110,0.6)] transition-all hover:-translate-y-0.5 hover:from-teal-500 hover:to-cyan-500 dark:from-teal-300 dark:via-emerald-300 dark:to-cyan-300 dark:text-[#04211e]"
                    >
                      <span>Explore All Salons &amp; Map</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setProfileOpen(true)}
                      className="tap-target inline-flex items-center gap-2 rounded-2xl border border-slate-900/15 bg-white/80 px-5 py-3 text-sm font-semibold text-slate-800 shadow-sm backdrop-blur-md transition hover:-translate-y-0.5 hover:bg-white dark:border-white/20 dark:bg-slate-950/60 dark:text-white dark:hover:bg-slate-900"
                    >
                      <CalendarDays className="h-4 w-4 text-teal-600 dark:text-teal-300" aria-hidden="true" />
                      <span>My Bookings ({bookings.length})</span>
                    </button>
                  </div>
                </div>

                {/* Right Interactive 3D Animated Salon & Beauty Stage */}
                <div className="relative flex min-h-[320px] items-center justify-center lg:col-span-6">
                  <div
                    className="relative flex h-72 w-72 items-center justify-center transition-transform duration-200 ease-out sm:h-80 sm:w-80"
                    style={{
                      transform: `perspective(1200px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
                      transformStyle: 'preserve-3d',
                    }}
                  >
                    {/* Glowing 3D Floor Ring */}
                    <div
                      aria-hidden="true"
                      className="animate-3d-ring absolute bottom-2 h-44 w-44 rounded-full border-2 border-teal-400/50 bg-gradient-to-tr from-teal-400/20 via-rose-300/20 to-amber-300/20 blur-[1px] dark:border-teal-300/45"
                    />

                    {/* Main Floating 3D Beauty Mirror Card */}
                    <div className="animate-3d-hover relative flex h-56 w-48 flex-col items-center justify-center rounded-[2.25rem] border border-white/90 bg-gradient-to-br from-white/90 via-rose-50/70 to-teal-50/80 p-5 shadow-[0_30px_60px_-15px_rgba(15,118,110,0.38),inset_0_2px_4px_rgba(255,255,255,1)] backdrop-blur-xl dark:border-white/30 dark:from-slate-800/85 dark:via-slate-900/80 dark:to-teal-950/80 dark:shadow-[0_30px_60px_-15px_rgba(45,212,191,0.35)]">
                      {/* Specular Sheen */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-[2.25rem] bg-gradient-to-tr from-transparent via-white/40 to-white/70 opacity-60 dark:via-white/5 dark:to-white/15"
                      />

                      {/* 3D Layered Mirror Emblem */}
                      <div
                        className="relative flex h-24 w-24 items-center justify-center rounded-full border-2 border-teal-400/60 bg-gradient-to-br from-teal-500 via-emerald-400 to-cyan-500 text-white shadow-[0_16px_30px_-8px_rgba(15,118,110,0.65)] dark:from-teal-300 dark:via-emerald-300 dark:to-cyan-300 dark:text-[#04211e]"
                        style={{ transform: 'translateZ(36px)' }}
                      >
                        <Sparkles className="h-10 w-10" aria-hidden="true" />
                      </div>

                      <div className="mt-4 text-center" style={{ transform: 'translateZ(24px)' }}>
                        <p className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
                          Luxury Care
                        </p>
                        <p className="mt-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          Hair · Skin · Grooming · Spa
                        </p>
                      </div>

                      {/* Orbiting 3D Beauty Elements */}
                      <div
                        className="animate-3d-orbit absolute -right-6 -top-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/90 bg-white/90 text-rose-500 shadow-lg backdrop-blur-md dark:border-white/25 dark:bg-slate-800/90 dark:text-rose-300"
                        aria-hidden="true"
                      >
                        <Flower2 className="h-6 w-6" />
                      </div>

                      <div
                        className="animate-3d-orbit absolute -bottom-3 -left-6 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/90 bg-white/90 text-teal-600 shadow-lg backdrop-blur-md dark:border-white/25 dark:bg-slate-800/90 dark:text-teal-300"
                        style={{ animationDelay: '-5s' }}
                        aria-hidden="true"
                      >
                        <Scissors className="h-6 w-6" />
                      </div>

                      <div
                        className="animate-3d-orbit absolute -left-8 top-12 flex h-10 w-10 items-center justify-center rounded-2xl border border-white/90 bg-white/90 text-amber-500 shadow-lg backdrop-blur-md dark:border-white/25 dark:bg-slate-800/90 dark:text-amber-300"
                        style={{ animationDelay: '-9s' }}
                        aria-hidden="true"
                      >
                        <Droplets className="h-5 w-5" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* 3D Interactive Category Portals (Men / Women / Unisex) */}
            <section aria-label="Choose your grooming or beauty category" className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-slate-950 sm:text-2xl dark:text-white">
                    Step Inside Your Experience
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    Select a category to open live salons, interactive maps, and instant bookings.
                  </p>
                </div>
              </div>

              <div className="grid gap-5 md:grid-cols-3">
                {SHOWCASE_PORTALS.map((portal) => {
                  const Icon = portal.icon;
                  return (
                    <button
                      key={portal.key}
                      type="button"
                      onClick={() => enterCategory(portal.key)}
                      className={`group relative flex flex-col justify-between gap-5 overflow-hidden rounded-3xl border border-white/80 bg-white/75 p-6 text-left shadow-[0_20px_50px_-15px_rgba(15,23,42,0.16),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl transition-all duration-300 hover:-translate-y-2 hover:shadow-[0_28px_60px_-15px_rgba(15,118,110,0.28)] dark:border-white/20 dark:bg-slate-900/60 ${portal.border}`}
                    >
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${portal.accent} opacity-60 transition-opacity group-hover:opacity-100`}
                      />
                      <div className="relative z-10 flex items-center justify-between">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wide ${portal.badge}`}
                        >
                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                          {portal.title}
                        </span>
                        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/80 text-slate-800 shadow-sm transition-transform group-hover:translate-x-1 dark:bg-slate-950/70 dark:text-white">
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </span>
                      </div>

                      <div className="relative z-10 space-y-1.5">
                        <h3 className="text-xl font-extrabold text-slate-950 dark:text-white">
                          {portal.title}&apos;s Studios
                        </h3>
                        <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                          {portal.tagline}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Inside View Context Header */}
            <header className="relative overflow-hidden rounded-3xl border border-white/80 bg-white/75 p-5 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.16),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-2xl sm:p-6 dark:border-white/20 dark:bg-slate-900/55">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setView('showcase')}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-900/15 bg-white/80 px-3 py-1 text-xs font-semibold text-slate-700 transition hover:bg-white dark:border-white/20 dark:bg-slate-950/60 dark:text-slate-200 dark:hover:bg-slate-900"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Back to Showcase
                  </button>
                  <h1 className="text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
                    {activeCategoryLabel === 'All'
                      ? 'All Approved Salons & Studios'
                      : `${activeCategoryLabel}'s Salons & Studios`}
                  </h1>
                  <p className="text-sm text-slate-700 dark:text-slate-200">
                    Explore nearby shops on the live map, compare services, and book your slot.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    bookingsSectionRef.current?.scrollIntoView({ behavior: 'smooth' })
                  }
                  className="rounded-2xl border border-white/80 bg-white/85 px-4 py-2.5 text-center shadow-sm backdrop-blur-md transition hover:bg-white dark:border-white/15 dark:bg-slate-950/60 dark:hover:bg-slate-900"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    My Bookings
                  </p>
                  <p className="text-xl font-bold text-teal-700 dark:text-teal-300">
                    {bookings.length}
                  </p>
                </button>
              </div>
            </header>

            {/* Shops + Interactive Map */}
            <NearbyShopsExplorer
              selectedAudience={selectedAudience}
              onAudienceChange={setSelectedAudience}
            />

            {/* My Bookings Glass Card */}
            <section
              ref={bookingsSectionRef}
              aria-label="My Bookings"
              className="relative overflow-hidden rounded-3xl border border-white/80 bg-white/75 p-6 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-2xl dark:border-white/20 dark:bg-slate-900/55 dark:shadow-[0_24px_60px_-15px_rgba(0,0,0,0.6)]"
            >
              <div className="mb-4">
                <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                  My Bookings
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Your upcoming and past appointments with manage links and receipts.
                </p>
              </div>

              {bookings.length === 0 ? (
                <EmptyState
                  icon={<CalendarDays className="h-5 w-5" aria-hidden="true" />}
                  title="No bookings yet"
                  description="Pick a shop above to book your first live open slot."
                />
              ) : (
                <div className="space-y-3">
                  {bookings.map((booking) => (
                    <div
                      key={booking.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/75 bg-white/70 px-4 py-3 text-sm shadow-sm backdrop-blur-md transition hover:-translate-y-0.5 hover:bg-white dark:border-white/15 dark:bg-slate-950/50 dark:hover:bg-slate-900/80"
                    >
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {booking.shopName} · <code>{booking.booking_code}</code>
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {new Date(booking.starts_at).toLocaleString('en-IN')} ·{' '}
                          {formatInrFromPaise(booking.total_price_paise)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="rounded-full border border-teal-500/25 bg-teal-500/10 px-2.5 py-0.5 text-xs font-semibold capitalize text-teal-800 dark:border-teal-300/30 dark:text-teal-200">
                          {booking.status.replace('_', ' ')}
                        </span>
                        <Link
                          href={`/b/${booking.booking_code}`}
                          className="gloss-btn rounded-xl bg-gradient-to-r from-teal-600 to-emerald-500 px-3 py-1.5 text-xs font-semibold text-white shadow-sm dark:from-teal-300 dark:to-emerald-300 dark:text-[#04211e]"
                        >
                          Manage
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Our Profile Modal (opened from Settings -> Our Profile) */}
      {profileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="our-profile-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"
        >
          <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-white/80 bg-white/95 p-6 shadow-2xl backdrop-blur-2xl dark:border-white/20 dark:bg-slate-900/95">
            <button
              type="button"
              onClick={() => setProfileOpen(false)}
              aria-label="Close profile dialog"
              className="absolute right-4 top-4 rounded-xl p-2 text-slate-500 transition hover:bg-slate-900/5 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-500 text-white shadow-md dark:from-teal-300 dark:to-emerald-300 dark:text-[#04211e]">
                <User className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="our-profile-title"
                  className="text-lg font-bold text-slate-950 dark:text-white"
                >
                  Our Profile
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Signed-in QwikSlot account details
                </p>
              </div>
            </div>

            <dl className="mt-5 space-y-3 rounded-2xl border border-slate-900/10 bg-slate-50/80 p-4 text-sm dark:border-white/10 dark:bg-slate-950/60">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400">Name</dt>
                <dd className="font-semibold text-slate-900 dark:text-white">{userName}</dd>
              </div>
              {userPhone && (
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400">Mobile</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white">{userPhone}</dd>
                </div>
              )}
              {userEmail && (
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400">Email</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white">{userEmail}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400">Role</dt>
                <dd className="font-semibold capitalize text-teal-700 dark:text-teal-300">
                  {userRole}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400">Total Bookings</dt>
                <dd className="font-semibold text-slate-900 dark:text-white">{bookings.length}</dd>
              </div>
            </dl>

            <div className="mt-5 flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  enterCategory('');
                }}
                className="gloss-btn flex-1 rounded-2xl bg-gradient-to-r from-teal-600 to-emerald-500 px-4 py-2.5 text-xs font-semibold text-white shadow-sm dark:from-teal-300 dark:to-emerald-300 dark:text-[#04211e]"
              >
                <span className="inline-flex items-center justify-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  Browse Shops &amp; Map
                </span>
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-500/20 dark:text-rose-300"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

