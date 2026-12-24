import { Router, type Request, type Response } from 'express';
import {
  bookingCancelSchema,
  bookingConfirmSchema,
  bookingHoldSchema,
  bookingRescheduleSchema,
  slotSearchSchema,
  type BookingCancelInput,
  type BookingHoldInput,
  type BookingRescheduleInput,
  type SlotSearchInput,
} from '@slotsync/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { BookingService } from '../repositories/bookings.js';

function paramStr(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

export function createBookingsRouter(deps: {
  bookingService: BookingService;
  supabase: SupabaseClient;
  isSupabaseConfigured: boolean;
  requireAuth: (req: Request, res: Response, next: () => void) => void;
}): Router {
  const { bookingService, supabase, isSupabaseConfigured, requireAuth } = deps;
  const router = Router();

  // PostGIS nearby discovery (Section 7).
  router.get('/shops/nearby', async (req, res, next) => {
    try {
      if (!isSupabaseConfigured) {
        res.json({ shops: [], note: 'Connect local Supabase to run PostGIS nearby search.' });
        return;
      }
      const lat = req.query.lat ? Number(req.query.lat) : null;
      const lng = req.query.lng ? Number(req.query.lng) : null;
      const radiusKm = req.query.radiusKm ? Number(req.query.radiusKm) : 25;
      const category = typeof req.query.category === 'string' && req.query.category ? req.query.category : null;
      const audience = typeof req.query.audience === 'string' && req.query.audience ? req.query.audience : null;
      const city = typeof req.query.city === 'string' && req.query.city ? req.query.city : null;
      const maxPricePaise = req.query.maxPricePaise ? Number(req.query.maxPricePaise) : null;

      const { data, error } = await supabase.rpc('find_nearby_approved_shops', {
        p_lat: Number.isFinite(lat) ? lat : null,
        p_lng: Number.isFinite(lng) ? lng : null,
        p_radius_km: Number.isFinite(radiusKm) ? radiusKm : 25,
        p_category: category,
        p_city: city,
        p_max_price_paise: Number.isFinite(maxPricePaise) ? maxPricePaise : null,
        p_audience: audience,
      });
      if (error) {
        next(error);
        return;
      }
      res.json({ shops: data ?? [] });
    } catch (err) {
      next(err);
    }
  });

  // On-demand slot search powered by @slotsync/scheduling-engine.
  router.post('/shops/:slug/slots', validateBody(slotSearchSchema), async (req, res, next) => {
    try {
      const found = await bookingService.searchSlots(
        paramStr(req.params.slug),
        req.body as SlotSearchInput,
      );
      if (!found) {
        res.status(404).json({
          error: { code: 'SHOP_NOT_FOUND', message: 'Shop or selected services not found' },
          requestId: req.requestId,
        });
        return;
      }
      res.json(found);
    } catch (err) {
      next(err);
    }
  });

  // Create booking hold inside per-shop serialized transaction.
  router.post('/bookings/hold', validateBody(bookingHoldSchema), async (req, res, next) => {
    try {
      const idempotencyKey = req.header('idempotency-key') ?? undefined;
      const outcome = await bookingService.holdBooking(req.body as BookingHoldInput, {
        idempotencyKey,
      });
      res.status(outcome.status).json(outcome.body);
    } catch (err) {
      next(err);
    }
  });

  // Confirm pay-at-shop booking (Phase 5 extends online payments via Razorpay webhook).
  router.post(
    '/bookings/:bookingId/confirm',
    validateBody(bookingConfirmSchema),
    async (req, res, next) => {
      try {
        const idempotencyKey = req.header('idempotency-key') ?? undefined;
        const outcome = await bookingService.confirmBooking(paramStr(req.params.bookingId), {
          idempotencyKey,
        });
        res.status(outcome.status).json(outcome.body);
      } catch (err) {
        next(err);
      }
    },
  );

  // Signed manage-booking link (no login required).
  router.get('/bookings/manage/:bookingCode', async (req, res, next) => {
    try {
      const token = typeof req.query.t === 'string' ? req.query.t : '';
      const booking = await bookingService.getManagedBooking(
        paramStr(req.params.bookingCode),
        token,
      );
      if (!booking) {
        res.status(404).json({
          error: { code: 'INVALID_LINK', message: 'Booking link is invalid or expired' },
          requestId: req.requestId,
        });
        return;
      }
      res.json({ booking });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/bookings/manage/:bookingCode/cancel',
    validateBody(bookingCancelSchema),
    async (req, res, next) => {
      try {
        const token = typeof req.query.t === 'string' ? req.query.t : '';
        const outcome = await bookingService.cancelManagedBooking(
          paramStr(req.params.bookingCode),
          token,
          (req.body as BookingCancelInput).reason,
        );
        res.status(outcome.status).json(outcome.body);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/bookings/manage/:bookingCode/reschedule',
    validateBody(bookingRescheduleSchema),
    async (req, res, next) => {
      try {
        const token = typeof req.query.t === 'string' ? req.query.t : '';
        const outcome = await bookingService.rescheduleManagedBooking(
          paramStr(req.params.bookingCode),
          token,
          (req.body as BookingRescheduleInput).startsAt,
        );
        res.status(outcome.status).json(outcome.body);
      } catch (err) {
        next(err);
      }
    },
  );

  // Owner bookings list (Phase 2 acceptance: confirmed booking appears in owner's view).
  router.get(
    '/owner/shops/:shopId/bookings',
    requireAuth,
    requireRole('owner', 'staff'),
    async (req, res, next) => {
      try {
        const bookings = await bookingService.listShopBookings(paramStr(req.params.shopId));
        res.json({ bookings });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

