import { Router, type Request, type Response } from 'express';
import {
  resourceCreateSchema,
  resourceTypeCreateSchema,
  resourceUpdateSchema,
  serviceCreateSchema,
  serviceUpdateSchema,
  shopClosureCreateSchema,
  shopCreateSchema,
  shopHoursUpdateSchema,
  staffCreateSchema,
  staffUpdateSchema,
  type ResourceCreateInput,
  type ResourceTypeCreateInput,
  type ResourceUpdateInput,
  type ServiceCreateInput,
  type ServiceUpdateInput,
  type ShopClosureCreateInput,
  type ShopCreateInput,
  type ShopHoursUpdateInput,
  type StaffCreateInput,
  type StaffUpdateInput,
} from '@slotsync/shared';
import { requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { CatalogRepository } from '../repositories/catalog.js';

function paramStr(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

export function createOwnerCatalogRouter(
  catalog: CatalogRepository,
  enabled: boolean,
  requireAuth: (req: Request, res: Response, next: () => void) => void,
): Router {
  const router = Router();

  async function ensureOwnsShop(req: Request, res: Response): Promise<boolean> {
    if (!enabled) {
      res.status(503).json({
        error: { code: 'DB_NOT_CONFIGURED', message: 'Local Supabase is not configured.' },
        requestId: req.requestId,
      });
      return false;
    }
    const shopId = paramStr(req.params.shopId);
    const shop = await catalog.getShopById(shopId);
    if (!shop) {
      res.status(404).json({
        error: { code: 'SHOP_NOT_FOUND', message: 'Shop not found' },
        requestId: req.requestId,
      });
      return false;
    }
    if (shop.ownerId !== req.user?.id) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'You do not own this shop' },
        requestId: req.requestId,
      });
      return false;
    }
    return true;
  }

  // List shops scoped to owner or assigned staff.
  router.get('/', requireAuth, requireRole('owner', 'staff'), async (req, res, next) => {
    try {
      const user = req.user!;
      if (!enabled) {
        res.json({ shops: [], role: user.role });
        return;
      }
      const shops =
        user.role === 'owner'
          ? await catalog.listShopsForOwner(user.id)
          : await catalog.listShopsForStaff(user.id);
      res.json({ shops });
    } catch (err) {
      next(err);
    }
  });

  // Owner setup wizard: always creates shop in 'pending' review status.
  router.post(
    '/',
    requireAuth,
    requireRole('owner'),
    validateBody(shopCreateSchema),
    async (req, res, next) => {
      try {
        if (!enabled) {
          res.status(503).json({
            error: { code: 'DB_NOT_CONFIGURED', message: 'Local Supabase is not configured.' },
            requestId: req.requestId,
          });
          return;
        }
        const shop = await catalog.createPendingShop(req.user!.id, req.body as ShopCreateInput);
        res.status(201).json({ shop });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get('/:shopId/setup-checklist', requireAuth, requireRole('owner'), async (req, res, next) => {
    try {
      if (!(await ensureOwnsShop(req, res))) return;
      const checklist = await catalog.getSetupChecklist(paramStr(req.params.shopId));
      res.json({ checklist });
    } catch (err) {
      next(err);
    }
  });

  router.put(
    '/:shopId/hours',
    requireAuth,
    requireRole('owner'),
    validateBody(shopHoursUpdateSchema),
    async (req, res, next) => {
      try {
        if (!(await ensureOwnsShop(req, res))) return;
        await catalog.upsertShopHours(paramStr(req.params.shopId), req.body as ShopHoursUpdateInput);
        res.json({ updated: true });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:shopId/closures',
    requireAuth,
    requireRole('owner'),
    validateBody(shopClosureCreateSchema),
    async (req, res, next) => {
      try {
        if (!(await ensureOwnsShop(req, res))) return;
        const created = await catalog.createShopClosure(
          paramStr(req.params.shopId),
          req.user!.id,
          req.body as ShopClosureCreateInput,
        );
        res.status(201).json({ closure: created });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get('/:shopId/resource-types', requireAuth, requireRole('owner'), async (req, res, next) => {
    try {
      if (!(await ensureOwnsShop(req, res))) return;
      const resourceTypes = await catalog.listResourceTypes(paramStr(req.params.shopId));
      res.json({ resourceTypes });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/:shopId/resource-types',
    requireAuth,
    requireRole('owner'),
    validateBody(resourceTypeCreateSchema),
    async (req, res, next) => {
      try {
        if (!(await ensureOwnsShop(req, res))) return;
        const resourceType = await catalog.createResourceType(
          paramStr(req.params.shopId),
          req.body as ResourceTypeCreateInput,
        );
        res.status(201).json({ resourceType });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get('/:shopId/resources', requireAuth, requireRole('owner'), async (req, res, next) => {
    try {
      if (!(await ensureOwnsShop(req, res))) return;
      const resources = await catalog.listResources(paramStr(req.params.shopId));
      res.json({ resources });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/:shopId/resources',
    requireAuth,
    requireRole('owner'),
    validateBody(resourceCreateSchema),
    async (req, res, next) => {
      try {
        if (!(await ensureOwnsShop(req, res))) return;
        const resource = await catalog.createResource(
          paramStr(req.params.shopId),
          req.body as ResourceCreateInput,
        );
        res.status(201).json({ resource });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:shopId/resources/:resourceId',
    requireAuth,
    requireRole('owner'),
    validateBody(resourceUpdateSchema),
    async (req, res, next) => {
      try {
        if (!(await ensureOwnsShop(req, res))) return;
        const resource = await catalog.updateResource(
          paramStr(req.params.shopId),
          paramStr(req.params.resourceId),
          req.body as ResourceUpdateInput,
        );
        if (!resource) {
          res.status(404).json({ error: { code: 'RESOURCE_NOT_FOUND', message: 'Resource not found' } });
          return;
        }
        res.json({ resource });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get('/:shopId/staff', requireAuth, requireRole('owner'), async (req, res, next) => {
    try {
      if (!(await ensureOwnsShop(req, res))) return;
      const staff = await catalog.listStaff(paramStr(req.params.shopId));
      res.json({ staff });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/:shopId/staff',
    requireAuth,
    requireRole('owner'),
    validateBody(staffCreateSchema),
    async (req, res, next) => {
      try {
        if (!(await ensureOwnsShop(req, res))) return;
        const staffMember = await catalog.createStaff(paramStr(req.params.shopId), req.body as StaffCreateInput);
        res.status(201).json({ staff: staffMember });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:shopId/staff/:staffId',
    requireAuth,
    requireRole('owner'),
    validateBody(staffUpdateSchema),
    async (req, res, next) => {
      try {
        if (!(await ensureOwnsShop(req, res))) return;
        const updated = await catalog.updateStaff(
          paramStr(req.params.shopId),
          paramStr(req.params.staffId),
          req.body as StaffUpdateInput,
        );
        if (!updated) {
          res.status(404).json({ error: { code: 'STAFF_NOT_FOUND', message: 'Staff member not found' } });
          return;
        }
        res.json({ staff: updated });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get('/:shopId/services', requireAuth, requireRole('owner'), async (req, res, next) => {
    try {
      if (!(await ensureOwnsShop(req, res))) return;
      const services = await catalog.listServices(paramStr(req.params.shopId));
      res.json({ services });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/:shopId/services',
    requireAuth,
    requireRole('owner'),
    validateBody(serviceCreateSchema),
    async (req, res, next) => {
      try {
        if (!(await ensureOwnsShop(req, res))) return;
        const service = await catalog.createService(
          paramStr(req.params.shopId),
          req.body as ServiceCreateInput,
        );
        res.status(201).json({ service });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:shopId/services/:serviceId',
    requireAuth,
    requireRole('owner'),
    validateBody(serviceUpdateSchema),
    async (req, res, next) => {
      try {
        if (!(await ensureOwnsShop(req, res))) return;
        const service = await catalog.updateService(
          paramStr(req.params.shopId),
          paramStr(req.params.serviceId),
          req.body as ServiceUpdateInput,
        );
        if (!service) {
          res.status(404).json({ error: { code: 'SERVICE_NOT_FOUND', message: 'Service not found' } });
          return;
        }
        res.json({ service });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

