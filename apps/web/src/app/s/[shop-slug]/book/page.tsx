'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Sparkles,
  UserRound,
} from 'lucide-react';
import {
  buildBookingIcs,
  formatInShopTimezone,
  formatInrFromPaise,
} from '@slotsync/shared';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { PUBLIC_API_URL, isSupabaseEnvConfigured } from '@/lib/utils';

interface ServiceItem {
  id: string;
  name: string;
  category: string;
  pricePaise: number;
  durationMinutes: number;
}

interface StaffItem {
  id: string;
  name: string;
}

interface SlotItem {
  startsAt: string;
  endsAt: string;
  totalPricePaise: number;
  totalDurationMinutes: number;
}

interface ConfirmedReceipt {
  bookingCode: string;
  shopName: string;
  startsAt: string;
  endsAt: string;
  totalPricePaise: number;
  totalDurationMinutes: number;
  status: string;
  paymentStatus: 'paid' | 'unpaid';
  manageUrl: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
    };
  }
}

async function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (window.Razorpay) return true;
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function getStepBackground(step: number): string {
  if (step <= 2) return '/images/book-boutique-bg.webp';
  if (step === 3) return '/images/customer-dashboard-bg.jpg';
  if (step === 4) return '/images/customer-login-bg.jpg';
  return '/images/book-flatlay-bg.webp';
}

const STEP_LABELS = [
  { id: 1, label: 'Services' },
  { id: 2, label: 'Staff' },
  { id: 3, label: 'Time' },
  { id: 4, label: 'Details' },
  { id: 5, label: 'Payment' },
  { id: 7, label: 'Done' },
];

export default function BookingWizardPage() {
  const params = useParams<{ 'shop-slug': string }>();
  const slug = params['shop-slug'] ?? '';

  const [step, setStep] = React.useState(1);
  const [shopId, setShopId] = React.useState('');
  const [shopName, setShopName] = React.useState(slug);
  const [shopAddress, setShopAddress] = React.useState('');
  const [timezone, setTimezone] = React.useState('Asia/Kolkata');
  const [services, setServices] = React.useState<ServiceItem[]>([]);
  const [staff, setStaff] = React.useState<StaffItem[]>([]);

  const [selectedServiceIds, setSelectedServiceIds] = React.useState<string[]>([]);
  const [staffId, setStaffId] = React.useState<string>('any');
  const [date, setDate] = React.useState(() =>
    new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
  );
  const [slots, setSlots] = React.useState<SlotItem[]>([]);
  const [selectedSlot, setSelectedSlot] = React.useState<SlotItem | null>(null);

  const [customerName, setCustomerName] = React.useState('');
  const [customerPhone, setCustomerPhone] = React.useState('');
  const [otpSent, setOtpSent] = React.useState(false);
  const [otpCode, setOtpCode] = React.useState('');
  const [otpDevHint, setOtpDevHint] = React.useState<string | null>(null);
  const [otpVerified, setOtpVerified] = React.useState(false);
  const [consentAccepted, setConsentAccepted] = React.useState(false);
  const [paymentChoice, setPaymentChoice] = React.useState<'razorpay' | 'pay_at_shop'>('razorpay');

  const [receipt, setReceipt] = React.useState<ConfirmedReceipt | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  // Interactive cursor spotlight on main glass card
  const cardRef = React.useRef<HTMLDivElement | null>(null);
  const [spot, setSpot] = React.useState<{ x: number; y: number; active: boolean }>({
    x: 50,
    y: 50,
    active: false,
  });

  function handleCardMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    setSpot({
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
      active: true,
    });
  }

  React.useEffect(() => {
    async function loadShop() {
      try {
        const res = await fetch(`${PUBLIC_API_URL}/api/v1/shops/public/${encodeURIComponent(slug)}`);
        if (!res.ok) return;
        const json = (await res.json()) as {
          shop?: {
            id: string;
            name: string;
            addressLine: string;
            city: string;
            timezone: string;
            services: ServiceItem[];
            staff: StaffItem[];
          };
        };
        if (json.shop) {
          setShopId(json.shop.id);
          setShopName(json.shop.name);
          setShopAddress(`${json.shop.addressLine}, ${json.shop.city}`);
          setTimezone(json.shop.timezone);
          setServices(json.shop.services ?? []);
          setStaff(json.shop.staff ?? []);
        }
      } catch {
        setError('Unable to load shop details right now.');
      }
    }
    void loadShop();

    if (isSupabaseEnvConfigured()) {
      const supabase = createSupabaseBrowserClient();
      supabase.auth
        .getUser()
        .then(async ({ data }) => {
          if (!data.user) return;
          const { data: prof } = await supabase
            .from('profiles')
            .select('full_name, phone')
            .eq('id', data.user.id)
            .maybeSingle();
          if (prof?.full_name) setCustomerName((prev) => prev || String(prof.full_name));
          if (prof?.phone) setCustomerPhone((prev) => prev || String(prof.phone));
        })
        .catch(() => undefined);
    }
  }, [slug]);

  const totals = React.useMemo(() => {
    const picked = services.filter((s) => selectedServiceIds.includes(s.id));
    return {
      pricePaise: picked.reduce((acc, s) => acc + s.pricePaise, 0),
      durationMinutes: picked.reduce((acc, s) => acc + s.durationMinutes, 0),
      summary: picked.map((s) => s.name).join(' + '),
    };
  }, [services, selectedServiceIds]);

  async function loadSlots() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`${PUBLIC_API_URL}/api/v1/shops/${encodeURIComponent(slug)}/slots`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serviceIds: selectedServiceIds,
          staffId,
          fromDate: date,
          toDate: date,
        }),
      });
      const json = (await res.json()) as { result?: { slots: SlotItem[] }; error?: { message: string } };
      if (!res.ok) {
        setError(json.error?.message ?? 'Could not fetch available slots.');
        return;
      }
      setSlots(json.result?.slots ?? []);
    } catch {
      setError('Unable to reach scheduling service.');
    } finally {
      setLoading(false);
    }
  }

  async function sendOtp() {
    setError(null);
    const res = await fetch(`${PUBLIC_API_URL}/api/v1/auth/otp/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: customerPhone }),
    });
    const json = (await res.json()) as { error?: { message: string }; devHint?: string };
    if (!res.ok) {
      setError(json.error?.message ?? 'Could not send OTP.');
      return;
    }
    setOtpDevHint(json.devHint ?? null);
    setOtpSent(true);
  }

  async function verifyOtp() {
    setError(null);
    const res = await fetch(`${PUBLIC_API_URL}/api/v1/auth/otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: customerPhone,
        code: otpCode,
        fullName: customerName.trim() || undefined,
      }),
    });
    const json = (await res.json()) as {
      error?: { message?: string; details?: { fieldErrors?: Record<string, string[]> } };
    };
    if (!res.ok) {
      const firstFieldErr = json.error?.details?.fieldErrors
        ? Object.values(json.error.details.fieldErrors).flat()[0]
        : undefined;
      setError(firstFieldErr ?? json.error?.message ?? 'Invalid OTP.');
      return;
    }
    setOtpVerified(true);
  }

  async function confirmBooking() {
    if (!selectedSlot) return;
    setError(null);
    setLoading(true);
    try {
      const holdRes = await fetch(`${PUBLIC_API_URL}/api/v1/bookings/hold`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': `${slug}-${customerPhone}-${selectedSlot.startsAt}`,
        },
        body: JSON.stringify({
          shopSlug: slug,
          serviceIds: selectedServiceIds,
          staffId,
          startsAt: selectedSlot.startsAt,
          customerName,
          customerPhone,
          consentAccepted,
        }),
      });
      const holdJson = (await holdRes.json()) as {
        error?: { message: string };
        booking?: {
          id: string;
          bookingCode: string;
          shopName: string;
          startsAt: string;
          endsAt: string;
          totalPricePaise: number;
          totalDurationMinutes: number;
        };
        manageUrl?: string;
        alternatives?: SlotItem[];
      };
      if (!holdRes.ok || !holdJson.booking) {
        setError(holdJson.error?.message ?? 'That slot was just taken. Please pick another.');
        if (holdJson.alternatives) setSlots(holdJson.alternatives);
        setStep(3);
        return;
      }

      const held = holdJson.booking;
      const resolvedManageUrl = holdJson.manageUrl ?? `/b/${held.bookingCode}`;

      if (paymentChoice === 'razorpay') {
        const orderRes = await fetch(`${PUBLIC_API_URL}/api/v1/payments/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bookingId: held.id,
            shopId: shopId || undefined,
            paymentMode: 'full_prepayment',
          }),
        });
        const orderJson = (await orderRes.json()) as {
          error?: { message: string };
          order?: { orderId: string; amountPaise: number; currency: 'INR' };
          keyId?: string | null;
          mode?: 'live' | 'test';
        };
        if (!orderRes.ok || !orderJson.order) {
          setError(orderJson.error?.message ?? 'Could not create Razorpay payment order.');
          return;
        }

        const verifyAndFinish = async (payload: {
          razorpayOrderId: string;
          razorpayPaymentId: string;
          razorpaySignature: string;
        }) => {
          const verRes = await fetch(`${PUBLIC_API_URL}/api/v1/payments/verify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              bookingId: held.id,
              ...payload,
            }),
          });
          const verJson = (await verRes.json()) as { error?: { message: string } };
          if (!verRes.ok) {
            setError(verJson.error?.message ?? 'Payment verification failed.');
            return;
          }
          setReceipt({
            bookingCode: held.bookingCode,
            shopName: held.shopName,
            startsAt: held.startsAt,
            endsAt: held.endsAt,
            totalPricePaise: held.totalPricePaise,
            totalDurationMinutes: held.totalDurationMinutes,
            status: 'confirmed',
            paymentStatus: 'paid',
            manageUrl: resolvedManageUrl,
          });
          setStep(7);
        };

        if (orderJson.mode === 'live' && orderJson.keyId) {
          const loaded = await loadRazorpayScript();
          if (!loaded || !window.Razorpay) {
            setError('Could not load Razorpay Checkout. Please check your internet connection.');
            return;
          }
          const rzp = new window.Razorpay({
            key: orderJson.keyId,
            amount: orderJson.order.amountPaise,
            currency: orderJson.order.currency,
            name: shopName,
            description: totals.summary || `Booking ${held.bookingCode}`,
            order_id: orderJson.order.orderId,
            prefill: { name: customerName, contact: customerPhone },
            theme: { color: '#0f766e' },
            modal: {
              ondismiss: () =>
                setError('Payment cancelled before completion. Your hold will expire automatically.'),
            },
            handler: (response: {
              razorpay_order_id: string;
              razorpay_payment_id: string;
              razorpay_signature: string;
            }) => {
              void verifyAndFinish({
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              });
            },
          });
          rzp.open();
          return;
        }

        await verifyAndFinish({
          razorpayOrderId: orderJson.order.orderId,
          razorpayPaymentId: `pay_test_${Date.now()}`,
          razorpaySignature: 'test_mode_signature',
        });
        return;
      }

      const confirmRes = await fetch(`${PUBLIC_API_URL}/api/v1/bookings/${held.id}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otpVerified: true }),
      });
      if (!confirmRes.ok) {
        setError('Could not confirm booking hold. Please try again.');
        return;
      }

      setReceipt({
        bookingCode: held.bookingCode,
        shopName: held.shopName,
        startsAt: held.startsAt,
        endsAt: held.endsAt,
        totalPricePaise: held.totalPricePaise,
        totalDurationMinutes: held.totalDurationMinutes,
        status: 'confirmed',
        paymentStatus: 'unpaid',
        manageUrl: resolvedManageUrl,
      });
      setStep(7);
    } catch {
      setError('Unable to complete booking right now.');
    } finally {
      setLoading(false);
    }
  }

  function downloadIcs() {
    if (!receipt) return;
    const ics = buildBookingIcs({
      bookingCode: receipt.bookingCode,
      shopName: receipt.shopName,
      address: shopAddress,
      serviceSummary: totals.summary || 'Appointment',
      startsAtIso: receipt.startsAt,
      endsAtIso: receipt.endsAt,
    });
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${receipt.bookingCode}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const groupedSlots = React.useMemo(() => {
    const groups = {
      morning: [] as SlotItem[],
      afternoon: [] as SlotItem[],
      evening: [] as SlotItem[],
    };
    for (const s of slots) {
      const hour = Number(
        new Intl.DateTimeFormat('en-US', {
          timeZone: timezone,
          hour: '2-digit',
          hour12: false,
        }).format(new Date(s.startsAt)),
      );
      if (hour < 12) groups.morning.push(s);
      else if (hour < 17) groups.afternoon.push(s);
      else groups.evening.push(s);
    }
    return groups;
  }, [slots, timezone]);

  const bgUrl = getStepBackground(step);
  const progressPct = step === 7 ? 100 : Math.min(100, Math.round((step / 6) * 100));

  const glassInputClass =
    'rounded-2xl border-slate-900/15 bg-white/85 text-slate-900 shadow-inner backdrop-blur-md focus:border-teal-600 dark:border-white/20 dark:bg-slate-950/60 dark:text-white dark:focus:border-teal-300';

  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-100 transition-colors duration-300 dark:bg-slate-950">
      {/* Dynamic step-matched full-bleed background */}
      <img
        key={bgUrl}
        src={bgUrl}
        alt=""
        aria-hidden="true"
        fetchPriority="high"
        className="pointer-events-none fixed inset-0 h-full w-full scale-[1.02] object-cover object-center brightness-[1.02] contrast-[1.03] saturate-[1.05] transition-all duration-700 dark:brightness-[0.38] dark:contrast-[1.12] dark:saturate-[1.1]"
      />

      {/* Dual-mode luminous veil */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-gradient-to-b from-white/55 via-white/35 to-white/65 transition-colors duration-500 dark:from-slate-950/65 dark:via-slate-950/45 dark:to-slate-950/75"
      />

      {/* Soft ambient floating glow orbs */}
      <div
        aria-hidden="true"
        className="ambient-orb pointer-events-none fixed -top-20 left-[12%] h-72 w-72 rounded-full bg-teal-300/30 blur-3xl dark:bg-teal-400/20"
      />
      <div
        aria-hidden="true"
        className="ambient-orb-slow pointer-events-none fixed -bottom-24 right-[10%] h-80 w-80 rounded-full bg-emerald-300/25 blur-3xl dark:bg-cyan-400/15"
      />

      <div className="relative z-10 flex min-h-screen flex-col">
        <SiteHeader area="account" variant="overlay" />

        <main className="mx-auto w-full max-w-2xl space-y-6 px-4 pb-14 pt-24 sm:px-6">
          {/* Header & Animated Progress Track */}
          <header className="relative overflow-hidden rounded-3xl border border-white/80 bg-white/75 p-5 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.16),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-2xl dark:border-white/20 dark:bg-slate-900/55">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Book online
                </p>
                <h1 className="text-2xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                  {shopName}
                </h1>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Step {step} of 7 · Times shown in {timezone}
                </p>
              </div>
              <Link
                href="/account"
                className="inline-flex items-center gap-1 rounded-xl border border-slate-900/10 bg-white/80 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-white dark:border-white/15 dark:bg-slate-950/55 dark:text-slate-200"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Shops
              </Link>
            </div>

            <div className="mt-4 space-y-2">
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-teal-500 via-emerald-400 to-cyan-400 transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] font-semibold">
                {STEP_LABELS.map((item) => {
                  const active = step >= item.id;
                  return (
                    <span
                      key={item.id}
                      className={
                        active
                          ? 'text-teal-700 dark:text-teal-300'
                          : 'text-slate-400 dark:text-slate-500'
                      }
                    >
                      {item.label}
                    </span>
                  );
                })}
              </div>
            </div>
          </header>

          {error && (
            <p
              role="alert"
              className="rounded-2xl border border-rose-500/40 bg-rose-50/90 px-4 py-3 text-sm font-medium text-rose-800 backdrop-blur-md dark:bg-rose-950/60 dark:text-rose-200"
            >
              {error}
            </p>
          )}

          {/* Glossy Interactive Main Step Card */}
          <div
            ref={cardRef}
            onMouseMove={handleCardMove}
            onMouseLeave={() => setSpot((prev) => ({ ...prev, active: false }))}
            className="relative overflow-hidden rounded-3xl border border-white/85 bg-white/75 p-6 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.2),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-2xl transition-all duration-300 dark:border-white/20 dark:bg-slate-900/60 dark:shadow-[0_24px_60px_-15px_rgba(0,0,0,0.65)]"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-white/50 to-transparent dark:from-white/10"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 transition-opacity duration-300"
              style={{
                opacity: spot.active ? 1 : 0,
                background: `radial-gradient(300px circle at ${spot.x}% ${spot.y}%, rgba(45, 212, 191, 0.18), transparent 70%)`,
              }}
            />

            <div className="relative z-10">
              {step === 1 && (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                      Select services
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      Pick one or more services.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    {services.length === 0 ? (
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        Loading live services...
                      </p>
                    ) : (
                      services.map((svc) => {
                        const active = selectedServiceIds.includes(svc.id);
                        return (
                          <button
                            key={svc.id}
                            type="button"
                            onClick={() =>
                              setSelectedServiceIds((prev) =>
                                prev.includes(svc.id)
                                  ? prev.filter((id) => id !== svc.id)
                                  : [...prev, svc.id],
                              )
                            }
                            className={`tap-target flex w-full items-center justify-between rounded-2xl border px-4 py-3.5 text-left transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.99] ${
                              active
                                ? 'border-teal-500 bg-teal-500/15 shadow-[0_8px_20px_-8px_rgba(15,118,110,0.45)] dark:border-teal-300 dark:bg-teal-400/20'
                                : 'border-slate-900/10 bg-white/75 hover:border-teal-500/40 hover:bg-white dark:border-white/15 dark:bg-slate-950/50 dark:hover:bg-slate-900/75'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <span
                                className={`flex h-5 w-5 items-center justify-center rounded-full border text-xs ${
                                  active
                                    ? 'border-teal-600 bg-teal-600 text-white dark:border-teal-300 dark:bg-teal-300 dark:text-slate-950'
                                    : 'border-slate-400/60'
                                }`}
                              >
                                {active && <Check className="h-3 w-3" aria-hidden="true" />}
                              </span>
                              <div>
                                <p className="font-semibold text-slate-900 dark:text-white">
                                  {svc.name}
                                </p>
                                <p className="text-xs text-slate-600 dark:text-slate-300">
                                  {svc.category} · {svc.durationMinutes} min
                                </p>
                              </div>
                            </div>
                            <span className="font-bold text-teal-700 dark:text-teal-300">
                              {formatInrFromPaise(svc.pricePaise)}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-900/10 pt-4 dark:border-white/15">
                    <div>
                      <p className="text-lg font-extrabold text-slate-900 dark:text-white">
                        {formatInrFromPaise(totals.pricePaise)}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {totals.durationMinutes} min total
                      </p>
                    </div>
                    <Button
                      disabled={selectedServiceIds.length === 0}
                      onClick={() => setStep(2)}
                      className="rounded-2xl px-6"
                    >
                      <span>Choose staff</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                      Choose staff
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      Select a preferred specialist or any available.
                    </p>
                  </div>
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => setStaffId('any')}
                      className={`tap-target flex w-full items-center gap-3 rounded-2xl border px-4 py-3.5 text-left text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 ${
                        staffId === 'any'
                          ? 'border-teal-500 bg-teal-500/15 text-teal-900 shadow-md dark:border-teal-300 dark:bg-teal-400/20 dark:text-white'
                          : 'border-slate-900/10 bg-white/75 text-slate-800 hover:bg-white dark:border-white/15 dark:bg-slate-950/50 dark:text-slate-200'
                      }`}
                    >
                      <Sparkles className="h-4 w-4 text-teal-600 dark:text-teal-300" aria-hidden="true" />
                      <span>Any available (recommended)</span>
                    </button>
                    {staff.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setStaffId(st.id)}
                        className={`tap-target flex w-full items-center gap-3 rounded-2xl border px-4 py-3.5 text-left text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 ${
                          staffId === st.id
                            ? 'border-teal-500 bg-teal-500/15 text-teal-900 shadow-md dark:border-teal-300 dark:bg-teal-400/20 dark:text-white'
                            : 'border-slate-900/10 bg-white/75 text-slate-800 hover:bg-white dark:border-white/15 dark:bg-slate-950/50 dark:text-slate-200'
                        }`}
                      >
                        <UserRound className="h-4 w-4 text-teal-600 dark:text-teal-300" aria-hidden="true" />
                        <span>{st.name}</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex justify-between pt-2">
                    <Button variant="outline" onClick={() => setStep(1)} className="rounded-2xl">
                      Back
                    </Button>
                    <Button
                      onClick={() => {
                        setStep(3);
                        void loadSlots();
                      }}
                      className="rounded-2xl px-6"
                    >
                      <span>Find open slots</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                      Pick a date &amp; time
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      Only real bookable slots are shown.
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <Input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className={glassInputClass}
                    />
                    <Button
                      variant="outline"
                      onClick={loadSlots}
                      disabled={loading}
                      className="rounded-2xl"
                    >
                      {loading ? 'Loading...' : 'Refresh'}
                    </Button>
                  </div>

                  {slots.length > 0 && (
                    <div className="rounded-2xl border border-teal-500/25 bg-teal-500/10 px-3.5 py-2.5 text-xs font-medium text-teal-800 dark:border-teal-300/30 dark:text-teal-200">
                      Next available:{' '}
                      <strong>{formatInShopTimezone(slots[0]!.startsAt, timezone)}</strong>
                    </div>
                  )}

                  {(['morning', 'afternoon', 'evening'] as const).map((period) => {
                    const list = groupedSlots[period];
                    if (list.length === 0) return null;
                    return (
                      <div key={period} className="space-y-2">
                        <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          {period}
                        </p>
                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                          {list.map((slot) => {
                            const label = new Intl.DateTimeFormat('en-IN', {
                              timeZone: timezone,
                              hour: 'numeric',
                              minute: '2-digit',
                              hour12: true,
                            }).format(new Date(slot.startsAt));
                            const active = selectedSlot?.startsAt === slot.startsAt;
                            return (
                              <button
                                key={slot.startsAt}
                                type="button"
                                onClick={() => setSelectedSlot(slot)}
                                className={`tap-target rounded-xl border text-xs font-semibold transition-all duration-200 hover:-translate-y-0.5 active:scale-95 ${
                                  active
                                    ? 'gloss-btn border-transparent bg-gradient-to-r from-teal-600 to-emerald-500 text-white shadow-md dark:from-teal-300 dark:to-emerald-300 dark:text-[#04211e]'
                                    : 'border-slate-900/10 bg-white/80 text-slate-800 hover:border-teal-500/50 hover:bg-white dark:border-white/15 dark:bg-slate-950/55 dark:text-slate-200'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}

                  <div className="flex justify-between pt-2">
                    <Button variant="outline" onClick={() => setStep(2)} className="rounded-2xl">
                      Back
                    </Button>
                    <Button
                      disabled={!selectedSlot}
                      onClick={() => setStep(4)}
                      className="rounded-2xl px-6"
                    >
                      <span>Continue</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}

              {step === 4 && (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                      Your details &amp; OTP
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      Verify your mobile number to hold the slot.
                      {otpDevHint ? ` (${otpDevHint})` : ''}
                    </p>
                  </div>
                  <div>
                    <Label htmlFor="cust-name" className="text-slate-800 dark:text-slate-100">
                      Full name
                    </Label>
                    <Input
                      id="cust-name"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Aarav Sharma"
                      className={glassInputClass}
                    />
                  </div>
                  <div>
                    <Label htmlFor="cust-phone" className="text-slate-800 dark:text-slate-100">
                      Mobile number
                    </Label>
                    <Input
                      id="cust-phone"
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="98765 43210"
                      className={glassInputClass}
                    />
                  </div>
                  {otpSent && !otpVerified && (
                    <div className="flex gap-2">
                      <Input
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value)}
                        placeholder="123456"
                        maxLength={6}
                        className={glassInputClass}
                      />
                      <Button onClick={verifyOtp} className="rounded-2xl px-5">
                        Verify
                      </Button>
                    </div>
                  )}
                  {!otpSent && (
                    <Button
                      variant="outline"
                      onClick={sendOtp}
                      disabled={!customerPhone}
                      className="rounded-2xl"
                    >
                      Send OTP
                    </Button>
                  )}
                  {otpVerified && (
                    <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Mobile number verified.
                    </p>
                  )}
                  <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={consentAccepted}
                      onChange={(e) => setConsentAccepted(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      I consent to storing my name and phone solely for booking management (India DPDP
                      Act).
                    </span>
                  </label>
                  <div className="flex justify-between pt-2">
                    <Button variant="outline" onClick={() => setStep(3)} className="rounded-2xl">
                      Back
                    </Button>
                    <Button
                      disabled={!customerName || !otpVerified || !consentAccepted}
                      onClick={() => setStep(5)}
                      className="rounded-2xl px-6"
                    >
                      <span>Review booking</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}

              {(step === 5 || step === 6) && selectedSlot && (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                      Review &amp; Payment
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      Choose how you want to confirm your appointment.
                    </p>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setPaymentChoice('razorpay')}
                      className={`tap-target flex items-center gap-2.5 rounded-2xl border px-4 py-3.5 text-left text-sm font-semibold transition-all duration-200 ${
                        paymentChoice === 'razorpay'
                          ? 'border-teal-500 bg-teal-500/15 text-teal-800 shadow-md dark:border-teal-300 dark:bg-teal-400/20 dark:text-teal-200'
                          : 'border-slate-900/10 bg-white/75 text-slate-800 dark:border-white/15 dark:bg-slate-950/50 dark:text-slate-200'
                      }`}
                    >
                      <CreditCard className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Pay with Razorpay (UPI / Card)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentChoice('pay_at_shop')}
                      className={`tap-target flex items-center gap-2.5 rounded-2xl border px-4 py-3.5 text-left text-sm font-semibold transition-all duration-200 ${
                        paymentChoice === 'pay_at_shop'
                          ? 'border-teal-500 bg-teal-500/15 text-teal-800 shadow-md dark:border-teal-300 dark:bg-teal-400/20 dark:text-teal-200'
                          : 'border-slate-900/10 bg-white/75 text-slate-800 dark:border-white/15 dark:bg-slate-950/50 dark:text-slate-200'
                      }`}
                    >
                      <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Pay at shop</span>
                    </button>
                  </div>
                  <dl className="space-y-2 rounded-2xl border border-slate-900/10 bg-white/65 p-4 text-sm dark:border-white/15 dark:bg-slate-950/45">
                    <div className="flex justify-between">
                      <dt className="text-slate-600 dark:text-slate-300">Services</dt>
                      <dd className="font-semibold text-slate-900 dark:text-white">
                        {totals.summary}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-600 dark:text-slate-300">When</dt>
                      <dd className="font-semibold text-slate-900 dark:text-white">
                        {formatInShopTimezone(selectedSlot.startsAt, timezone)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-600 dark:text-slate-300">Duration</dt>
                      <dd className="font-semibold text-slate-900 dark:text-white">
                        {selectedSlot.totalDurationMinutes} min
                      </dd>
                    </div>
                    <div className="flex justify-between border-t border-slate-900/10 pt-2 dark:border-white/15">
                      <dt className="font-bold text-slate-900 dark:text-white">Total</dt>
                      <dd className="text-base font-extrabold text-teal-700 dark:text-teal-300">
                        {formatInrFromPaise(selectedSlot.totalPricePaise)}
                      </dd>
                    </div>
                  </dl>
                  <div className="flex justify-between pt-2">
                    <Button variant="outline" onClick={() => setStep(4)} className="rounded-2xl">
                      Back
                    </Button>
                    <Button
                      disabled={loading}
                      onClick={confirmBooking}
                      className="rounded-2xl px-6"
                    >
                      {loading
                        ? 'Processing...'
                        : paymentChoice === 'razorpay'
                          ? `Pay ${formatInrFromPaise(selectedSlot.totalPricePaise)} & confirm`
                          : 'Confirm booking'}
                    </Button>
                  </div>
                </div>
              )}

              {step === 7 && receipt && (
                <div className="space-y-5 text-center">
                  <div className="relative mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-300">
                    <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-2xl font-extrabold text-slate-950 dark:text-white">
                      Booking confirmed
                    </h2>
                    <p className="mt-1 font-mono text-lg font-bold text-teal-700 dark:text-teal-300">
                      {receipt.bookingCode}
                    </p>
                  </div>
                  <div className="space-y-1 text-sm text-slate-600 dark:text-slate-300">
                    <p className="inline-flex items-center gap-1.5">
                      <Clock className="h-4 w-4" aria-hidden="true" />
                      {formatInShopTimezone(receipt.startsAt, timezone)} ·{' '}
                      {receipt.totalDurationMinutes} min
                    </p>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {formatInrFromPaise(receipt.totalPricePaise)} (
                      {receipt.paymentStatus === 'paid' ? 'Paid via Razorpay' : 'Pay at shop'})
                    </p>
                  </div>
                  <div className="flex flex-col gap-2.5 sm:flex-row">
                    <Button variant="outline" className="flex-1 rounded-2xl" onClick={downloadIcs}>
                      <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                      Add to calendar
                    </Button>
                    <Link
                      href={receipt.manageUrl}
                      className="gloss-btn tap-target inline-flex flex-1 items-center justify-center rounded-2xl bg-gradient-to-r from-teal-600 via-emerald-500 to-teal-500 px-4 text-sm font-semibold text-white shadow-md dark:from-teal-300 dark:to-emerald-300 dark:text-[#04211e]"
                    >
                      Manage booking
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
