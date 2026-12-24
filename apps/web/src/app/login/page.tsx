'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Mail,
  Phone,
  Shield,
  Sparkles,
} from 'lucide-react';
import { ROLE_HOME_PATH, type UserRole } from '@slotsync/shared';
import { useAppContext } from '@/components/providers';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { PUBLIC_API_URL, isSupabaseEnvConfigured } from '@/lib/utils';

type AuthTab = 'customer' | 'team';
type CustomerMethod = 'otp' | 'email';

function LoginForm() {
  const { t } = useAppContext();
  const router = useRouter();
  const searchParams = useSearchParams();
  const setupNotice = searchParams.get('setup') === 'supabase';
  const roleParam = searchParams.get('role');
  const isCustomerPortal = roleParam === 'customer';

  const [tab, setTab] = React.useState<AuthTab>(roleParam === 'customer' ? 'customer' : 'team');
  const [customerMethod, setCustomerMethod] = React.useState<CustomerMethod>('otp');
  const [customerEmailMode, setCustomerEmailMode] = React.useState<'signin' | 'signup'>('signin');
  const [ownerMode, setOwnerMode] = React.useState<'signin' | 'signup'>('signin');
  const [ownerFullName, setOwnerFullName] = React.useState('');

  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [info, setInfo] = React.useState<string | null>(null);

  // Email/password fields (shared for customer email & team login)
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [customerEmailName, setCustomerEmailName] = React.useState('');

  // Customer OTP fields
  const [phone, setPhone] = React.useState('');
  const [fullName, setFullName] = React.useState('');
  const [otpSent, setOtpSent] = React.useState(false);
  const [otpCode, setOtpCode] = React.useState('');
  const [otpDevHint, setOtpDevHint] = React.useState<string | null>(null);

  // Full-page watery cursor aura + ripple trail
  const [waterCursor, setWaterCursor] = React.useState<{ x: number; y: number; active: boolean }>({
    x: 50,
    y: 50,
    active: false,
  });

  function handlePageMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    if (!isCustomerPortal) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setWaterCursor({
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
      active: true,
    });
  }

  // Interactive glossy spotlight + 3D tilt tracking
  const cardRef = React.useRef<HTMLDivElement | null>(null);
  const [spot, setSpot] = React.useState<{
    x: number;
    y: number;
    rx: number;
    ry: number;
    active: boolean;
  }>({
    x: 50,
    y: 50,
    rx: 0,
    ry: 0,
    active: false,
  });

  function handleCardMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    const xPct = ((e.clientX - rect.left) / rect.width) * 100;
    const yPct = ((e.clientY - rect.top) / rect.height) * 100;
    const ry = ((xPct - 50) / 50) * 4;
    const rx = ((50 - yPct) / 50) * 4;
    setSpot({ x: xPct, y: yPct, rx, ry, active: true });
  }

  async function handleEmailSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (!isSupabaseEnvConfigured()) {
      setError(
        'Local Supabase keys are not configured yet. Start Supabase and copy anon key into apps/web/.env.local.',
      );
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError || !data.user) {
        setError(signInError?.message ?? 'Invalid email or password.');
        return;
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', data.user.id)
        .single();

      const role = (profile?.role as UserRole | undefined) ?? 'customer';

      if (isCustomerPortal && role !== 'customer') {
        await supabase.auth.signOut();
        setError(
          'This email belongs to a Shop Owner / Team account. Please sign in from the Shop Owner or Admin page.',
        );
        return;
      }

      if (roleParam === 'owner' && role !== 'owner' && role !== 'staff') {
        await supabase.auth.signOut();
        setError(
          'This email is not a Shop Owner or Staff account. Please use the Customer or Admin login instead.',
        );
        return;
      }

      if (roleParam === 'admin' && role !== 'admin') {
        await supabase.auth.signOut();
        setError('This account does not have Super Admin access.');
        return;
      }

      router.push(ROLE_HOME_PATH[role]);
      router.refresh();
    } catch {
      setError('Unable to reach the authentication server. Please check that Supabase is running.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCustomerEmailSignUp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (!isSupabaseEnvConfigured()) {
      setError('Supabase keys are not configured yet.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${PUBLIC_API_URL}/api/v1/auth/customer/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: customerEmailName.trim() || undefined,
          email: email.trim(),
          password,
        }),
      });
      const json = (await res.json()) as {
        error?: { message?: string };
        redirectTo?: string;
      };
      if (!res.ok) {
        setError(json.error?.message ?? 'Could not create customer account.');
        return;
      }

      const supabase = createSupabaseBrowserClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        setError(signInError.message);
        return;
      }

      router.push(json.redirectTo ?? ROLE_HOME_PATH.customer);
      router.refresh();
    } catch {
      setError('Unable to reach the API server. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function handleOwnerSignUp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (!isSupabaseEnvConfigured()) {
      setError('Supabase keys are not configured yet.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${PUBLIC_API_URL}/api/v1/auth/owner/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: ownerFullName.trim(),
          email: email.trim(),
          password,
        }),
      });
      const json = (await res.json()) as {
        error?: { message?: string };
        redirectTo?: string;
      };
      if (!res.ok) {
        setError(json.error?.message ?? 'Could not create shop owner account.');
        return;
      }

      const supabase = createSupabaseBrowserClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        setError(signInError.message);
        return;
      }

      router.push(json.redirectTo ?? '/dashboard/onboarding');
      router.refresh();
    } catch {
      setError('Unable to reach the API server. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch(`${PUBLIC_API_URL}/api/v1/auth/otp/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      const json = (await res.json()) as {
        error?: { message?: string };
        devHint?: string;
        phone?: string;
      };
      if (!res.ok) {
        setError(json.error?.message ?? 'Could not send OTP.');
        return;
      }
      setOtpDevHint(json.devHint ?? null);
      setOtpSent(true);
      setInfo(json.devHint ?? `Verification code sent to ${json.phone ?? phone}.`);
    } catch {
      setError('Unable to reach the API server. Make sure pnpm dev is running.');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch(`${PUBLIC_API_URL}/api/v1/auth/otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, code: otpCode, fullName: fullName.trim() || undefined }),
      });
      const json = (await res.json()) as {
        error?: { message?: string };
        note?: string;
        tokenHash?: string;
        redirectTo?: string;
      };
      if (!res.ok) {
        setError(json.error?.message ?? 'Invalid or expired OTP.');
        return;
      }

      if (json.tokenHash && isSupabaseEnvConfigured()) {
        const supabase = createSupabaseBrowserClient();
        const { error: sessionError } = await supabase.auth.verifyOtp({
          token_hash: json.tokenHash,
          type: 'magiclink',
        });
        if (sessionError) {
          setError(sessionError.message);
          return;
        }
        router.push(json.redirectTo ?? ROLE_HOME_PATH.customer);
        router.refresh();
        return;
      }

      setInfo(json.note ?? 'OTP verified successfully.');
    } catch {
      setError('Unable to verify OTP right now.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResendOtp() {
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch(`${PUBLIC_API_URL}/api/v1/auth/otp/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      const json = (await res.json()) as {
        error?: { message?: string };
        devHint?: string;
        phone?: string;
      };
      if (!res.ok) {
        setError(json.error?.message ?? 'Could not resend OTP.');
        return;
      }
      setOtpCode('');
      setOtpDevHint(json.devHint ?? null);
      setInfo(json.devHint ?? `A new verification code was sent to ${json.phone ?? phone}.`);
    } catch {
      setError('Unable to reach the API server.');
    } finally {
      setLoading(false);
    }
  }

  const glassInputClass =
    'border-slate-900/15 bg-white/80 text-slate-900 placeholder:text-slate-400 shadow-inner backdrop-blur-md focus:border-teal-600 dark:border-white/20 dark:bg-slate-950/60 dark:text-white dark:placeholder:text-slate-400 dark:focus:border-teal-300';

  const glassLabelClass = 'text-slate-800 dark:text-slate-100';

  const bgImageSrc =
    roleParam === 'customer'
      ? '/images/customer-login-bg.jpg'
      : roleParam === 'owner'
        ? '/images/owner-luxe-bg.jpg'
        : roleParam === 'admin'
          ? '/images/admin-spa-bg.webp'
          : '/images/hero-studio.jpg?v=2';

  const portalBadge =
    roleParam === 'customer'
      ? 'Customer Sign In'
      : roleParam === 'owner'
        ? 'Shop Owner Portal'
        : roleParam === 'admin'
          ? 'Super Admin Console'
          : null;

  const portalSubtitle = isCustomerPortal
    ? 'Sign in with mobile OTP or email to discover nearby shops & book live slots.'
    : roleParam === 'owner'
      ? 'Sign in or register your studio to manage bookings, team & live payouts.'
      : roleParam === 'admin'
        ? 'Platform governance, shop approvals, reconciliation & live analytics.'
        : t.auth.subtitle;

  return (
    <div
      onMouseMove={handlePageMouseMove}
      onMouseLeave={() => setWaterCursor((prev) => ({ ...prev, active: false }))}
      className={
        isCustomerPortal
          ? 'relative min-h-screen overflow-hidden bg-gradient-to-br from-white via-stone-50 to-amber-50/40 transition-colors duration-300 dark:from-slate-950 dark:via-slate-900 dark:to-teal-950/60'
          : 'relative min-h-screen overflow-hidden bg-slate-100 transition-colors duration-300 dark:bg-slate-950'
      }
    >
      {isCustomerPortal ? (
        <>
          {/* Larger animated drifting salon-tools pattern over clean pearl-champagne silk */}
          <div
            aria-hidden="true"
            style={{
              backgroundImage: "url('/images/customer-login-pattern.jpg')",
              backgroundRepeat: 'repeat',
              backgroundSize: '1120px auto',
            }}
            className="pattern-drift pointer-events-none absolute inset-0 opacity-30 mix-blend-multiply transition-opacity duration-500 dark:opacity-20 dark:invert dark:mix-blend-screen"
          />
          {/* Subtle pearl/champagne sheen (toned-down green) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/55 via-transparent to-stone-100/35 dark:from-slate-950/50 dark:via-transparent dark:to-slate-950/75"
          />
          <div
            aria-hidden="true"
            className="ambient-orb pointer-events-none -top-24 left-[20%] absolute h-96 w-96 rounded-full bg-amber-200/30 blur-3xl dark:bg-amber-400/10"
          />
          <div
            aria-hidden="true"
            className="ambient-orb-slow pointer-events-none -bottom-24 right-[15%] absolute h-96 w-96 rounded-full bg-teal-200/15 blur-3xl dark:bg-teal-400/10"
          />
          {/* Interactive watery liquid-glass cursor aura */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-opacity duration-300"
            style={{
              opacity: waterCursor.active ? 1 : 0,
              background: `
                radial-gradient(120px circle at ${waterCursor.x}% ${waterCursor.y}%, rgba(255, 255, 255, 0.55), rgba(56, 189, 248, 0.16) 45%, transparent 72%),
                radial-gradient(280px circle at ${waterCursor.x}% ${waterCursor.y}%, rgba(20, 184, 166, 0.12), rgba(14, 165, 233, 0.08) 45%, transparent 75%)
              `,
              backdropFilter: 'blur(0.5px)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute h-36 w-36 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/70 bg-gradient-to-br from-white/35 via-sky-200/15 to-teal-200/15 shadow-[0_0_32px_rgba(56,189,248,0.22),inset_0_2px_10px_rgba(255,255,255,0.7)] backdrop-blur-[2px] transition-all duration-150 ease-out dark:border-teal-200/30 dark:from-teal-300/15 dark:via-sky-300/10 dark:to-transparent"
            style={{
              left: `${waterCursor.x}%`,
              top: `${waterCursor.y}%`,
              opacity: waterCursor.active ? 1 : 0,
              transform: `translate(-50%, -50%) scale(${waterCursor.active ? 1 : 0.6})`,
            }}
          />
        </>
      ) : (
        <>
          {/* Role-matched luxury salon & spa photography */}
          <img
            src={bgImageSrc}
            alt=""
            aria-hidden="true"
            fetchPriority="high"
            className="pointer-events-none absolute inset-0 h-full w-full scale-[1.02] object-cover object-center brightness-[1.03] contrast-[1.04] saturate-[1.05] transition-[filter] duration-500 dark:brightness-[0.42] dark:contrast-[1.12] dark:saturate-[1.1]"
          />

          {/* Dual-mode luminous glass veil */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/55 via-white/35 to-white/65 transition-colors duration-500 dark:from-slate-950/65 dark:via-slate-950/45 dark:to-slate-950/75"
          />
        </>
      )}

      {/* Ambient floating glow orbs */}
      <div
        aria-hidden="true"
        className="ambient-orb pointer-events-none -top-16 left-[15%] absolute h-72 w-72 rounded-full bg-teal-300/35 blur-3xl dark:bg-teal-400/20"
      />
      <div
        aria-hidden="true"
        className="ambient-orb-slow pointer-events-none -bottom-20 right-[12%] absolute h-80 w-80 rounded-full bg-emerald-300/30 blur-3xl dark:bg-cyan-400/20"
      />

      <div className="relative z-10 flex min-h-screen flex-col">
        <SiteHeader area="public" variant="overlay" />

        <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 pb-12 pt-24">
          <div className="space-y-2 text-center">
            {portalBadge && (
              <div className="inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/80 px-3.5 py-1 text-xs font-semibold text-teal-800 shadow-sm backdrop-blur-xl dark:border-teal-300/35 dark:bg-slate-950/60 dark:text-teal-200">
                {roleParam === 'admin' ? (
                  <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{portalBadge}</span>
              </div>
            )}
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-950 [text-shadow:0_0_24px_rgba(255,255,255,0.95),0_2px_8px_rgba(255,255,255,0.85)] dark:text-white dark:[text-shadow:0_4px_20px_rgba(0,0,0,0.8)]">
              {t.auth.title}
            </h1>
            <p className="mx-auto max-w-sm rounded-xl border border-white/60 bg-white/60 px-3.5 py-1.5 text-sm font-medium text-slate-800 backdrop-blur-md dark:border-white/10 dark:bg-slate-950/45 dark:text-slate-200">
              {portalSubtitle}
            </p>
          </div>

          {setupNotice && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-2xl border border-amber-400/50 bg-amber-50/90 px-4 py-3 text-sm text-amber-900 backdrop-blur-md dark:bg-amber-950/70 dark:text-amber-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>
                Protected routes require Supabase configuration in <code>apps/web/.env.local</code>.
              </p>
            </div>
          )}

          {/* Glossy interactive 3D glass card */}
          <div
            ref={cardRef}
            onMouseMove={handleCardMove}
            onMouseLeave={() => setSpot((prev) => ({ ...prev, rx: 0, ry: 0, active: false }))}
            style={{
              transform: spot.active
                ? `perspective(1100px) rotateX(${spot.rx.toFixed(2)}deg) rotateY(${spot.ry.toFixed(2)}deg)`
                : 'perspective(1100px) rotateX(0deg) rotateY(0deg)',
            }}
            className="relative overflow-hidden rounded-3xl border border-white/85 bg-white/75 p-6 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-2xl transition-all duration-200 will-change-transform dark:border-white/20 dark:bg-slate-900/60 dark:shadow-[0_24px_60px_-15px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.3)]"
          >
            {/* Specular top glass sheen */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-white/50 to-transparent dark:from-white/15"
            />
            {/* Interactive cursor spotlight */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 transition-opacity duration-300"
              style={{
                opacity: spot.active ? 1 : 0,
                background: `radial-gradient(280px circle at ${spot.x}% ${spot.y}%, rgba(45, 212, 191, 0.22), transparent 70%)`,
              }}
            />

            <div className="relative z-10">
              {isCustomerPortal ? (
                <div
                  role="tablist"
                  aria-label="Customer sign-in method"
                  className="mb-5 grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-900/10 bg-slate-900/5 p-1 backdrop-blur-md dark:border-white/15 dark:bg-slate-950/50"
                >
                  <button
                    role="tab"
                    type="button"
                    aria-selected={customerMethod === 'otp'}
                    onClick={() => {
                      setCustomerMethod('otp');
                      setError(null);
                      setInfo(null);
                    }}
                    className={`tap-target inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-all duration-200 ${
                      customerMethod === 'otp'
                        ? 'gloss-btn bg-gradient-to-r from-teal-600 to-emerald-500 text-white shadow-md dark:from-teal-300 dark:to-emerald-300 dark:text-[#04211e]'
                        : 'text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                    Mobile OTP
                  </button>
                  <button
                    role="tab"
                    type="button"
                    aria-selected={customerMethod === 'email'}
                    onClick={() => {
                      setCustomerMethod('email');
                      setError(null);
                      setInfo(null);
                    }}
                    className={`tap-target inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-all duration-200 ${
                      customerMethod === 'email'
                        ? 'gloss-btn bg-gradient-to-r from-teal-600 to-emerald-500 text-white shadow-md dark:from-teal-300 dark:to-emerald-300 dark:text-[#04211e]'
                        : 'text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    Email ID
                  </button>
                </div>
              ) : (
                <div
                  role="tablist"
                  aria-label="Sign-in method"
                  className="mb-5 grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-900/10 bg-slate-900/5 p-1 backdrop-blur-md dark:border-white/15 dark:bg-slate-950/50"
                >
                  <button
                    role="tab"
                    type="button"
                    aria-selected={tab === 'team'}
                    onClick={() => {
                      setTab('team');
                      setError(null);
                      setInfo(null);
                    }}
                    className={`tap-target inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-all duration-200 ${
                      tab === 'team'
                        ? 'gloss-btn bg-gradient-to-r from-teal-600 to-emerald-500 text-white shadow-md dark:from-teal-300 dark:to-emerald-300 dark:text-[#04211e]'
                        : 'text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.auth.tabTeam}
                  </button>
                  <button
                    role="tab"
                    type="button"
                    aria-selected={tab === 'customer'}
                    onClick={() => {
                      setTab('customer');
                      setError(null);
                      setInfo(null);
                    }}
                    className={`tap-target inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-all duration-200 ${
                      tab === 'customer'
                        ? 'gloss-btn bg-gradient-to-r from-teal-600 to-emerald-500 text-white shadow-md dark:from-teal-300 dark:to-emerald-300 dark:text-[#04211e]'
                        : 'text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.auth.tabCustomer}
                  </button>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="mb-4 flex items-start gap-2 rounded-2xl border border-rose-500/40 bg-rose-50/90 px-3.5 py-2.5 text-sm text-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {info && (
                <div
                  role="status"
                  className="mb-4 flex items-start gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-50/90 px-3.5 py-2.5 text-sm text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{info}</span>
                </div>
              )}

              {isCustomerPortal ? (
                customerMethod === 'otp' ? (
                  <form onSubmit={otpSent ? handleVerifyOtp : handleRequestOtp} className="space-y-4">
                    <div>
                      <Label htmlFor="otp-name" className={glassLabelClass}>
                        Your name <span className="font-normal opacity-70">(optional)</span>
                      </Label>
                      <Input
                        id="otp-name"
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={t.auth.namePlaceholder}
                        className={glassInputClass}
                      />
                    </div>
                    <div>
                      <Label htmlFor="otp-phone" className={glassLabelClass}>
                        {t.auth.phoneLabel}
                      </Label>
                      <Input
                        id="otp-phone"
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder={t.auth.phonePlaceholder}
                        className={glassInputClass}
                      />
                    </div>
                    {otpSent && (
                      <div>
                        <Label htmlFor="otp-code" className={glassLabelClass}>
                          {t.auth.otpLabel}
                        </Label>
                        <Input
                          id="otp-code"
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          required
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value)}
                          placeholder="123456"
                          className={glassInputClass}
                        />
                      </div>
                    )}
                    <Button type="submit" className="w-full rounded-2xl py-3" disabled={loading}>
                      <span>{loading ? t.common.loading : otpSent ? t.auth.verifyOtp : t.auth.sendOtp}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    {otpSent && (
                      <div className="flex items-center justify-between text-xs">
                        <button
                          type="button"
                          disabled={loading}
                          onClick={handleResendOtp}
                          className="font-semibold text-teal-700 hover:underline disabled:opacity-50 dark:text-teal-300"
                        >
                          Resend code
                        </button>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => {
                            setOtpSent(false);
                            setOtpCode('');
                            setError(null);
                            setInfo(null);
                          }}
                          className="text-slate-600 hover:text-slate-950 disabled:opacity-50 dark:text-slate-300 dark:hover:text-white"
                        >
                          Change number
                        </button>
                      </div>
                    )}
                    {otpDevHint && (
                      <p className="text-center text-xs text-slate-600 dark:text-slate-300">
                        {otpDevHint}
                      </p>
                    )}
                  </form>
                ) : (
                  <form
                    onSubmit={
                      customerEmailMode === 'signup' ? handleCustomerEmailSignUp : handleEmailSignIn
                    }
                    className="space-y-4"
                  >
                    {customerEmailMode === 'signup' && (
                      <div>
                        <Label htmlFor="cust-email-name" className={glassLabelClass}>
                          Your name <span className="font-normal opacity-70">(optional)</span>
                        </Label>
                        <Input
                          id="cust-email-name"
                          type="text"
                          value={customerEmailName}
                          onChange={(e) => setCustomerEmailName(e.target.value)}
                          placeholder={t.auth.namePlaceholder}
                          className={glassInputClass}
                        />
                      </div>
                    )}
                    <div>
                      <Label htmlFor="cust-email" className={glassLabelClass}>
                        {t.auth.emailLabel}
                      </Label>
                      <Input
                        id="cust-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className={glassInputClass}
                      />
                    </div>
                    <div>
                      <Label htmlFor="cust-password" className={glassLabelClass}>
                        {t.auth.passwordLabel}
                      </Label>
                      <Input
                        id="cust-password"
                        type="password"
                        autoComplete={
                          customerEmailMode === 'signup' ? 'new-password' : 'current-password'
                        }
                        minLength={customerEmailMode === 'signup' ? 8 : undefined}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className={glassInputClass}
                      />
                    </div>
                    <Button type="submit" className="w-full rounded-2xl py-3" disabled={loading}>
                      <span>
                        {loading
                          ? t.common.loading
                          : customerEmailMode === 'signup'
                            ? 'Register & continue'
                            : t.auth.signInButton}
                      </span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <p className="text-center text-xs text-slate-700 dark:text-slate-300">
                      {customerEmailMode === 'signin' ? (
                        <>
                          New to QwikSlot?{' '}
                          <button
                            type="button"
                            onClick={() => {
                              setCustomerEmailMode('signup');
                              setError(null);
                              setInfo(null);
                            }}
                            className="font-semibold text-teal-700 hover:underline dark:text-teal-300"
                          >
                            Register email
                          </button>
                        </>
                      ) : (
                        <>
                          Already registered?{' '}
                          <button
                            type="button"
                            onClick={() => {
                              setCustomerEmailMode('signin');
                              setError(null);
                              setInfo(null);
                            }}
                            className="font-semibold text-teal-700 hover:underline dark:text-teal-300"
                          >
                            Sign in with email
                          </button>
                        </>
                      )}
                    </p>
                  </form>
                )
              ) : tab === 'team' ? (
                <form
                  onSubmit={ownerMode === 'signup' ? handleOwnerSignUp : handleEmailSignIn}
                  className="space-y-4"
                >
                  {ownerMode === 'signup' && (
                    <div>
                      <Label htmlFor="owner-fullname" className={glassLabelClass}>
                        Your full name
                      </Label>
                      <Input
                        id="owner-fullname"
                        type="text"
                        required
                        value={ownerFullName}
                        onChange={(e) => setOwnerFullName(e.target.value)}
                        placeholder="Ravi Kumar"
                        className={glassInputClass}
                      />
                    </div>
                  )}
                  <div>
                    <Label htmlFor="login-email" className={glassLabelClass}>
                      {t.auth.emailLabel}
                    </Label>
                    <Input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="owner1@slotsync.local"
                      className={glassInputClass}
                    />
                  </div>
                  <div>
                    <Label htmlFor="login-password" className={glassLabelClass}>
                      {t.auth.passwordLabel}
                    </Label>
                    <Input
                      id="login-password"
                      type="password"
                      autoComplete={ownerMode === 'signup' ? 'new-password' : 'current-password'}
                      minLength={ownerMode === 'signup' ? 8 : undefined}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className={glassInputClass}
                    />
                  </div>
                  <Button type="submit" className="w-full rounded-2xl py-3" disabled={loading}>
                    <span>
                      {loading
                        ? t.common.loading
                        : ownerMode === 'signup'
                          ? 'Create owner account & register shop'
                          : t.auth.signInButton}
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  {roleParam !== 'admin' && (
                    <p className="text-center text-xs text-slate-700 dark:text-slate-300">
                      {ownerMode === 'signin' ? (
                        <>
                          New shop owner?{' '}
                          <button
                            type="button"
                            onClick={() => {
                              setOwnerMode('signup');
                              setError(null);
                              setInfo(null);
                            }}
                            className="font-semibold text-teal-700 hover:underline dark:text-teal-300"
                          >
                            Create owner account
                          </button>
                        </>
                      ) : (
                        <>
                          Already have an account?{' '}
                          <button
                            type="button"
                            onClick={() => {
                              setOwnerMode('signin');
                              setError(null);
                              setInfo(null);
                            }}
                            className="font-semibold text-teal-700 hover:underline dark:text-teal-300"
                          >
                            Sign in instead
                          </button>
                        </>
                      )}
                    </p>
                  )}
                </form>
              ) : (
                <form onSubmit={otpSent ? handleVerifyOtp : handleRequestOtp} className="space-y-4">
                  <div>
                    <Label htmlFor="otp-name" className={glassLabelClass}>
                      Your name <span className="font-normal opacity-70">(optional)</span>
                    </Label>
                    <Input
                      id="otp-name"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={t.auth.namePlaceholder}
                      className={glassInputClass}
                    />
                  </div>
                  <div>
                    <Label htmlFor="otp-phone" className={glassLabelClass}>
                      {t.auth.phoneLabel}
                    </Label>
                    <Input
                      id="otp-phone"
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder={t.auth.phonePlaceholder}
                      className={glassInputClass}
                    />
                  </div>
                  {otpSent && (
                    <div>
                      <Label htmlFor="otp-code" className={glassLabelClass}>
                        {t.auth.otpLabel}
                      </Label>
                      <Input
                        id="otp-code"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value)}
                        placeholder="123456"
                        className={glassInputClass}
                      />
                    </div>
                  )}
                  <Button type="submit" className="w-full rounded-2xl py-3" disabled={loading}>
                    <span>{loading ? t.common.loading : otpSent ? t.auth.verifyOtp : t.auth.sendOtp}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  {otpSent && (
                    <div className="flex items-center justify-between text-xs">
                      <button
                        type="button"
                        disabled={loading}
                        onClick={handleResendOtp}
                        className="font-semibold text-teal-700 hover:underline disabled:opacity-50 dark:text-teal-300"
                      >
                        Resend code
                      </button>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => {
                          setOtpSent(false);
                          setOtpCode('');
                          setError(null);
                          setInfo(null);
                        }}
                        className="text-slate-600 hover:text-slate-950 disabled:opacity-50 dark:text-slate-300 dark:hover:text-white"
                      >
                        Change number
                      </button>
                    </div>
                  )}
                  {otpDevHint && (
                    <p className="text-center text-xs text-slate-600 dark:text-slate-300">
                      {otpDevHint}
                    </p>
                  )}
                </form>
              )}
            </div>
          </div>

          <div className="text-center">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/70 bg-white/70 px-4 py-1.5 text-xs font-semibold text-slate-800 shadow-sm backdrop-blur-md transition hover:bg-white dark:border-white/15 dark:bg-slate-950/55 dark:text-slate-200 dark:hover:bg-slate-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to QwikSlot home
            </Link>
          </div>

          {!isCustomerPortal && (
            <Card className="border-white/70 bg-white/70 p-4 text-xs text-slate-700 backdrop-blur-xl dark:border-white/15 dark:bg-slate-900/55 dark:text-slate-300">
              <CardHeader className="mb-2">
                <CardTitle className="text-xs font-semibold uppercase tracking-wide text-slate-900 dark:text-white">
                  Seeded demo accounts
                </CardTitle>
                <CardDescription className="text-xs text-slate-600 dark:text-slate-300">
                  Use these accounts to test all roles immediately.
                </CardDescription>
              </CardHeader>
              <ul className="space-y-1 font-mono text-[11px]">
                <li>admin@slotsync.local / AdminPass123! → /admin</li>
                <li>owner1@slotsync.local / OwnerPass123! → /dashboard</li>
                <li>staff1@slotsync.local / StaffPass123! → /dashboard</li>
                <li>customer1@slotsync.local / CustomerPass123! → /account</li>
              </ul>
            </Card>
          )}
        </main>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen bg-bg" />}>
      <LoginForm />
    </React.Suspense>
  );
}
