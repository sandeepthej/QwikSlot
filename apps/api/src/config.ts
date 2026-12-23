import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  API_PORT: z.coerce.number().int().positive().default(4000),
  CORS_ALLOWED_ORIGINS: z.string().default('http://localhost:3000'),
  SUPABASE_URL: z.string().url().default('http://127.0.0.1:54321'),
  SUPABASE_ANON_KEY: z.string().default('local-dev-anon-key-not-configured'),
  SUPABASE_SERVICE_ROLE_KEY: z.string().default('local-dev-service-role-key-not-configured'),
  OTP_PROVIDER: z.enum(['mock', 'msg91', 'twilio']).default('mock'),
  MOCK_OTP_CODE: z.string().regex(/^\d{6}$/).default('123456'),
  OTP_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  MSG91_AUTH_KEY: z.string().default(''),
  MSG91_TEMPLATE_ID: z.string().default(''),
  TWILIO_ACCOUNT_SID: z.string().default(''),
  TWILIO_AUTH_TOKEN: z.string().default(''),
  TWILIO_VERIFY_SERVICE_SID: z.string().default(''),
  MANAGE_LINK_SECRET: z.string().min(16).default('dev-only-change-me-to-a-random-32-byte-secret'),
  RAZORPAY_KEY_ID: z.string().default(''),
  RAZORPAY_KEY_SECRET: z.string().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().default('dev-razorpay-webhook-secret'),
  RESEND_API_KEY: z.string().default(''),
  EMAIL_FROM: z.string().default('no-reply@slotsync.local'),
  DATABASE_URL: z.string().default(''),
});

export type AppConfig = ReturnType<typeof loadConfig>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = envSchema.parse(env);
  const allowedOrigins = parsed.CORS_ALLOWED_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    ...parsed,
    allowedOrigins,
    isSupabaseConfigured:
      !parsed.SUPABASE_SERVICE_ROLE_KEY.includes('not-configured') &&
      !parsed.SUPABASE_SERVICE_ROLE_KEY.startsWith('replace-with-'),
  };
}

