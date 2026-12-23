import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import type { AuthenticatedUser, AuthVerifier } from './lib/supabase.js';
import { createLogger } from './logger.js';
import { MockOtpProvider } from './providers/otp.js';

const TOKENS: Record<string, AuthenticatedUser> = {
  'token-customer': {
    id: '00000000-0000-4000-8000-000000000005',
    email: 'customer1@slotsync.local',
    phone: '+919876543210',
    role: 'customer',
    fullName: 'Aarav Sharma',
  },
  'token-owner': {
    id: '00000000-0000-4000-8000-000000000002',
    email: 'owner1@slotsync.local',
    phone: '+919000000002',
    role: 'owner',
    fullName: 'Ravi Kumar',
  },
  'token-staff': {
    id: '00000000-0000-4000-8000-000000000004',
    email: 'staff1@slotsync.local',
    phone: '+919000000004',
    role: 'staff',
    fullName: 'Vikram Singh',
  },
  'token-admin': {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'admin@slotsync.local',
    phone: '+919000000001',
    role: 'admin',
    fullName: 'Platform Admin',
  },
};

function makeTestApp() {
  const config = loadConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'error',
    MOCK_OTP_CODE: '123456',
    OTP_TTL_SECONDS: '300',
    SUPABASE_SERVICE_ROLE_KEY: 'local-dev-service-role-key-not-configured',
  });
  const authVerifier: AuthVerifier = {
    async verifyToken(token) {
      return TOKENS[token] ?? null;
    },
  };
  return createApp({
    config,
    logger: createLogger('error'),
    supabase: {} as SupabaseClient,
    authVerifier,
    otpProvider: new MockOtpProvider('123456', 300),
  });
}

describe('SlotSync API (Phase 0)', () => {
  it('returns healthy status with request id header', async () => {
    const app = makeTestApp();
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('slotsync-api');
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('rejects unauthenticated requests to protected routes', async () => {
    const app = makeTestApp();
    const res = await request(app).get('/api/v1/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('enforces RBAC between customer, owner, staff, and admin', async () => {
    const app = makeTestApp();

    // Customer cannot access owner or admin routes.
    expect(
      (await request(app).get('/api/v1/owner/shops').set('Authorization', 'Bearer token-customer'))
        .status,
    ).toBe(403);
    expect(
      (await request(app).get('/api/v1/admin/overview').set('Authorization', 'Bearer token-customer'))
        .status,
    ).toBe(403);

    // Owner and staff can access owner route, NOT admin route.
    expect(
      (await request(app).get('/api/v1/owner/shops').set('Authorization', 'Bearer token-owner'))
        .status,
    ).toBe(200);
    expect(
      (await request(app).get('/api/v1/owner/shops').set('Authorization', 'Bearer token-staff'))
        .status,
    ).toBe(200);
    expect(
      (await request(app).get('/api/v1/admin/overview').set('Authorization', 'Bearer token-owner'))
        .status,
    ).toBe(403);

    // Admin can access admin overview, NOT owner operational route.
    expect(
      (await request(app).get('/api/v1/admin/overview').set('Authorization', 'Bearer token-admin'))
        .status,
    ).toBe(200);
    expect(
      (await request(app).get('/api/v1/owner/shops').set('Authorization', 'Bearer token-admin'))
        .status,
    ).toBe(403);
  });

  it('validates OTP request and completes mock OTP flow', async () => {
    const app = makeTestApp();

    const bad = await request(app).post('/api/v1/auth/otp/request').send({ phone: '12345' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');

    const sent = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ phone: '98765 43210' });
    expect(sent.status).toBe(200);
    expect(sent.body.phone).toBe('+919876543210');

    const wrong = await request(app)
      .post('/api/v1/auth/otp/verify')
      .send({ phone: '9876543210', code: '000000' });
    expect(wrong.status).toBe(401);

    const ok = await request(app)
      .post('/api/v1/auth/otp/verify')
      .send({ phone: '9876543210', code: '123456', fullName: 'Aarav' });
    expect(ok.status).toBe(200);
    expect(ok.body.verified).toBe(true);
    expect(ok.body.redirectTo).toBe('/account');
  });
});

