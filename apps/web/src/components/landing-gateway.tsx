'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, CalendarCheck2, ShieldCheck, Store, UserRound } from 'lucide-react';
import { useAppContext } from '@/components/providers';
import { SiteHeader } from '@/components/site-header';

interface GlossyRoleCardProps {
  href: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  cta: string;
}

function GlossyRoleCard({ href, icon, title, description, cta }: GlossyRoleCardProps) {
  const cardRef = React.useRef<HTMLDivElement | null>(null);
  const [spot, setSpot] = React.useState<{ x: number; y: number; active: boolean }>({
    x: 50,
    y: 50,
    active: false,
  });

  function handleMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    setSpot({
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
      active: true,
    });
  }

  return (
    <Link href={href} className="group block focus-visible:outline-none">
      <div
        ref={cardRef}
        onMouseMove={handleMove}
        onMouseLeave={() => setSpot((prev) => ({ ...prev, active: false }))}
        className="relative flex h-full flex-col justify-between gap-7 overflow-hidden rounded-3xl border border-white/80 bg-white/75 p-7 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.2),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl transition-all duration-300 ease-out group-hover:-translate-y-2 group-hover:border-teal-400/80 group-hover:bg-white/85 group-hover:shadow-[0_32px_70px_-16px_rgba(15,118,110,0.34),inset_0_1px_0_rgba(255,255,255,1)] group-focus-visible:ring-2 group-focus-visible:ring-accent active:scale-[0.99] dark:border-white/25 dark:bg-slate-900/55 dark:shadow-[0_24px_60px_-15px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.32)] dark:group-hover:border-teal-300/70 dark:group-hover:bg-slate-900/70 dark:group-hover:shadow-[0_32px_70px_-16px_rgba(45,212,191,0.35),inset_0_1px_0_rgba(255,255,255,0.45)]"
      >
        {/* Specular top glass sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-white/50 to-transparent dark:from-white/15"
        />

        {/* Interactive cursor-tracking glossy spotlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: spot.active ? 1 : 0,
            background: `radial-gradient(280px circle at ${spot.x}% ${spot.y}%, rgba(45, 212, 191, 0.28), transparent 70%)`,
          }}
        />

        <div className="relative z-10 space-y-4">
          <span className="gloss-btn inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-teal-500/30 bg-gradient-to-br from-teal-400/25 via-emerald-400/15 to-cyan-400/20 text-teal-700 shadow-[0_8px_20px_-6px_rgba(15,118,110,0.35),inset_0_1px_0_rgba(255,255,255,0.85)] transition-transform duration-300 group-hover:scale-110 dark:border-teal-300/40 dark:from-teal-300/25 dark:via-emerald-300/15 dark:to-cyan-300/20 dark:text-teal-200 dark:shadow-[0_8px_22px_-6px_rgba(45,212,191,0.45),inset_0_1px_0_rgba(255,255,255,0.35)]">
            {icon}
          </span>

          <div className="space-y-2">
            <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              {title}
            </h2>
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-100/90">
              {description}
            </p>
          </div>
        </div>

        {/* Advanced glossy pill action button */}
        <div className="relative z-10 pt-1">
          <span className="gloss-btn tap-target inline-flex w-full items-center justify-between gap-2 whitespace-nowrap rounded-2xl bg-gradient-to-r from-teal-600 via-emerald-500 to-teal-500 px-4 py-3 text-[13px] font-semibold text-white shadow-[0_10px_24px_-6px_rgba(15,118,110,0.6),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all duration-300 group-hover:from-teal-500 group-hover:via-emerald-400 group-hover:to-cyan-500 group-hover:shadow-[0_14px_30px_-6px_rgba(16,185,129,0.7),inset_0_1px_0_rgba(255,255,255,0.6)] dark:from-teal-300 dark:via-emerald-300 dark:to-cyan-300 dark:text-[#04211e] dark:shadow-[0_10px_26px_-6px_rgba(45,212,191,0.55),inset_0_1px_0_rgba(255,255,255,0.75)]">
            <span>{cta}</span>
            <ArrowRight
              className="h-4 w-4 shrink-0 transition-transform duration-300 group-hover:translate-x-1"
              aria-hidden="true"
            />
          </span>
        </div>
      </div>
    </Link>
  );
}

export function LandingGateway() {
  const { t } = useAppContext();

  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-100 transition-colors duration-300 dark:bg-slate-950">
      {/* Bright, crisp full-bleed studio photography (real img for instant first-paint in both modes) */}
      <img
        src="/images/hero-studio.jpg?v=2"
        alt=""
        aria-hidden="true"
        fetchPriority="high"
        className="pointer-events-none absolute inset-0 h-full w-full scale-[1.02] object-cover object-center brightness-[1.03] contrast-[1.04] saturate-[1.06] transition-[filter] duration-500 dark:brightness-[0.8] dark:contrast-[1.08] dark:saturate-[1.1]"
      />

      {/* Dual-mode luminous veil: airy clear pearl in light mode, balanced smoky glass in dark mode */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/45 via-white/20 to-white/50 transition-colors duration-500 dark:from-slate-950/60 dark:via-slate-950/40 dark:to-slate-950/65"
      />

      {/* Soft ambient floating glow orbs for depth & life */}
      <div
        aria-hidden="true"
        className="ambient-orb pointer-events-none absolute -top-20 left-[12%] h-72 w-72 rounded-full bg-teal-300/35 blur-3xl dark:bg-teal-400/20"
      />
      <div
        aria-hidden="true"
        className="ambient-orb-slow pointer-events-none absolute -bottom-24 right-[10%] h-80 w-80 rounded-full bg-emerald-300/30 blur-3xl dark:bg-cyan-400/20"
      />

      <div className="relative z-10 flex min-h-screen flex-col">
        <SiteHeader area="public" variant="overlay" />

        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-12 px-4 pb-12 pt-24 sm:px-6 sm:pb-16 sm:pt-28">
          <section className="mx-auto max-w-4xl space-y-5 text-center">
            <div className="inline-flex items-center gap-2.5 rounded-full border border-white/80 bg-white/80 px-4 py-1.5 text-xs font-semibold text-teal-800 shadow-[0_8px_24px_-6px_rgba(15,118,110,0.22),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl dark:border-teal-300/40 dark:bg-slate-950/60 dark:text-teal-200 dark:shadow-[0_8px_24px_-6px_rgba(45,212,191,0.3)]">
              <span className="relative flex h-2 w-2" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75 dark:bg-teal-300" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600 dark:bg-teal-300" />
              </span>
              <CalendarCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.tagline}</span>
            </div>

            <h1 className="text-4xl font-extrabold tracking-tight text-slate-950 [text-shadow:0_0_28px_rgba(255,255,255,0.95),0_2px_10px_rgba(255,255,255,0.85)] sm:text-5xl lg:text-6xl dark:text-white dark:[text-shadow:0_4px_24px_rgba(0,0,0,0.75)]">
              {t.home.heroTitle}
            </h1>

            <p className="mx-auto max-w-2xl rounded-2xl border border-white/70 bg-white/65 px-5 py-2.5 text-base font-medium text-slate-900 shadow-sm backdrop-blur-md dark:border-white/15 dark:bg-slate-950/45 dark:text-slate-100">
              {t.home.heroBody}
            </p>
          </section>

          <section
            className="grid gap-6 md:grid-cols-3"
            aria-label="Choose how you want to sign in"
          >
            <GlossyRoleCard
              href="/login?role=customer"
              icon={<UserRound className="h-6 w-6" aria-hidden="true" />}
              title="Customer Sign In"
              description="Verify with mobile OTP to discover shops near your location, browse live slots, and manage your bookings."
              cta="Continue as customer"
            />

            <GlossyRoleCard
              href="/login?role=owner"
              icon={<Store className="h-6 w-6" aria-hidden="true" />}
              title="Shop Owner"
              description="Sign in or create an owner account to register your shop, set hours, services, staff, resources, and manage walk-ins."
              cta="Owner sign in / Register shop"
            />

            <GlossyRoleCard
              href="/login?role=admin"
              icon={<ShieldCheck className="h-6 w-6" aria-hidden="true" />}
              title="Admin Console"
              description="Platform team login to review shop approvals, monitor live analytics, plans, reconciliation, and support tickets."
              cta="Open admin sign in"
            />
          </section>
        </main>
      </div>
    </div>
  );
}
