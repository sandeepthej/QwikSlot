'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, CheckCircle2, Phone, Shield } from 'lucide-react';
import { ROLE_HOME_PATH, type UserRole } from '@slotsync/shared';
import { useAppContext } from '@/components/providers';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { PUBLIC_API_URL, isSupabaseEnvConfigured } from '@/lib/utils';

type AuthTab = 'customer' | 'team';

function LoginForm() {
  const { t } = useAppContext();
  const router = useRouter();
  const searchParams = useSearchParams();
  const setupNotice = searchParams.get('setup') === 'supabase';
  const roleParam = searchParams.get('role');

  const [tab, setTab] = React.useState<AuthTab>(roleParam === 'customer' ? 'customer' : 'team');
  const [ownerMode, setOwnerMode] = React.useState<'signin' | 'signup'>('signin');
  const [ownerFullName, setOwnerFullName] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [info, setInfo] = React.useState<string | null>(null);

  // Team email/password fields
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');

  // Customer OTP fields
  const [phone, setPhone] = React.useState('');
  const [fullName, setFullName] = React.useState('');
  const [otpSent, setOtpSent] = React.useState(false);
  const [otpCode, setOtpCode] = React.useState('');
  const [otpDevHint, setOtpDevHint] = React.useState<string | null>(null);

  async function handleTeamSignIn(e: React.FormEvent) {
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
      router.push(ROLE_HOME_PATH[role]);
      router.refresh();
    } catch {
      setError('Unable to reach the authentication server. Please check that Supabase is running.');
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
        body: JSON.stringify({ phone, code: otpCode, fullName: fullName || undefined }),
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
      setInfo(json.devHint ?? `A new verification code was sent to ${json.phone ?? phone}.`);
    } catch {
      setError('Unable to reach the API server.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-bg">
      <SiteHeader area="public" />

      <main className="mx-auto flex max-w-md flex-col gap-6 px-4 py-10">
        <div className="space-y-1 text-center">
          <h1 className="text-2xl font-bold tracking-tight">{t.auth.title}</h1>
          <p className="text-sm text-fg-muted">{t.auth.subtitle}</p>
        </div>

        {setupNotice && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-card border border-status-occupied/40 bg-status-occupied-soft px-4 py-3 text-sm text-status-occupied"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              Protected routes require local Supabase configuration. See <code>README.md</code> to
              start Supabase and populate <code>apps/web/.env.local</code>.
            </p>
          </div>
        )}

        <Card>
          <div
            role="tablist"
            aria-label="Sign-in method"
            className="mb-5 grid grid-cols-2 gap-1 rounded-control bg-surface-muted p-1"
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
              className={`tap-target inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === 'team' ? 'bg-surface text-fg shadow-sm' : 'text-fg-muted hover:text-fg'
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
              className={`tap-target inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === 'customer' ? 'bg-surface text-fg shadow-sm' : 'text-fg-muted hover:text-fg'
              }`}
            >
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              {t.auth.tabCustomer}
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-control border border-status-blocked/30 bg-status-blocked-soft px-3 py-2.5 text-sm text-status-blocked"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {info && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2 rounded-control border border-status-available/30 bg-status-available-soft px-3 py-2.5 text-sm text-status-available"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{info}</span>
            </div>
          )}

          {tab === 'team' ? (
            <form
              onSubmit={ownerMode === 'signup' ? handleOwnerSignUp : handleTeamSignIn}
              className="space-y-4"
            >
              {ownerMode === 'signup' && (
                <div>
                  <Label htmlFor="owner-fullname">Your full name</Label>
                  <Input
                    id="owner-fullname"
                    type="text"
                    required
                    value={ownerFullName}
                    onChange={(e) => setOwnerFullName(e.target.value)}
                    placeholder="Ravi Kumar"
                  />
                </div>
              )}
              <div>
                <Label htmlFor="login-email">{t.auth.emailLabel}</Label>
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner1@slotsync.local"
                />
              </div>
              <div>
                <Label htmlFor="login-password">{t.auth.passwordLabel}</Label>
                <Input
                  id="login-password"
                  type="password"
                  autoComplete={ownerMode === 'signup' ? 'new-password' : 'current-password'}
                  minLength={ownerMode === 'signup' ? 8 : undefined}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading
                  ? t.common.loading
                  : ownerMode === 'signup'
                    ? 'Create owner account & register shop'
                    : t.auth.signInButton}
              </Button>
              {roleParam !== 'admin' && (
                <p className="text-center text-xs text-fg-muted">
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
                        className="font-semibold text-accent hover:underline"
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
                        className="font-semibold text-accent hover:underline"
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
                <Label htmlFor="otp-name">{t.auth.nameLabel}</Label>
                <Input
                  id="otp-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={t.auth.namePlaceholder}
                />
              </div>
              <div>
                <Label htmlFor="otp-phone">{t.auth.phoneLabel}</Label>
                <Input
                  id="otp-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={t.auth.phonePlaceholder}
                />
              </div>
              {otpSent && (
                <div>
                  <Label htmlFor="otp-code">{t.auth.otpLabel}</Label>
                  <Input
                    id="otp-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="123456"
                  />
                </div>
              )}
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? t.common.loading : otpSent ? t.auth.verifyOtp : t.auth.sendOtp}
              </Button>
              {otpSent && (
                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleResendOtp}
                    className="font-medium text-accent hover:underline disabled:opacity-50"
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
                    className="text-fg-muted hover:text-fg disabled:opacity-50"
                  >
                    Change number
                  </button>
                </div>
              )}
              {otpDevHint && (
                <p className="text-center text-xs text-fg-muted">{otpDevHint}</p>
              )}
            </form>
          )}
        </Card>

        <Card className="bg-surface-muted/50 p-4 text-xs text-fg-muted">
          <CardHeader className="mb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wide text-fg">
              Seeded demo accounts
            </CardTitle>
            <CardDescription className="text-xs">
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
      </main>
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

