# SlotSync

Multi-tenant appointment and live queue platform for barber shops and salons in India — designed so boutiques and other appointment businesses work through configuration, not rewrites.

## Monorepo Layout

```text
apps/
  web/                  # Next.js (App Router), Tailwind CSS, PWA shell, role portals (26 routes)
  api/                  # Express + TypeScript (strict), zod, RBAC, engine, webhooks, outbox
packages/
  shared/               # Zod schemas, INR/paise helpers, constants, full en/te/hi i18n
  scheduling-engine/    # Pure TypeScript scheduling engine (zero I/O, 1.94 ms p95)
supabase/
  config.toml           # Local Supabase stack config
  migrations/           # Ordered SQL migrations 00001..00011 (source of truth)
  seed.sql              # 3 approved demo shops + 1 pending boutique (fitting_room)
  tests/                # 7 pgTAP test suites (00001..00007)
scripts/
  load-test.mjs         # p50/p95/p99 slot-search & 30-day benchmark
docs/
  API_REFERENCE.md      # Complete REST endpoint reference
  TEST_REPORT.md        # Automated tests & load benchmark results
  SECURITY_REVIEW.md    # Section 11 security checklist
  BACKUP_AND_RESTORE.md # Daily backup & restore runbook
  OWNER_GUIDE.md        # Shop owner counter guide
  ADMIN_GUIDE.md        # Super Admin governance guide
e2e/                    # Playwright smoke tests
vercel.json             # Web deployment config
render.yaml             # Render API deployment config
railway.json            # Railway API deployment config
DECISIONS.md            # Logged architectural decisions (entries 1..41)
.env.example            # Documented environment variables (zero secrets)
```

## Quick Start (Local Development)

```bash
pnpm install
cp .env.example .env
cp .env.example apps/web/.env.local
pnpm dlx supabase start        # requires Docker Desktop running
pnpm local:start               # or `pnpm dev` if Supabase is already running
```

- Web app: `http://localhost:3000`
- API service: `http://localhost:4000/health`
- Supabase Studio: `http://127.0.0.1:54323`

## Seeded Local Accounts

| Role | Email | Password | Route |
| --- | --- | --- | --- |
| Super Admin | `admin@slotsync.local` | `AdminPass123!` | `/admin` |
| Owner 1 (`classic-cuts-hyd`) | `owner1@slotsync.local` | `OwnerPass123!` | `/dashboard` |
| Owner 2 (`glow-salon-hyd`, `velvet-boutique-hyd`) | `owner2@slotsync.local` | `OwnerPass123!` | `/dashboard` |
| Owner 3 (`quick-trim-express`) | `owner3@slotsync.local` | `OwnerPass123!` | `/dashboard` |
| Staff 1 | `staff1@slotsync.local` | `StaffPass123!` | `/dashboard` |
| Customer 1 (`+919876543210`) | `customer1@slotsync.local` | `CustomerPass123!` | `/account` |

Development mock OTP code: **`123456`**.

## Verification Commands

```bash
pnpm build                  # Build all 4 workspaces (26 Next.js routes)
pnpm typecheck              # Strict TypeScript check
pnpm lint                   # ESLint & TS checks
pnpm test                   # Vitest unit & integration suites (38/38)
node scripts/load-test.mjs  # p50/p95/p99 slot-search benchmark
pnpm dlx supabase test db   # Run 7 pgTAP suites (requires Docker Desktop)
pnpm test:e2e               # Playwright smoke specs
```

## Backup & Restore & Deployment

- Backup/restore procedure: [docs/BACKUP_AND_RESTORE.md](./docs/BACKUP_AND_RESTORE.md)
- Security checklist: [docs/SECURITY_REVIEW.md](./docs/SECURITY_REVIEW.md)
- Deploy web to **Vercel** (`vercel.json`), API to **Render** (`render.yaml`) or **Railway** (`railway.json`), and DB to **Supabase Cloud** (`supabase db push`).

## Build Status — All 8 Phases Implemented (0–7)

- ✅ Phase 0 — Foundation
- ✅ Phase 1 — Shops & catalog
- ✅ Phase 2 — Engine & booking core (test-first, 50-parallel concurrency proof)
- ✅ Phase 3 — Owner operations (derived board, safe blocks, walk-in queue, overrun resolver)
- ✅ Phase 4 — Dynamic capacity (quick stepper, idempotent smart release)
- ✅ Phase 5 — Payments & notifications (idempotent webhooks, auto-refund, PDF receipts, en/te/hi outbox)
- ✅ Phase 6 — Platform growth (analytics, Pro feature gating, CSV reports, complaints, full en/te/hi i18n, PWA)
- ✅ Phase 7 — Hardening & final deliverables (load test, security audit, backup/restore, API/owner/admin docs, deploy configs)

See [docs/TEST_REPORT.md](./docs/TEST_REPORT.md) for measured results and the remaining live-infrastructure checklist (starting Docker for pgTAP, wiring live `pg` transactional repository in `server.ts`, and staging deploy).
