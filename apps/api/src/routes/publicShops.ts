import { Router } from 'express';
import type { CatalogRepository } from '../repositories/catalog.js';

export function createPublicShopsRouter(catalog: CatalogRepository, enabled: boolean): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      if (!enabled) {
        res.json({ shops: [], note: 'Connect local Supabase to list seeded approved shops.' });
        return;
      }
      const category = typeof req.query.category === 'string' ? req.query.category.trim() : undefined;
      const city = typeof req.query.city === 'string' ? req.query.city.trim() : undefined;
      const shops = await catalog.listPublicApprovedShops({ category, city });
      res.json({ shops });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:slug', async (req, res, next) => {
    try {
      if (!enabled) {
        res.status(404).json({
          error: { code: 'SHOP_NOT_FOUND', message: 'Shop not found' },
          requestId: req.requestId,
        });
        return;
      }
      const rawSlug = req.params.slug;
      const slug = Array.isArray(rawSlug) ? (rawSlug[0] ?? '') : (rawSlug ?? '');
      const shop = await catalog.getPublicApprovedShopBySlug(slug);
      if (!shop) {
        // Strictly 404 for unknown OR unapproved/pending/rejected/suspended shops.
        res.status(404).json({
          error: { code: 'SHOP_NOT_FOUND', message: 'Shop not found or not yet approved' },
          requestId: req.requestId,
        });
        return;
      }
      res.json({ shop });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

