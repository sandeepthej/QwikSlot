import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '@slotsync/shared';
import type { AuthVerifier } from '../lib/supabase.js';

export function createRequireAuth(verifier: AuthVerifier) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const authHeader = req.header('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Missing or invalid authorization header',
        },
        requestId: req.requestId,
      });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Empty bearer token' },
        requestId: req.requestId,
      });
      return;
    }

    try {
      const user = await verifier.verifyToken(token);
      if (!user) {
        res.status(401).json({
          error: { code: 'UNAUTHORIZED', message: 'Invalid or expired session token' },
          requestId: req.requestId,
        });
        return;
      }
      req.user = user;
      next();
    } catch {
      res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Unable to verify authentication token' },
        requestId: req.requestId,
      });
    }
  };
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
        requestId: req.requestId,
      });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: `Role '${req.user.role}' cannot access this resource`,
        },
        requestId: req.requestId,
      });
      return;
    }

    next();
  };
}

