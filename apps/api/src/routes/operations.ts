import { Router, type Request, type Response } from 'express';
import {
  bookingExtendSchema,
  resourceBlockCreateSchema,
  walkinCreateSchema,
  type BookingExtendInput,
  type ResourceBlockCreateInput,
  type WalkinCreateInput,
} from '@slotsync/shared';
import { requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { BookingService } from '../repositories/bookings.js';

function paramStr(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

export function createOperationsRouter(deps: {
  bookingService: BookingService;
  requireAuth: (req: Request, res: Response, next: () => void) => void;
}): Router {
  const { bookingService, requireAuth } = deps;
  const router = Router();

  router.get(
    '/:shopId/board',
    requireAuth,
    requireRole('owner', 'staff'),
    async (req, res, next) => {
      try {
        const resources = await bookingService.getLiveResourceBoard(paramStr(req.params.shopId));
        res.json({ resources });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:shopId/blocks',
    requireAuth,
    requireRole('owner'),
    validateBody(resourceBlockCreateSchema),
    async (req, res, next) => {
      try {
        const outcome = await bookingService.createResourceBlockSafe(
          paramStr(req.params.shopId),
          req.body as ResourceBlockCreateInput,
        );
        res.status(outcome.status).json(outcome.body);
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/:shopId/blocks/:blockId',
    requireAuth,
    requireRole('owner'),
    async (req, res, next) => {
      try {
        const ok = await bookingService.deleteResourceBlock(
          paramStr(req.params.shopId),
          paramStr(req.params.blockId),
        );
        if (!ok) {
          res.status(404).json({ error: { code: 'BLOCK_NOT_FOUND', message: 'Block not found' } });
          return;
        }
        res.json({ deleted: true });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:shopId/walkins',
    requireAuth,
    requireRole('owner', 'staff'),
    validateBody(walkinCreateSchema),
    async (req, res, next) => {
      try {
        const outcome = await bookingService.registerWalkin(
          paramStr(req.params.shopId),
          req.body as WalkinCreateInput,
        );
        res.status(outcome.status).json(outcome.body);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/:shopId/queue',
    requireAuth,
    requireRole('owner', 'staff'),
    async (req, res, next) => {
      try {
        const queue = await bookingService.getQueue(paramStr(req.params.shopId));
        res.json({ queue });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:shopId/bookings/:bookingId/start',
    requireAuth,
    requireRole('owner', 'staff'),
    async (req, res, next) => {
      try {
        const outcome = await bookingService.startService(
          paramStr(req.params.shopId),
          paramStr(req.params.bookingId),
        );
        res.status(outcome.status).json(outcome.body);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:shopId/bookings/:bookingId/complete',
    requireAuth,
    requireRole('owner', 'staff'),
    async (req, res, next) => {
      try {
        const outcome = await bookingService.completeService(
          paramStr(req.params.shopId),
          paramStr(req.params.bookingId),
        );
        res.status(outcome.status).json(outcome.body);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:shopId/bookings/:bookingId/no-show',
    requireAuth,
    requireRole('owner', 'staff'),
    async (req, res, next) => {
      try {
        const outcome = await bookingService.markNoShow(
          paramStr(req.params.shopId),
          paramStr(req.params.bookingId),
        );
        res.status(outcome.status).json(outcome.body);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:shopId/bookings/:bookingId/extend',
    requireAuth,
    requireRole('owner', 'staff'),
    validateBody(bookingExtendSchema),
    async (req, res, next) => {
      try {
        const outcome = await bookingService.extendService(
          paramStr(req.params.shopId),
          paramStr(req.params.bookingId),
          (req.body as BookingExtendInput).minutes,
        );
        res.status(outcome.status).json(outcome.body);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

