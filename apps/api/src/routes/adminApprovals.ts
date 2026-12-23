import { Router, type Request, type Response } from 'express';
import {
  adminShopReviewSchema,
  shopStatusSchema,
  type AdminShopReviewInput,
  type ShopStatus,
} from '@slotsync/shared';
import { requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { CatalogRepository } from '../repositories/catalog.js';

function paramStr(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

export function createAdminApprovalsRouter(
  catalog: CatalogRepository,
  enabled: boolean,
  requireAuth: (req: Request, res: Response, next: () => void) => void,
): Router {
  const router = Router();

  router.get('/', requireAuth, requireRole('admin'), async (req, res, next) => {
    try {
      if (!enabled) {
        res.json({ shops: [] });
        return;
      }
      const rawStatus = req.query.status;
      let status: ShopStatus | undefined;
      if (typeof rawStatus === 'string' && rawStatus.length > 0) {
        const parsed = shopStatusSchema.safeParse(rawStatus);
        if (!parsed.success) {
          res.status(400).json({
            error: { code: 'VALIDATION_ERROR', message: 'Invalid shop status filter' },
            requestId: req.requestId,
          });
          return;
        }
        status = parsed.data;
      }
      const shops = await catalog.listAdminShops(status);
      res.json({ shops });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/:shopId/review',
    requireAuth,
    requireRole('admin'),
    validateBody(adminShopReviewSchema),
    async (req, res, next) => {
      try {
        if (!enabled) {
          res.status(503).json({
            error: { code: 'DB_NOT_CONFIGURED', message: 'Local Supabase is not configured.' },
            requestId: req.requestId,
          });
          return;
        }
        const shop = await catalog.reviewShop(
          paramStr(req.params.shopId),
          req.user!.id,
          req.body as AdminShopReviewInput,
        );
        if (!shop) {
          res.status(404).json({
            error: { code: 'SHOP_NOT_FOUND', message: 'Shop not found' },
            requestId: req.requestId,
          });
          return;
        }
        res.json({ shop });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

