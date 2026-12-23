import type { NextFunction, Request, Response } from 'express';
import type { Logger } from '../logger.js';

export function createErrorHandler(logger: Logger) {
  return (err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const message =
      err instanceof Error
        ? err.message
        : typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Unexpected server error';
    logger.error('unhandled_error', {
      requestId: req.requestId,
      path: req.originalUrl,
      message,
    });

    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred. Please try again.',
      },
      requestId: req.requestId,
    });
  };
}

