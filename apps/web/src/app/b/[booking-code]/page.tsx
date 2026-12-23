'use client';

import * as React from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { CalendarPlus, Clock, MapPin } from 'lucide-react';
import { buildBookingIcs, formatInShopTimezone, formatInrFromPaise } from '@slotsync/shared';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
    <div className="min-h-screen bg-bg">
      <SiteHeader area="public" />

      <main className="mx-auto max-w-lg space-y-6 px-4 py-8 sm:px-6">
        <header>
          <p className="text-xs font-semibold uppercase tracking-wide text-accent">
            Manage Booking
          </p>
          <h1 className="font-mono text-2xl font-bold">{bookingCode}</h1>
        </header>

        {error && (
          <p
            role="alert"
            className="rounded-control border border-status-blocked/30 bg-status-blocked-soft px-4 py-2.5 text-sm text-status-blocked"
          >
            {error}
          </p>
        )}

        {message && (
          <p
            role="status"
            className="rounded-control border border-status-available/30 bg-status-available-soft px-4 py-2.5 text-sm text-status-available"
          >
            {message}
          </p>
        )}

        {booking && (
          <Card className="space-y-4">
            <CardHeader className="mb-0 flex flex-row items-start justify-between">
              <div>
                <CardTitle>{booking.shopName}</CardTitle>
                <CardDescription className="mt-1 flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  {booking.shopAddress}
                </CardDescription>
              </div>
              <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-semibold capitalize">
                {booking.status}
              </span>
            </CardHeader>

            <div className="space-y-1 text-sm">
              <p className="flex items-center gap-1.5 text-fg">
                <Clock className="h-4 w-4 text-accent" aria-hidden="true" />
                {formatInShopTimezone(booking.startsAt, booking.timezone)} (
                {booking.totalDurationMinutes} min)
              </p>
              <p className="font-semibold text-fg">
                {formatInrFromPaise(booking.totalPricePaise)}
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="outline" className="flex-1" onClick={downloadIcs}>
                <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                Add to calendar
              </Button>
              <a
                href={`${PUBLIC_API_URL}/api/v1/bookings/manage/${encodeURIComponent(booking.bookingCode)}/receipt.pdf?t=${encodeURIComponent(token)}`}
                className="tap-target inline-flex flex-1 items-center justify-center rounded-control border border-border px-4 text-sm font-medium text-fg hover:bg-surface-muted"
              >
                Download PDF receipt
              </a>
            </div>

            {booking.status !== 'cancelled' && (
              <div className="space-y-3 border-t border-border pt-4">
                <div>
                  <Label htmlFor="cancel-reason">Cancel booking</Label>
                  <Input
                    id="cancel-reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Reason for cancellation"
                  />
                </div>
                <Button variant="danger" className="w-full" onClick={handleCancel}>
                  Cancel appointment
                </Button>
              </div>
            )}
          </Card>
        )}
      </main>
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

