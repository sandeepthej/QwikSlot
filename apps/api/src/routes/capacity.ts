import { Router, type Request, type Response } from 'express';
import {
  capacityRuleCreateSchema,
  quickCapacitySchema,
  type CapacityRuleCreateInput,
  type QuickCapacityInput,
} from '@slotsync/shared';
import { requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { BookingService } from '../repositories/bookings.js';

function paramStr(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

export function createCapacityRouter(deps: {
  bookingService: BookingService;
  requireAuth: (req: Request, res: Response, next: () => void) => void;
}): Router {
  const { bookingService, requireAuth } = deps;
  const router = Router();

  router.get(
    '/:shopId/capacity',
    requireAuth,
    requireRole('owner', 'staff'),
    async (req, res, next) => {
      try {
        const shopId = paramStr(req.params.shopId);
        const rules = await bookingService.listCapacityRules(shopId);
        const resourceTypeId =
          typeof req.query.resourceTypeId === 'string' ? req.query.resourceTypeId : '';
        const summary = resourceTypeId
          ? await bookingService.getCapacitySummary(shopId, resourceTypeId)
          : null;
        res.json({ rules, summary });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:shopId/capacity/rules',
    requireAuth,
    requireRole('owner'),
    validateBody(capacityRuleCreateSchema),
    async (req, res, next) => {
      try {
        const rule = await bookingService.createCapacityRule(
          paramStr(req.params.shopId),
          req.body as CapacityRuleCreateInput,
        );
        res.status(201).json({ rule });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:shopId/capacity/quick',
    requireAuth,
    requireRole('owner'),
    validateBody(quickCapacitySchema),
    async (req, res, next) => {
      try {
        const outcome = await bookingService.setQuickOnlineCapacity(
          paramStr(req.params.shopId),
          req.body as QuickCapacityInput,
        );
        res.status(outcome.status).json(outcome.body);
      } catch (err) {
        next(err);
      }
    },
  );

  // Admin/cron trigger for smart release job.
  router.post(
    '/:shopId/capacity/run-release',
    requireAuth,
    requireRole('owner', 'admin'),
    async (_req, res, next) => {
      try {
        const result = await bookingService.runSmartCapacityRelease();
        res.json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

