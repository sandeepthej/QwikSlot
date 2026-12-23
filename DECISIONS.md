# Architecture & Implementation Decisions

Non-obvious choices made while following the SlotSync specification defaults (Section 1).

## Phase 0 — Foundation

1. **Monorepo root location**: Initialized directly inside the workspace root (`c:\Users\sande\Desktop\PROJECT X`) following the exact `apps/web`, `apps/api`, `packages/shared`, `packages/scheduling-engine`, `supabase/`, `e2e/` layout.
2. **Package manager**: Enabled `pnpm@12.30.1` via Node Corepack so strict workspace dependency isolation matches Section 2.
3. **Database helper functions for RLS recursion safety**:
   - Added `SECURITY DEFINER` helpers with locked `search_path = ''`: `current_user_role()`, `is_admin()`, `owns_shop(uuid)`, `is_shop_member(uuid)`, and `current_shop_status(uuid)` to prevent infinite recursion when RLS policies inspect `shops` or `profiles`.
   - Added `profiles_prevent_role_escalation` trigger blocking authenticated non-admins from changing their own `role` column.
   - Added `audit_log_immutable` trigger forbidding `UPDATE`/`DELETE` on `audit_log` for all roles.
4. **Minimal Phase 0 `shops` table**: Included `shops` and `shop_members` in Phase 0 migrations (with `location geography(Point, 4326)`, `organization_id`, and `status`) specifically so the Phase 0 pgTAP acceptance test proves real cross-shop isolation before Phase 1 expands the full catalog schema.
5. **PostGIS extension schema**: Referenced `extensions.geography(Point, 4326)` and `extensions.ST_SetSRID` / `extensions.crypt` matching Supabase's default `extensions` schema placement.
6. **OTP provider boundary**: Implemented `OtpProvider` interface and `MockOtpProvider` (dev-only fixed code `123456` from `MOCK_OTP_CODE`) in `apps/api`. SMS/WhatsApp providers plug into this same interface without touching routes or business logic.
7. **Design system tokens**: Implemented semantic CSS variables with a calm neutral slate-green base, one deep emerald-teal accent (`#0f766e` light / `#2dd4bf` dark), and distinct derived resource state colors (`available`, `booked`, `occupied`, `blocked`, `maintenance`) supporting light/dark mode and 44px minimum tap targets.
8. **i18n foundation**: Typed translation dictionary in `@slotsync/shared` with English (`en`) complete and Telugu (`te`) & Hindi (`hi`) dictionaries keeping key parity (tested in Vitest). Full UI string coverage completes in Phase 6.
9. **Web-side route guarding**: Next.js middleware verifies Supabase session + `profiles.role` on `/account`, `/dashboard`, and `/admin`. If Supabase env keys are not yet configured locally, protected routes safely redirect to `/login?setup=supabase` instead of crashing or leaking access.
10. **Generic resource terminology**: Kept `@slotsync/scheduling-engine` types generic (`SchedulableResource` with `resourceTypeId`) — zero hardcoded `"chair"` references in engine or policy logic.
11. **Environment note on local Docker / Supabase**: Docker Desktop CLI (`29.7.2`) is installed on this host, and Supabase CLI is not pre-installed globally. Running `supabase start` and `supabase test db` requires starting Docker Desktop and running `pnpm dlx supabase` (or installing the Supabase CLI).
12. **Offline-safe typography**: Replaced `next/font/google` (`Inter` remote fetch) with an `Inter`-first system sans stack in `tailwind.config.ts` so production builds succeed deterministically in offline/sandboxed CI environments and load with zero render-blocking font requests on 4G.
13. **ESLint config for pnpm strict isolation**: Used `apps/web/.eslintrc.json` extending `next/core-web-vitals` and `next/typescript` to avoid unhoisted `@eslint/eslintrc` imports under pnpm 12 strict `node_modules`.



## Phase 1 — Shops and Catalog

14. **Full seed data (Section 11 + Approval Queue demo)**: Seeded 3 approved demo shops (`classic-cuts-hyd` 4-chair barber, `glow-salon-hyd` 2-chair salon, `quick-trim-express` 1-chair express) plus 1 pending boutique (`velvet-boutique-hyd` using `fitting_room` resource type) so the Admin Approval Queue is populated immediately and demonstrates non-salon configuration via data only.
15. **Integer paise & half-open `tstzrange`**: All service prices and overrides use integer paise (`price_paise`), formatted to INR via `formatInrFromPaise()`. All closures and staff time-off spans use half-open `tstzrange` `[start, end)`.
16. **Belt-and-suspenders approval guard**: Added both RLS policy checks and a `BEFORE UPDATE` trigger (`shops_prevent_self_approval`) preventing non-admin users from altering `shops.status`.
17. **Repository seam for API tests**: Abstracted Phase 1 DB operations behind `CatalogRepository` in `apps/api/src/repositories/catalog.ts` so the full onboarding → approval → catalog → public visibility lifecycle is verified in Vitest without requiring a running Docker daemon.
18. **Phase 0/1 pgTAP execution note**: Docker Desktop daemon was not running when Phase 1 began; both `00001_rls_isolation_test.sql` and `00002_phase1_catalog_test.sql` are authored and ready to run via `pnpm dlx supabase test db` as soon as Docker Desktop is started.

## Phase 2 — Engine and Booking Core

19. **Scheduling engine built strictly test-first**: All 8 table-driven scenarios, the deterministic randomized property test, and the 30-day / 10-resource (< 300 ms) benchmark were authored in `packages/scheduling-engine/src/engine.test.ts` before `src/engine.ts` was written.
20. **Pure IANA timezone math**: Implemented `localToUtcMs` and `getTimeZoneOffsetMinutes` using cached `Intl.DateTimeFormat` instances with zero external timezone library dependency.
21. **Hard DB exclusion constraint**: Added `allocations_no_overlap EXCLUDE USING gist (resource_id WITH =, during WITH &&) WHERE (active = true)` plus `release_expired_holds()` and PostGIS `find_nearby_approved_shops()` RPC.
22. **Signed no-login manage links**: Booking manage URLs use HMAC-SHA256 opaque tokens (`nonce.signature`), verified in constant time with `timingSafeEqual`; only SHA-256 hashes are persisted in `bookings.manage_token_hash`.
23. **50-parallel-request concurrency verification**: `apps/api/src/concurrency.test.ts` proves exact `1 × 201` + `49 × 409 SLOT_TAKEN` under both identical-service and competing-different-service bursts using a per-shop serialized advisory lock seam and overlap exclusion check.

## Phase 3 — Owner Operations

24. **Derived live resource status (Section 3 Rule 6)**: `public.resource_live_status` and `getLiveResourceBoard()` compute `available | booked | occupied | blocked | maintenance` directly from `resource_blocks` and active `allocations` at query time — no mutable status column is stored on `resources`.
25. **Safe blocking with conflict refusal (Section 3 Rule 3)**: Both `public.create_resource_block_safe()` and the API return `409 BLOCK_CONFLICT` with the exact list of overlapping bookings; blocks never cancel bookings silently.
26. **3-step Overrun Resolver (Section 6)**: Extending an in-service booking attempts (1) auto-reassigning an `'any'`-staff conflicting booking to another free staff/resource at the same time, (2) shifting it later by the minimum gap needed, or (3) returning `409 OVERRUN_DECISION_REQUIRED` for manual owner choice — never cancelling automatically.
27. **Content-free availability broadcasts (Section 10)**: `AvailabilityBroadcaster` emits only `{ shopId, shopSlug, date }` (zero customer PII) whenever blocks, walk-ins, completions, or extensions commit.

## Phase 4 — Dynamic Capacity

28. **Release horizon (`releasedFromIso`)**: Added `releasedFromIso` to `CapacityRule` in `@slotsync/scheduling-engine` and `released_from` to `public.capacity_rules` so released capacity opens **only** for slots starting at least `min_notice_for_release_minutes` ahead, protecting imminent walk-in arrivals.
29. **Idempotent smart release**: Both `public.run_smart_capacity_release(p_now)` and the API service job only update effective counts when values actually change (`changedRules = 0` on repeated runs) and never touch existing allocations.

## Phase 5 — Payments and Notifications

30. **Strict webhook security & idempotency**: `POST /webhooks/razorpay` verifies `x-razorpay-signature` against `req.rawBody` using `timingSafeEqual` and deduplicates by unique `provider_event_id` (enforced in PostgreSQL and API layer).
31. **Auto-refund on late payment after hold expiry**: If a `payment.captured` webhook arrives after the hold expired and the booking cannot be confirmed, `PaymentGateway.issueRefund()` executes automatically, records the refund row, and queues a `refund_issued` notification.
32. **Pure-TS PDF receipt generator**: Built a lightweight self-contained `%PDF-1.4` receipt builder in `apps/api/src/lib/pdfReceipt.ts` (zero native binary dependencies) supporting optional GSTIN fields.
33. **Notification outbox & channels**: All events route through one `NotificationChannel` interface with exponential backoff retries (`2^(n-1)` min) and `en`/`te`/`hi` templates plus click-to-chat WhatsApp links (`https://wa.me/...`). Reminders are scheduled at 24h and 2h before `startsAt`.

## Phase 6 — Platform Growth

34. **Complete `en`/`te`/`hi` localization**: Completed every nested key in Telugu (`te`) and Hindi (`hi`) inside `packages/shared/src/i18n.ts` with a strict deep-key parity test ensuring zero empty or untranslated English strings.
35. **Plan & feature flag gating**: Seeded `free` (`₹0`) and `pro` (`₹999/mo`) plans and `feature_flags`. Pro-only endpoints (e.g. CSV export) enforce `403 FEATURE_NOT_IN_PLAN` server-side.
36. **CSV formula-injection safety**: `csvEscape()` prefixes cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a leading apostrophe to prevent spreadsheet execution attacks.
37. **PWA offline shell**: Added `manifest.webmanifest` and `sw.js` caching `/b/*` manage-booking routes for offline viewing.

## Phase 7 — Hardening & Final Deliverables

38. **Measured performance**: Scheduling engine load test (`scripts/load-test.mjs`) verified single-day p95 at **1.94 ms** (target `< 500 ms`) and 30-day / 10-resource p95 at **28.35 ms** (target `< 300 ms`).
39. **Bundle secret scan**: Verified zero occurrences of `SUPABASE_SERVICE_ROLE_KEY` or `service_role` across all 42 files in `apps/web/src`.
40. **Deploy targets**: Added `vercel.json` (Next.js web app), `render.yaml`, and `railway.json` (Express API service) with `/health` check wiring and zero committed secrets.
41. **Documentation suite**: Delivered `docs/TEST_REPORT.md`, `docs/SECURITY_REVIEW.md`, `docs/BACKUP_AND_RESTORE.md`, `docs/API_REFERENCE.md`, `docs/OWNER_GUIDE.md`, and `docs/ADMIN_GUIDE.md`.

## Post-Phase-7 — Live Postgres Adapter & Dashboard Form Wiring

42. **Direct `pg` transactional repository**: Added `apps/api/src/repositories/postgresBookings.ts` using `pg.Pool` transactions (`BEGIN` → `pg_advisory_xact_lock(hashtext(shop_id))` → `release_expired_holds` → fresh engine check → insert → GiST `23P01` fallback to `409 SLOT_TAKEN` → `COMMIT`). `server.ts` selects Postgres automatically whenever `DATABASE_URL` is set, and logs `bookingStore: "postgres" | "in_memory"`.
43. **Live dashboard & admin API wiring**: Wired `/dashboard/live` (quick capacity stepper), `/dashboard/capacity` (rule CRUD + smart release trigger), `/dashboard/queue` (service-selected walk-in form), `/dashboard/calendar` (bookings grouped by staff/resource), `/dashboard/reports` (Pro CSV download), and `/admin/{analytics,reconciliation,support,plans}` directly to their authenticated API endpoints.

## Live Supabase Cloud Connection (`ap-south-1` Mumbai)

44. **PostGIS schema on Supabase Cloud**: `btree_gist` and `postgis` install into `public` on Supabase Cloud while `pgcrypto` installs into `extensions`. Updated `00002`, `00006`, and `seed.sql` accordingly.
45. **Explicit `service_role` grants on recreated views**: On newer Supabase Cloud projects using `sb_secret_...` keys, recreating views requires explicit `grant select on public.public_approved_* to anon, authenticated, service_role`. Applied live and updated `00004_phase1_catalog_schema.sql`.
46. **Live end-to-end verification passed**: All 11 migrations + `seed.sql` applied; PostGIS nearby RPC, `allocations_no_overlap` GiST constraint, pending-shop `404` isolation, SSR `/s/classic-cuts-hyd`, and live scheduling engine slot search (`46` slots, `₹400`, `40 min`) all verified against live Supabase Mumbai PostgreSQL.

## Post-Connection Production Persistence & Hardening

47. **Postgres-backed payments & growth routers**: Updated `apps/api/src/routes/payments.ts` and `apps/api/src/routes/growth.ts` to accept an optional `pgPool?: Pool | null` and persist/query `payments`, `refunds`, `webhook_events` (deduplicated via unique constraint `23505`), `notifications`, `reconciliation_issues`, `plans`, `subscriptions`, `feature_flags`, `complaints`, and `admin/analytics` directly in Supabase PostgreSQL. In-memory fallbacks remain active when `pgPool` is omitted so unit tests stay fast and DB-independent.
48. **Rotated `MANAGE_LINK_SECRET`**: Replaced the dev placeholder in `.env` with a 64-hex-character (256-bit) cryptographically random secret.
49. **Real email channel adapter (`ResendEmailChannel`)**: Added `ResendEmailChannel` in `apps/api/src/notifications/adapters.ts` implementing `NotificationChannel`, configured via `RESEND_API_KEY` and `EMAIL_FROM` in `apps/api/src/config.ts`. `server.ts` selects `ResendEmailChannel` automatically when `RESEND_API_KEY` is present (falling back to `InMemoryChannel` otherwise) and logs `emailAdapter: "resend" | "in_memory"`.
50. **Role-first landing flow & Migration 12 (`00012_api_role_grants.sql`)**: Updated `/` to show the 3 clear sign-in cards (**Customer Sign In**, **Shop Owner**, **Admin Console**) first and moved nearby shops + GPS location search into `/account` alongside real bookings. Added `POST /api/v1/auth/owner/signup` (owner role only) and auto-session detection in `SiteHeader`. Added and applied `00012_api_role_grants.sql` on Supabase Cloud Mumbai so `authenticated` browser sessions can read/write through RLS (33/33 public tables verified RLS-enabled; `_slotsync_migrations` locked from `anon`/`authenticated`).
