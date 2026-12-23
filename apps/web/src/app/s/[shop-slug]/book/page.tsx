'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { CalendarPlus, CheckCircle2, Clock, CreditCard } from 'lucide-react';
import {
  buildBookingIcs,
  formatInShopTimezone,
  formatInrFromPaise,
} from '@slotsync/shared';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { PUBLIC_API_URL } from '@/lib/utils';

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
      body: JSON.stringify({ phone: customerPhone, code: otpCode, fullName: customerName }),
    });
    const json = (await res.json()) as { error?: { message: string } };
    if (!res.ok) {
      setError(json.error?.message ?? 'Invalid OTP.');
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
        booking?: { id: string; bookingCode: string; shopName: string; startsAt: string; endsAt: string; totalPricePaise: number; totalDurationMinutes: number };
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

        // Test-mode fallback when RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are not set yet.
        await verifyAndFinish({
          razorpayOrderId: orderJson.order.orderId,
          razorpayPaymentId: `pay_test_${Date.now()}`,
          razorpaySignature: 'test_mode_signature',
        });
        return;
      }

      const confirmRes = await fetch(
        `${PUBLIC_API_URL}/api/v1/bookings/${held.id}/confirm`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ otpVerified: true }),
        },
      );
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
    const groups = { morning: [] as SlotItem[], afternoon: [] as SlotItem[], evening: [] as SlotItem[] };
    for (const s of slots) {
      const hour = Number(
        new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: '2-digit', hour12: false }).format(
          new Date(s.startsAt),
        ),
      );
      if (hour < 12) groups.morning.push(s);
      else if (hour < 17) groups.afternoon.push(s);
      else groups.evening.push(s);
    }
    return groups;
  }, [slots, timezone]);

  return (
    <div className="min-h-screen bg-bg">
      <SiteHeader area="public" />

      <main className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6">
        <header className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-accent">Book online</p>
          <h1 className="text-2xl font-bold tracking-tight">{shopName}</h1>
          <p className="text-sm text-fg-muted">
            Step {step} of 7 · Times shown in {timezone}
          </p>
        </header>

        {error && (
          <p
            role="alert"
            className="rounded-control border border-status-blocked/30 bg-status-blocked-soft px-4 py-2.5 text-sm text-status-blocked"
          >
            {error}
          </p>
        )}

        {step === 1 && (
          <Card className="space-y-4">
            <CardHeader className="mb-0">
              <CardTitle>Select services</CardTitle>
              <CardDescription>Pick one or more services.</CardDescription>
            </CardHeader>

            <div className="space-y-2">
              {services.length === 0 ? (
                <p className="text-sm text-fg-muted">
                  No services loaded yet. Connect local Supabase and API server to browse live services.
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
                          prev.includes(svc.id) ? prev.filter((id) => id !== svc.id) : [...prev, svc.id],
                        )
                      }
                      className={`tap-target flex w-full items-center justify-between rounded-control border px-4 py-3 text-left transition-colors ${
                        active ? 'border-accent bg-accent-soft/60' : 'border-border bg-surface hover:bg-surface-muted'
                      }`}
                    >
                      <div>
                        <p className="font-medium text-fg">{svc.name}</p>
                        <p className="text-xs text-fg-muted">
                          {svc.category} · {svc.durationMinutes} min
                        </p>
                      </div>
                      <span className="font-semibold text-fg">
                        {formatInrFromPaise(svc.pricePaise)}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between border-t border-border pt-4">
              <div className="text-sm">
                <p className="font-semibold text-fg">{formatInrFromPaise(totals.pricePaise)}</p>
                <p className="text-xs text-fg-muted">{totals.durationMinutes} min total</p>
              </div>
              <Button disabled={selectedServiceIds.length === 0} onClick={() => setStep(2)}>
                Choose staff
              </Button>
            </div>
          </Card>
        )}

        {step === 2 && (
          <Card className="space-y-4">
            <CardHeader className="mb-0">
              <CardTitle>Choose staff</CardTitle>
              <CardDescription>Select a preferred specialist or any available.</CardDescription>
            </CardHeader>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setStaffId('any')}
                className={`tap-target w-full rounded-control border px-4 py-3 text-left text-sm font-medium ${
                  staffId === 'any' ? 'border-accent bg-accent-soft/60' : 'border-border'
                }`}
              >
                Any available (recommended)
              </button>
              {staff.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStaffId(st.id)}
                  className={`tap-target w-full rounded-control border px-4 py-3 text-left text-sm font-medium ${
                    staffId === st.id ? 'border-accent bg-accent-soft/60' : 'border-border'
                  }`}
                >
                  {st.name}
                </button>
              ))}
            </div>
            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(1)}>
                Back
              </Button>
              <Button
                onClick={() => {
                  setStep(3);
                  void loadSlots();
                }}
              >
                Find open slots
              </Button>
            </div>
          </Card>
        )}

        {step === 3 && (
          <Card className="space-y-4">
            <CardHeader className="mb-0">
              <CardTitle>Pick a date &amp; time</CardTitle>
              <CardDescription>Only real bookable slots are shown.</CardDescription>
            </CardHeader>

            <div className="flex gap-2">
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              <Button variant="outline" onClick={loadSlots} disabled={loading}>
                {loading ? 'Loading...' : 'Refresh'}
              </Button>
            </div>

            {slots.length > 0 && (
              <div className="rounded-control bg-accent-soft/60 px-3 py-2 text-xs text-accent">
                Next available: <strong>{formatInShopTimezone(slots[0]!.startsAt, timezone)}</strong>
              </div>
            )}

            {(['morning', 'afternoon', 'evening'] as const).map((period) => {
              const list = groupedSlots[period];
              if (list.length === 0) return null;
              return (
                <div key={period} className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-fg-muted">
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
                          className={`tap-target rounded-control border text-xs font-semibold ${
                            active
                              ? 'border-accent bg-accent text-accent-fg'
                              : 'border-border bg-surface hover:border-accent'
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

            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(2)}>
                Back
              </Button>
              <Button disabled={!selectedSlot} onClick={() => setStep(4)}>
                Continue
              </Button>
            </div>
          </Card>
        )}

        {step === 4 && (
          <Card className="space-y-4">
            <CardHeader className="mb-0">
              <CardTitle>Your details &amp; OTP</CardTitle>
              <CardDescription>
                Verify your mobile number to hold the slot.
                {otpDevHint ? ` (${otpDevHint})` : ''}
              </CardDescription>
            </CardHeader>
            <div>
              <Label htmlFor="cust-name">Full name</Label>
              <Input
                id="cust-name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Aarav Sharma"
              />
            </div>
            <div>
              <Label htmlFor="cust-phone">Mobile number</Label>
              <Input
                id="cust-phone"
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="98765 43210"
              />
            </div>
            {otpSent && !otpVerified && (
              <div className="flex gap-2">
                <Input
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="123456"
                  maxLength={6}
                />
                <Button onClick={verifyOtp}>Verify</Button>
              </div>
            )}
            {!otpSent && (
              <Button variant="outline" onClick={sendOtp} disabled={!customerPhone}>
                Send OTP
              </Button>
            )}
            {otpVerified && (
              <p className="text-xs font-semibold text-status-available">Mobile number verified.</p>
            )}
            <label className="flex items-start gap-2 text-xs text-fg-muted">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                I consent to storing my name and phone solely for booking management (India DPDP Act).
              </span>
            </label>
            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(3)}>
                Back
              </Button>
              <Button
                disabled={!customerName || !otpVerified || !consentAccepted}
                onClick={() => setStep(5)}
              >
                Review booking
              </Button>
            </div>
          </Card>
        )}

        {(step === 5 || step === 6) && selectedSlot && (
          <Card className="space-y-4">
            <CardHeader className="mb-0">
              <CardTitle>Review &amp; Payment</CardTitle>
              <CardDescription>Choose how you want to confirm your appointment.</CardDescription>
            </CardHeader>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPaymentChoice('razorpay')}
                className={`tap-target flex items-center gap-2 rounded-control border px-4 py-3 text-left text-sm font-medium ${
                  paymentChoice === 'razorpay'
                    ? 'border-accent bg-accent-soft/60 text-accent'
                    : 'border-border text-fg'
                }`}
              >
                <CreditCard className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Pay with Razorpay (UPI / Card)</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentChoice('pay_at_shop')}
                className={`tap-target flex items-center gap-2 rounded-control border px-4 py-3 text-left text-sm font-medium ${
                  paymentChoice === 'pay_at_shop'
                    ? 'border-accent bg-accent-soft/60 text-accent'
                    : 'border-border text-fg'
                }`}
              >
                <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Pay at shop</span>
              </button>
            </div>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-fg-muted">Services</dt>
                <dd className="font-medium text-fg">{totals.summary}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-fg-muted">When</dt>
                <dd className="font-medium text-fg">
                  {formatInShopTimezone(selectedSlot.startsAt, timezone)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-fg-muted">Duration</dt>
                <dd className="font-medium text-fg">{selectedSlot.totalDurationMinutes} min</dd>
              </div>
              <div className="flex justify-between border-t border-border pt-2">
                <dt className="font-semibold text-fg">Total</dt>
                <dd className="font-bold text-fg">
                  {formatInrFromPaise(selectedSlot.totalPricePaise)}
                </dd>
              </div>
            </dl>
            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(4)}>
                Back
              </Button>
              <Button disabled={loading} onClick={confirmBooking}>
                {loading
                  ? 'Processing...'
                  : paymentChoice === 'razorpay'
                    ? `Pay ${formatInrFromPaise(selectedSlot.totalPricePaise)} & confirm`
                    : 'Confirm booking'}
              </Button>
            </div>
          </Card>
        )}

        {step === 7 && receipt && (
          <Card className="space-y-5 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-status-available-soft text-status-available">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-xl font-bold">Booking confirmed</h2>
              <p className="mt-1 font-mono text-lg font-semibold text-accent">
                {receipt.bookingCode}
              </p>
            </div>
            <div className="space-y-1 text-sm text-fg-muted">
              <p className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4" aria-hidden="true" />
                {formatInShopTimezone(receipt.startsAt, timezone)} · {receipt.totalDurationMinutes}{' '}
                min
              </p>
              <p className="font-semibold text-fg">
                {formatInrFromPaise(receipt.totalPricePaise)} (
                {receipt.paymentStatus === 'paid' ? 'Paid via Razorpay' : 'Pay at shop'})
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="outline" className="flex-1" onClick={downloadIcs}>
                <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                Add to calendar
              </Button>
              <Link
                href={receipt.manageUrl}
                className="tap-target inline-flex flex-1 items-center justify-center rounded-control bg-accent px-4 text-sm font-medium text-accent-fg"
              >
                Manage booking
              </Link>
            </div>
          </Card>
        )}
      </main>
    </div>
  );
}

