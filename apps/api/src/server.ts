import express from 'express';
import { Pool } from 'pg';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { AvailabilityBroadcaster } from './lib/realtime.js';
import { createServiceSupabaseClient, createSupabaseAuthVerifier } from './lib/supabase.js';
import { createLogger } from './logger.js';
import { InMemoryChannel, ResendEmailChannel } from './notifications/adapters.js';
import { NotificationOutbox } from './notifications/outbox.js';
import {
  MockOtpProvider,
  Msg91OtpProvider,
  TwilioVerifyOtpProvider,
  type OtpProvider,
} from './providers/otp.js';
import { LiveRazorpayGateway, TestModeRazorpayGateway } from './providers/razorpay.js';
import { createInMemoryBookingService } from './repositories/bookings.js';
import { createPostgresBookingService } from './repositories/postgresBookings.js';

const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);
const supabase = createServiceSupabaseClient(config);
const authVerifier = createSupabaseAuthVerifier(supabase);

let otpProvider: OtpProvider;
if (config.MSG91_AUTH_KEY && config.MSG91_TEMPLATE_ID) {
  otpProvider = new Msg91OtpProvider(
    config.MSG91_AUTH_KEY,
    config.MSG91_TEMPLATE_ID,
    config.OTP_TTL_SECONDS,
  );
} else if (
  config.TWILIO_ACCOUNT_SID &&
  config.TWILIO_AUTH_TOKEN &&
  config.TWILIO_VERIFY_SERVICE_SID
) {
  otpProvider = new TwilioVerifyOtpProvider(
    config.TWILIO_ACCOUNT_SID,
    config.TWILIO_AUTH_TOKEN,
    config.TWILIO_VERIFY_SERVICE_SID,
    config.OTP_TTL_SECONDS,
  );
} else {
  otpProvider = new MockOtpProvider(config.MOCK_OTP_CODE, config.OTP_TTL_SECONDS);
}

const isLiveRazorpay = Boolean(config.RAZORPAY_KEY_ID && config.RAZORPAY_KEY_SECRET);
const paymentGateway = isLiveRazorpay
  ? new LiveRazorpayGateway(config.RAZORPAY_KEY_ID, config.RAZORPAY_KEY_SECRET)
  : new TestModeRazorpayGateway();

const broadcaster = new AvailabilityBroadcaster();

const isLocalDb =
  config.DATABASE_URL.includes('127.0.0.1') || config.DATABASE_URL.includes('localhost');

const pgPool = config.DATABASE_URL
  ? new Pool({
      connectionString: config.DATABASE_URL,
      max: 10,
      ssl: isLocalDb ? undefined : { rejectUnauthorized: false },
    })
  : null;

const bookingService = pgPool
  ? createPostgresBookingService(pgPool, config.MANAGE_LINK_SECRET, broadcaster)
  : createInMemoryBookingService([], config.MANAGE_LINK_SECRET, broadcaster);

const emailChannel = config.RESEND_API_KEY
  ? new ResendEmailChannel(config.RESEND_API_KEY, config.EMAIL_FROM)
  : new InMemoryChannel('email');

const outbox = new NotificationOutbox([
  emailChannel,
  new InMemoryChannel('in_app'),
  new InMemoryChannel('web_push'),
  new InMemoryChannel('whatsapp_link'),
]);

void express;

const app = createApp({
  config,
  logger,
  supabase,
  authVerifier,
  otpProvider,
  bookingService,
  paymentGateway,
  outbox,
  pgPool,
});

if (!process.env.VERCEL) {
  const server = app.listen(config.API_PORT, () => {
    logger.info('api_started', {
      port: config.API_PORT,
      env: config.NODE_ENV,
      allowedOrigins: config.allowedOrigins,
      supabaseConfigured: config.isSupabaseConfigured,
      bookingStore: pgPool ? 'postgres' : 'in_memory',
      otpProvider: otpProvider.name,
      paymentGateway: isLiveRazorpay ? 'razorpay_live' : 'razorpay_test_mode',
      emailAdapter: config.RESEND_API_KEY ? 'resend' : 'in_memory',
    });
  });

  async function shutdown(signal: string) {
    logger.info('api_shutting_down', { signal });
    server.close(async () => {
      if (pgPool) {
        await pgPool.end().catch(() => {});
      }
      process.exit(0);
    });
  }

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

export default app;
