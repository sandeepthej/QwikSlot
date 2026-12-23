# SlotSync — Security Review (Against Spec Section 11)

| Control | Status | Evidence / Notes |
| --- | --- | --- |
| RBAC for `customer`, `staff`, `owner`, `admin` | ✅ Enforced | API `requireRole(...)` (`apps/api/src/middleware/auth.ts`), Next.js `middleware.ts`, and PostgreSQL `FORCE ROW LEVEL SECURITY` on all tables. |
| Strict shop isolation | ✅ Enforced | Scoped RLS policies using recursion-safe `SECURITY DEFINER` helpers (`owns_shop`, `is_shop_member`) + pgTAP tests `00001`–`00007`. |
| `SUPABASE_SERVICE_ROLE_KEY` server-only | ✅ Verified | Automated scan across all 42 files in `apps/web/src` found **0 references**. |
| Server-side zod validation | ✅ Enforced | `validateBody(schema)` on API mutations; shared strict schemas in `@slotsync/shared`. |
| Parameterised queries only | ✅ Enforced | Supabase SDK & SQL RPC parameters only; zero string-interpolated SQL from client input. |
| Rate limiting, headers & CORS | ✅ Enforced | `helmet()`, strict `CORS_ALLOWED_ORIGINS` allow-list, `express-rate-limit` on API and OTP routes. |
| Webhook signature verification | ✅ Enforced | `POST /webhooks/razorpay` validates `x-razorpay-signature` against raw body using `timingSafeEqual` + deduplicates by unique `provider_event_id`. |
| CSV formula-injection defense | ✅ Enforced | `csvEscape()` prefixes leading `= + - @ \t \r` with `'`. |
| Signed manage links | ✅ Enforced | HMAC-SHA256 tokens verified with `timingSafeEqual`; only SHA-256 hashes stored in DB. Local `.env` rotated to a 256-bit random `MANAGE_LINK_SECRET`. |
| Privilege escalation defense | ✅ Enforced | Triggers `profiles_prevent_role_escalation` and `shops_prevent_self_approval` block unauthorized role/status edits even beyond RLS. |
| Immutable audit logs | ✅ Enforced | `audit_log_immutable` trigger forbids `UPDATE`/`DELETE` for application roles. |
| DPDP Act minimum data & consent | ✅ Enforced | Stores minimal customer name & phone; booking wizard requires explicit DPDP privacy consent checkbox before holding a slot. |
| No secrets committed | ✅ Verified | `.env`, `.env.local` gitignored; `.env.example` holds placeholders only. |

### Pre-Production Hardening Actions (Live Deployment)
1. Enable **2FA** on Super Admin Supabase accounts and enforce strong passwords.
2. Keep the rotated 256-bit `MANAGE_LINK_SECRET` and replace `MOCK_OTP_CODE`, test Razorpay keys, and `RESEND_API_KEY` with production secrets stored solely in Render/Railway/Vercel env vaults.
3. Implement SMS/WhatsApp Cloud OTP adapter replacing `MockOtpProvider` before production launch.
4. Add CSRF token protection if moving API auth from Bearer headers to cookie-based sessions.
5. Connect structured JSON logs (`apps/api/src/logger.ts`) to your log sink + error tracking (e.g. Sentry) and alert on `/health` failures or `reconciliation_issues` rows.

