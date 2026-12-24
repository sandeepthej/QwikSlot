'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  CalendarPlus,
  CheckCircle2,
  Clock,
  FileDown,
  MapPin,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { buildBookingIcs, formatInShopTimezone, formatInrFromPaise } from '@slotsync/shared';
import { SiteHeader } from '@/components/site-header';
import { Input, Label } from '@/components/ui/input';
import { PUBLIC_API_URL } from '@/lib/utils';

interface ManagedBooking {
  bookingCode: string;
  shopName: string;
  shopAddress: string;
  timezone: string;
  status: string;
  startsAt: string;
  endsAt: string;
  totalPricePaise: number;
  totalDurationMinutes: number;
  cancellationReason: string | null;
}

function ManageBookingContent() {
  const params = useParams<{ 'booking-code': string }>();
  const searchParams = useSearchParams();
  const bookingCode = params['booking-code'] ?? '';
  const token = searchParams.get('t') ?? '';

  const [booking, setBooking] = React.useState<ManagedBooking | null>(null);
  const [reason, setReason] = React.useState('');
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [cancelling, setCancelling] = React.useState(false);

  // Interactive 3D perspective tilt & cursor spotlight
  const cardRef = React.useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = React.useState({ rx: 0, ry: 0, x: 50, y: 50, active: false });

  function handleCardMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 6,
      ry: (px - 0.5) * 6,
      x: px * 100,
      y: py * 100,
      active: true,
    });
  }

  function resetTilt() {
    setTilt((prev) => ({ ...prev, rx: 0, ry: 0, active: false }));
  }

  React.useEffect(() => {
    async function load() {
      try {
        const res = await fetch(
          `${PUBLIC_API_URL}/api/v1/bookings/manage/${encodeURIComponent(bookingCode)}?t=${encodeURIComponent(token)}`,
        );
        if (!res.ok) {
          setError('This booking manage link is invalid or expired.');
          return;
        }
        const json = (await res.json()) as { booking: ManagedBooking };
        setBooking(json.booking);
      } catch {
        setError('Unable to load booking details.');
      }
    }
    void load();
  }, [bookingCode, token]);

  async function handleCancel() {
    if (!reason.trim()) {
      setError('Please enter a reason before cancelling.');
      return;
    }
    setError(null);
    setCancelling(true);
    try {
      const res = await fetch(
        `${PUBLIC_API_URL}/api/v1/bookings/manage/${encodeURIComponent(bookingCode)}/cancel?t=${encodeURIComponent(token)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason }),
        },
      );
      const json = (await res.json()) as { booking?: ManagedBooking; error?: { message: string } };
      if (!res.ok || !json.booking) {
        setError(json.error?.message ?? 'Could not cancel booking.');
        return;
      }
      setBooking(json.booking);
      setMessage('Booking cancelled. The slot has been released immediately.');
    } finally {
      setCancelling(false);
    }
  }

  function downloadIcs() {
    if (!booking) return;
    const ics = buildBookingIcs({
      bookingCode: booking.bookingCode,
      shopName: booking.shopName,
      address: booking.shopAddress,
      serviceSummary: 'Appointment',
      startsAtIso: booking.startsAt,
      endsAtIso: booking.endsAt,
    });
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${booking.bookingCode}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-teal-50/40 transition-colors duration-300 dark:bg-slate-950">
      {/* Full-bleed illustrated framing artwork */}
      <img
        src="/images/manage-cancel-bg.webp"
        alt=""
        aria-hidden="true"
        fetchPriority="high"
        className="pointer-events-none fixed inset-0 h-full w-full object-cover object-center brightness-[1.02] contrast-[1.03] transition-[filter] duration-500 dark:brightness-[0.36] dark:contrast-[1.12]"
      />

      {/* Soft dual-mode ambient scrim preserving side illustrations */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(255,255,255,0.72),rgba(255,255,255,0.18)_70%)] dark:bg-[radial-gradient(circle_at_50%_45%,rgba(15,23,42,0.58),rgba(2,6,23,0.72)_75%)]"
      />

      {/* Ambient floating glow orbs */}
      <div
        aria-hidden="true"
        className="ambient-orb pointer-events-none fixed -top-20 left-[22%] h-72 w-72 rounded-full bg-teal-300/25 blur-3xl dark:bg-teal-400/20"
      />
      <div
        aria-hidden="true"
        className="ambient-orb-slow pointer-events-none fixed -bottom-24 right-[20%] h-80 w-80 rounded-full bg-rose-300/20 blur-3xl dark:bg-rose-400/15"
      />

      <div className="relative z-10 flex min-h-screen flex-col">
        <SiteHeader area="account" variant="overlay" />

        <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center space-y-5 px-4 pb-12 pt-24 sm:px-6">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-white/80 px-3 py-0.5 text-xs font-semibold uppercase tracking-wide text-teal-800 shadow-sm backdrop-blur-md dark:border-teal-300/35 dark:bg-slate-950/60 dark:text-teal-200">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Manage Booking
              </p>
              <h1 className="mt-1.5 font-mono text-3xl font-extrabold tracking-tight text-slate-950 [text-shadow:0_0_20px_rgba(255,255,255,0.95)] dark:text-white dark:[text-shadow:0_4px_20px_rgba(0,0,0,0.8)]">
                {bookingCode}
              </h1>
            </div>
            <Link
              href="/account"
              className="inline-flex items-center gap-1.5 rounded-2xl border border-white/80 bg-white/80 px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-sm backdrop-blur-md transition hover:-translate-y-0.5 hover:bg-white dark:border-white/20 dark:bg-slate-950/60 dark:text-slate-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to shops
            </Link>
          </header>

          {error && (
            <p
              role="alert"
              className="rounded-2xl border border-rose-500/40 bg-rose-50/90 px-4 py-3 text-sm font-medium text-rose-800 shadow-sm backdrop-blur-md dark:bg-rose-950/70 dark:text-rose-200"
            >
              {error}
            </p>
          )}

          {message && (
            <p
              role="status"
              className="flex items-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-50/90 px-4 py-3 text-sm font-semibold text-emerald-800 shadow-sm backdrop-blur-md dark:bg-emerald-950/70 dark:text-emerald-200"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{message}</span>
            </p>
          )}

          {booking && (
            <div
              ref={cardRef}
              onMouseMove={handleCardMove}
              onMouseLeave={resetTilt}
              style={{
                transform: `perspective(1100px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
              }}
              className="relative overflow-hidden rounded-3xl border border-white/85 bg-white/78 p-6 shadow-[0_28px_70px_-15px_rgba(15,23,42,0.24),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-2xl transition-transform duration-200 ease-out dark:border-white/20 dark:bg-slate-900/65 dark:shadow-[0_28px_70px_-15px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.28)]"
            >
              {/* Glossy top highlight rim */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-white/60 to-transparent dark:from-white/15"
              />
              {/* Cursor-tracking radial spotlight */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 transition-opacity duration-300"
                style={{
                  opacity: tilt.active ? 1 : 0,
                  background: `radial-gradient(280px circle at ${tilt.x}% ${tilt.y}%, rgba(45, 212, 191, 0.2), transparent 70%)`,
                }}
              />

              <div className="relative z-10 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                      {booking.shopName}
                    </h2>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                      <MapPin className="h-3.5 w-3.5 text-teal-600 dark:text-teal-300" aria-hidden="true" />
                      {booking.shopAddress}
                    </p>
                  </div>
                  <span
                    className={`rounded-full border px-3 py-1 text-xs font-bold capitalize shadow-sm ${
                      booking.status === 'cancelled'
                        ? 'border-rose-500/30 bg-rose-500/15 text-rose-700 dark:text-rose-200'
                        : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                    }`}
                  >
                    {booking.status}
                  </span>
                </div>

                <div className="space-y-1.5 rounded-2xl border border-slate-900/10 bg-white/70 p-4 text-sm shadow-inner backdrop-blur-md dark:border-white/15 dark:bg-slate-950/50">
                  <p className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-100">
                    <Clock className="h-4 w-4 text-teal-600 dark:text-teal-300" aria-hidden="true" />
                    {formatInShopTimezone(booking.startsAt, booking.timezone)} (
                    {booking.totalDurationMinutes} min)
                  </p>
                  <p className="text-lg font-extrabold text-teal-700 dark:text-teal-300">
                    {formatInrFromPaise(booking.totalPricePaise)}
                  </p>
                </div>

                {/* 3D Glossy Action Buttons */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={downloadIcs}
                    className="gloss-btn tap-target inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-900/15 bg-gradient-to-b from-white to-slate-100 px-4 py-3 text-sm font-semibold text-slate-800 shadow-[0_6px_0_rgba(148,163,184,0.45),0_12px_20px_-6px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,1)] transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_8px_0_rgba(148,163,184,0.45),0_16px_24px_-6px_rgba(15,23,42,0.22)] active:translate-y-1 active:shadow-[0_2px_0_rgba(148,163,184,0.5)] dark:border-white/20 dark:from-slate-800 dark:to-slate-900 dark:text-white dark:shadow-[0_6px_0_rgba(2,6,23,0.85),0_12px_20px_-6px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.2)]"
                  >
                    <CalendarPlus className="h-4 w-4 text-teal-600 dark:text-teal-300" aria-hidden="true" />
                    <span>Add to calendar</span>
                  </button>

                  <a
                    href={`${PUBLIC_API_URL}/api/v1/bookings/manage/${encodeURIComponent(booking.bookingCode)}/receipt.pdf?t=${encodeURIComponent(token)}`}
                    className="gloss-btn tap-target inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-teal-500 to-teal-700 px-4 py-3 text-sm font-semibold text-white shadow-[0_6px_0_#0f514b,0_12px_24px_-6px_rgba(15,118,110,0.55),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all duration-150 hover:-translate-y-0.5 hover:from-teal-400 hover:to-teal-600 active:translate-y-1 active:shadow-[0_2px_0_#0f514b] dark:from-teal-300 dark:to-teal-500 dark:text-[#04211e] dark:shadow-[0_6px_0_#0d9488,0_12px_24px_-6px_rgba(45,212,191,0.45),inset_0_1px_0_rgba(255,255,255,0.65)]"
                  >
                    <FileDown className="h-4 w-4" aria-hidden="true" />
                    <span>Download PDF receipt</span>
                  </a>
                </div>

                {booking.status !== 'cancelled' && (
                  <div className="space-y-3 border-t border-slate-900/10 pt-5 dark:border-white/15">
                    <div>
                      <Label
                        htmlFor="cancel-reason"
                        className="text-slate-800 dark:text-slate-100"
                      >
                        Cancel booking
                      </Label>
                      <Input
                        id="cancel-reason"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Reason for cancellation"
                        className="rounded-2xl border-slate-900/15 bg-white/85 text-slate-900 shadow-inner backdrop-blur-md focus:border-rose-500 dark:border-white/20 dark:bg-slate-950/60 dark:text-white"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={cancelling}
                      onClick={handleCancel}
                      className="gloss-btn tap-target inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-rose-500 via-rose-600 to-rose-700 px-5 py-3.5 text-sm font-bold text-white shadow-[0_6px_0_#9f1239,0_14px_28px_-6px_rgba(225,29,72,0.6),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all duration-150 hover:-translate-y-0.5 hover:from-rose-400 hover:to-rose-600 hover:shadow-[0_8px_0_#9f1239,0_18px_32px_-6px_rgba(225,29,72,0.7)] active:translate-y-1 active:shadow-[0_2px_0_#9f1239] disabled:pointer-events-none disabled:opacity-50"
                    >
                      <XCircle className="h-4 w-4" aria-hidden="true" />
                      <span>{cancelling ? 'Cancelling...' : 'Cancel appointment'}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default function ManageBookingPage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen bg-bg" />}>
      <ManageBookingContent />
    </React.Suspense>
  );
}
