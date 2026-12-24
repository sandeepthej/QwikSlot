import cors from 'cors';
import express, { type Express } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { z } from 'zod';
import {
  APP_NAME,
  ROLE_HOME_PATH,
  otpRequestSchema,
  otpVerifySchema,
  type OtpRequestInput,
  type OtpVerifyInput,
} from '@slotsync/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Pool } from 'pg';
import type { AppConfig } from './config.js';
import { AvailabilityBroadcaster } from './lib/realtime.js';
import type { AuthVerifier } from './lib/supabase.js';
import type { Logger } from './logger.js';
import { createRequireAuth, requireRole } from './middleware/auth.js';
import { createErrorHandler } from './middleware/errorHandler.js';
import { requestContextMiddleware } from './middleware/requestContext.js';
import { validateBody } from './middleware/validate.js';
import { InMemoryChannel } from './notifications/adapters.js';
import { NotificationOutbox } from './notifications/outbox.js';
import type { OtpProvider } from './providers/otp.js';
import { TestModeRazorpayGateway, type PaymentGateway } from './providers/razorpay.js';
import {
  createSupabaseCatalogRepository,
  type CatalogRepository,
} from './repositories/catalog.js';
import {
  createInMemoryBookingService,
  type BookingService,
} from './repositories/bookings.js';
import { createAdminApprovalsRouter } from './routes/adminApprovals.js';
import { createBookingsRouter } from './routes/bookings.js';
import { createCapacityRouter } from './routes/capacity.js';
import { createGrowthRouter, type PlanCode } from './routes/growth.js';
import { createOperationsRouter } from './routes/operations.js';
import { createOwnerCatalogRouter } from './routes/ownerCatalog.js';
import { createPaymentsRouter } from './routes/payments.js';
import { createPublicShopsRouter } from './routes/publicShops.js';

export interface AppDependencies {
  config: AppConfig;
  logger: Logger;
  supabase: SupabaseClient;
  authVerifier: AuthVerifier;
  otpProvider: OtpProvider;
  catalogRepo?: CatalogRepository;
  catalogEnabled?: boolean;
  bookingService?: BookingService;
  paymentGateway?: PaymentGateway;
  outbox?: NotificationOutbox;
  shopPlans?: Map<string, PlanCode>;
  trackedShopIds?: string[];
  pgPool?: Pool | null;
}

export function createApp(deps: AppDependencies): Express {
  const { config, logger, supabase, authVerifier, otpProvider } = deps;
  const catalogEnabled = deps.catalogEnabled ?? config.isSupabaseConfigured;
  const catalogRepo = deps.catalogRepo ?? createSupabaseCatalogRepository(supabase);
  const bookingService =
    deps.bookingService ??
    createInMemoryBookingService([], config.MANAGE_LINK_SECRET, new AvailabilityBroadcaster());
  const paymentGateway = deps.paymentGateway ?? new TestModeRazorpayGateway();
  const outbox =
    deps.outbox ??
    new NotificationOutbox([
      new InMemoryChannel('email'),
      new InMemoryChannel('in_app'),
      new InMemoryChannel('web_push'),
      new InMemoryChannel('whatsapp_link'),
    ]);
  const app = express();

  const invokeHelmet =
    (helmet as unknown as { default?: () => express.RequestHandler }).default ??
    (helmet as unknown as () => express.RequestHandler);

  app.disable('x-powered-by');
  app.use(invokeHelmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || config.allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    }),
  );

  // Capture raw body for future Razorpay webhook signature verification (Phase 5).
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    }),
  );

  app.use(requestContextMiddleware(logger));

  const invokeRateLimit =
    (
      rateLimit as unknown as {
        default?: (opts: Record<string, unknown>) => express.RequestHandler;
      }
    ).default ??
    (rateLimit as unknown as (opts: Record<string, unknown>) => express.RequestHandler);

  const apiLimiter = invokeRateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  });

  const otpLimiter = invokeRateLimit({
    windowMs: 60_000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many OTP requests. Please wait a minute and try again.',
      },
    },
  });

  const requireAuth = createRequireAuth(authVerifier);

  // --- Health check (Section 11) ---
  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'slotsync-api',
      appName: APP_NAME,
      env: config.NODE_ENV,
      supabaseConfigured: config.isSupabaseConfigured,
      timestamp: new Date().toISOString(),
    });
  });

  // --- Pluggable OTP routes ---
  app.post(
    '/api/v1/auth/otp/request',
    otpLimiter,
    validateBody(otpRequestSchema),
    async (req, res, next) => {
      try {
        const body = req.body as OtpRequestInput;
        const result = await otpProvider.sendOtp(body.phone);
        res.json({
          phone: body.phone,
          sent: result.sent,
          expiresAt: result.expiresAt,
          provider: result.provider,
          ...(config.NODE_ENV !== 'production' && otpProvider.name === 'mock'
            ? { devHint: `Use mock OTP ${config.MOCK_OTP_CODE}` }
            : {}),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  app.post(
    '/api/v1/auth/otp/verify',
    otpLimiter,
    validateBody(otpVerifySchema),
    async (req, res, next) => {
      try {
        const body = req.body as OtpVerifyInput;
        const verification = await otpProvider.verifyOtp(body.phone, body.code);
        if (!verification.valid) {
          const messageByReason: Record<string, string> = {
            NOT_FOUND:
              'No active code found for this number. Please tap "Resend code" to request a new one.',
            EXPIRED: 'This verification code has expired. Please tap "Resend code" for a new one.',
            INVALID_CODE: 'Incorrect verification code. Please check the 6 digits and try again.',
          };
          res.status(401).json({
            error: {
              code: `OTP_${verification.reason ?? 'INVALID_CODE'}`,
              message:
                messageByReason[verification.reason ?? 'INVALID_CODE'] ??
                'The verification code is invalid or expired.',
            },
            requestId: req.requestId,
          });
          return;
        }

        let tokenHash: string | null = null;
        let resolvedName: string | null = body.fullName ?? null;

        if (config.isSupabaseConfigured) {
          const phoneDigits = body.phone.replace(/\D/g, '');
          const { data: existingProfile, error: profileErr } = await supabase
            .from('profiles')
            .select('id, role, full_name')
            .eq('phone', body.phone)
            .maybeSingle();

          if (profileErr) {
            throw profileErr;
          }

          if (existingProfile && existingProfile.role !== 'customer') {
            res.status(403).json({
              error: {
                code: 'TEAM_ACCOUNT_USE_PASSWORD',
                message:
                  'Please use the Owner / Staff / Admin email and password tab for this account.',
              },
              requestId: req.requestId,
            });
            return;
          }

          let authEmail: string | null = null;
          let userId: string | null = existingProfile?.id ?? null;

          if (userId) {
            const { data: userRes, error: userErr } = await supabase.auth.admin.getUserById(userId);
            if (userErr) {
              throw userErr;
            }
            authEmail = userRes.user?.email ?? null;
            if (!resolvedName && existingProfile?.full_name) {
              resolvedName = existingProfile.full_name;
            }
            if (body.fullName && !existingProfile?.full_name) {
              await supabase
                .from('profiles')
                .update({ full_name: body.fullName })
                .eq('id', userId);
            }
          } else {
            const syntheticEmail = `otp.${phoneDigits}@slotsync.local`;
            const { data: created, error: createErr } = await supabase.auth.admin.createUser({
              email: syntheticEmail,
              email_confirm: true,
              phone: body.phone,
              phone_confirm: true,
              user_metadata: {
                full_name: body.fullName ?? 'Customer',
                phone: body.phone,
              },
            });

            if (createErr && !createErr.message.toLowerCase().includes('already')) {
              throw createErr;
            }

            userId = created?.user?.id ?? null;
            authEmail = created?.user?.email ?? syntheticEmail;

            if (userId) {
              await supabase
                .from('profiles')
                .update({
                  phone: body.phone,
                  ...(body.fullName ? { full_name: body.fullName } : {}),
                })
                .eq('id', userId);
            }
          }

          if (authEmail) {
            const { data: linkData, error: linkErr } = await supabase.auth.admin.generateLink({
              type: 'magiclink',
              email: authEmail,
            });
            if (linkErr) {
              throw linkErr;
            }
            tokenHash = linkData.properties?.hashed_token ?? null;
          }
        }

        res.json({
          verified: true,
          phone: body.phone,
          fullName: resolvedName,
          redirectTo: ROLE_HOME_PATH.customer,
          ...(tokenHash ? { tokenHash } : {}),
          note: tokenHash
            ? 'OTP verified. Signing you in...'
            : config.isSupabaseConfigured
              ? 'OTP verified; ready for session issuance.'
              : 'Supabase service key not configured locally; OTP verification succeeded via mock provider.',
        });
      } catch (err) {
        next(err);
      }
    },
  );

  // --- Shop Owner self-signup (never grants admin role; shops still start pending review) ---
  const ownerSignupSchema = z.object({
    fullName: z.string().trim().min(2, 'Enter your full name').max(120),
    email: z.string().trim().email('Enter a valid email address'),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  });

  app.post(
    '/api/v1/auth/owner/signup',
    otpLimiter,
    validateBody(ownerSignupSchema),
    async (req, res, next) => {
      try {
        if (!config.isSupabaseConfigured) {
          res.status(503).json({
            error: {
              code: 'DB_NOT_CONFIGURED',
              message: 'Supabase is not configured yet. Please check server environment settings.',
            },
            requestId: req.requestId,
          });
          return;
        }

        const body = req.body as z.infer<typeof ownerSignupSchema>;
        const { data: created, error: createErr } = await supabase.auth.admin.createUser({
          email: body.email.toLowerCase(),
          password: body.password,
          email_confirm: true,
          user_metadata: { full_name: body.fullName },
        });

        if (createErr) {
          const isDup = createErr.message.toLowerCase().includes('already');
          res.status(isDup ? 409 : 400).json({
            error: {
              code: isDup ? 'EMAIL_EXISTS' : 'SIGNUP_FAILED',
              message: isDup
                ? 'An account with this email already exists. Please sign in instead.'
                : createErr.message,
            },
            requestId: req.requestId,
          });
          return;
        }

        if (created.user?.id) {
          const { error: roleErr } = await supabase
            .from('profiles')
            .update({ role: 'owner', full_name: body.fullName })
            .eq('id', created.user.id);
          if (roleErr) {
            throw roleErr;
          }
        }

        res.status(201).json({
          created: true,
          email: body.email.toLowerCase(),
          role: 'owner',
          redirectTo: '/dashboard/onboarding',
        });
      } catch (err) {
        next(err);
      }
    },
  );

  // --- Customer email/password self-signup (strictly 'customer' role only) ---
  const customerSignupSchema = z.object({
    fullName: z.string().trim().max(120).optional(),
    email: z.string().trim().email('Enter a valid email address'),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  });

  app.post(
    '/api/v1/auth/customer/signup',
    otpLimiter,
    validateBody(customerSignupSchema),
    async (req, res, next) => {
      try {
        if (!config.isSupabaseConfigured) {
          res.status(503).json({
            error: {
              code: 'DB_NOT_CONFIGURED',
              message: 'Supabase is not configured yet.',
            },
            requestId: req.requestId,
          });
          return;
        }

        const body = req.body as z.infer<typeof customerSignupSchema>;
        const cleanName = body.fullName?.trim() || 'Customer';
        const { data: created, error: createErr } = await supabase.auth.admin.createUser({
          email: body.email.toLowerCase(),
          password: body.password,
          email_confirm: true,
          user_metadata: { full_name: cleanName },
        });

        if (createErr) {
          const isDup = createErr.message.toLowerCase().includes('already');
          res.status(isDup ? 409 : 400).json({
            error: {
              code: isDup ? 'EMAIL_EXISTS' : 'SIGNUP_FAILED',
              message: isDup
                ? 'An account with this email already exists. Please sign in instead.'
                : createErr.message,
            },
            requestId: req.requestId,
          });
          return;
        }

        if (created.user?.id) {
          await supabase
            .from('profiles')
            .update({ role: 'customer', full_name: cleanName })
            .eq('id', created.user.id);
        }

        res.status(201).json({
          created: true,
          email: body.email.toLowerCase(),
          role: 'customer',
          redirectTo: ROLE_HOME_PATH.customer,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  // --- Authenticated profile route ---
  app.get('/api/v1/me', apiLimiter, requireAuth, (req, res) => {
    const user = req.user!;
    res.json({
      user,
      homePath: ROLE_HOME_PATH[user.role],
    });
  });

  // --- Phase 1 public shop catalog ---
  app.use('/api/v1/shops/public', apiLimiter, createPublicShopsRouter(catalogRepo, catalogEnabled));

  // --- Phase 1 owner onboarding & catalog ---
  app.use(
    '/api/v1/owner/shops',
    apiLimiter,
    createOwnerCatalogRouter(catalogRepo, catalogEnabled, requireAuth),
  );

  // --- Phase 1 admin approval queue ---
  app.use(
    '/api/v1/admin/shops',
    apiLimiter,
    createAdminApprovalsRouter(catalogRepo, catalogEnabled, requireAuth),
  );

  // --- Phase 6 analytics, CSV reports, plans/feature flags & support tickets ---
  app.use(
    '/api/v1',
    apiLimiter,
    createGrowthRouter({
      bookingService,
      requireAuth,
      shopPlans: deps.shopPlans,
      trackedShopIds: deps.trackedShopIds,
      pgPool: deps.pgPool,
    }),
  );

  // --- Phase 5 payments, idempotent Razorpay webhooks, PDF receipts & payouts ---
  app.use(
    createPaymentsRouter({
      bookingService,
      gateway: paymentGateway,
      outbox,
      webhookSecret: config.RAZORPAY_WEBHOOK_SECRET,
      razorpayKeyId: config.RAZORPAY_KEY_ID,
      razorpayKeySecret: config.RAZORPAY_KEY_SECRET,
      requireAuth,
      pgPool: deps.pgPool,
    }),
  );

  // --- Phase 4 dynamic capacity rules, quick control & smart release ---
  app.use(
    '/api/v1/owner/shops',
    apiLimiter,
    createCapacityRouter({ bookingService, requireAuth }),
  );

  // --- Phase 3 owner live operations (board, blocks, walk-ins, queue, extend/overrun) ---
  app.use(
    '/api/v1/owner/shops',
    apiLimiter,
    createOperationsRouter({ bookingService, requireAuth }),
  );

  // --- Phase 2 discovery, slots, booking holds, manage links & owner bookings ---
  app.use(
    '/api/v1',
    apiLimiter,
    createBookingsRouter({
      bookingService,
      supabase,
      isSupabaseConfigured: config.isSupabaseConfigured,
      requireAuth,
    }),
  );

  // --- Admin-only platform overview shell ---
  app.get(
    '/api/v1/admin/overview',
    apiLimiter,
    requireAuth,
    requireRole('admin'),
    async (_req, res, next) => {
      try {
        if (!config.isSupabaseConfigured) {
          res.json({
            totals: { shops: 0, pending: 0, approved: 0, profiles: 0 },
          });
          return;
        }

        const [{ count: totalShops }, { count: pendingShops }, { count: approvedShops }, { count: totalProfiles }] =
          await Promise.all([
            supabase.from('shops').select('*', { count: 'exact', head: true }),
            supabase.from('shops').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
            supabase.from('shops').select('*', { count: 'exact', head: true }).eq('status', 'approved'),
            supabase.from('profiles').select('*', { count: 'exact', head: true }),
          ]);

        res.json({
          totals: {
            shops: totalShops ?? 0,
            pending: pendingShops ?? 0,
            approved: approvedShops ?? 0,
            profiles: totalProfiles ?? 0,
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  app.use((req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: `Route ${req.method} ${req.path} not found`,
      },
      requestId: req.requestId,
    });
  });

  app.use(createErrorHandler(logger));

  return app;
}
