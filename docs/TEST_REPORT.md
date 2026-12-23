# SlotSync — Test & Load Benchmark Report

**Date:** 2026-12-21  
**Scope:** Phases 0–7 (monorepo build, strict TypeScript, ESLint, Vitest suites, scheduling engine load test, secret leak scan).

## 1. Automated Verification Summary

| Check | Command | Result |
| --- | --- | --- |
| Production build | `pnpm build` | ✅ PASS (`shared`, `scheduling-engine`, `api`, `web` **26/26** routes) |
| Strict typecheck | `pnpm typecheck` | ✅ PASS (zero errors across all 4 workspaces) |
| Lint | `pnpm lint` | ✅ PASS (`No ESLint warnings or errors`) |
| Unit & integration tests | `pnpm test` | ✅ **38 / 38 passed** (0 failed) |
| Playwright E2E (Chromium) | `pnpm test:e2e` | ✅ **5 / 5 passed** (9.3s — landing, dark mode, OTP/team tabs, protected redirects, `en`/`te`/`hi` switching, unapproved `404`) |
| Service-role bundle scan | Node AST/regex scan | ✅ **0 leaks** across 42 `apps/web/src` files |

### Vitest Breakdown
- `@slotsync/shared` — **11 / 11 passed** (`schemas.test.ts`, `catalog.test.ts`, `i18n.test.ts` deep `en`/`te`/`hi` key parity)
- `@slotsync/scheduling-engine` — **11 / 11 passed** (all 8 spec scenarios, overrides/buffers, determinism, 120-attempt property test, 30-day/10-resource benchmark)
- `@slotsync/api` — **16 / 16 passed**:
  - `app.test.ts` (4): `/health`, `401` auth guard, 4-role RBAC matrix, OTP request/verify
  - `catalog.test.ts` (1): onboarding → hidden pending → cross-shop `403` → reject reason → approve → `fitting_room`/staff/service in paise → public visibility → checklist
  - `concurrency.test.ts` (3): **50 parallel identical holds → 1 × 201 / 49 × 409 SLOT_TAKEN**, **50 parallel competing-service holds → 1 × 201 / 49 × 409 SLOT_TAKEN**, idempotency replay, atomic reschedule, owner view, cancel
  - `operations.test.ts` (4): block removes 15:00–17:00 slots + content-free event, block over confirmed booking refused (`409 BLOCK_CONFLICT`), walk-in vs online zero overlap, early complete trims allocation + extend triggers overrun resolver
  - `capacity.test.ts` (1): 1-of-4 protection at 17:00, idle release at 17:15 for 17:45+ only, zero mutation of existing allocations, idempotent repeated run (`changedRules = 0`)
  - `payments.test.ts` (2): bad signature `401`, webhook replay confirms once + 24h/2h reminders + exponential retry backoff + `%PDF-1.4` receipt + payout report, late capture auto-refund + `en`/`te`/`hi` templates
  - `growth.test.ts` (1): Free-plan blocked (`403 FEATURE_NOT_IN_PLAN`), Pro CSV export with formula-injection escaping, complaint lifecycle, exact analytics totals

## 2. Load Test Results (`node scripts/load-test.mjs`)

| Scenario | Metric | Measured | Target | Status |
| --- | --- | --- | --- | --- |
| 100 single-day slot searches (10 resources) | p50 | **0.92 ms** | — | ✅ |
| 100 single-day slot searches (10 resources) | p95 | **1.94 ms** | `< 500 ms` | ✅ |
| 100 single-day slot searches (10 resources) | p99 | **26.45 ms** | — | ✅ |
| 10 thirty-day searches (10 resources, 1,348 slots) | p50 | **27.18 ms** | — | ✅ |
| 10 thirty-day searches (10 resources, 1,348 slots) | p95 / max | **28.35 ms** | `< 300 ms` | ✅ |

## 3. Pending Live-Infrastructure Execution (Before Go-Live)

Because Docker Desktop and live staging credentials are not running in this environment:
1. Run `pnpm dlx supabase start && pnpm dlx supabase db reset && pnpm dlx supabase test db` to execute all **7 pgTAP suites** (`00001`–`00007`, 49 DB-level assertions) against PostgreSQL 15 + PostGIS + `btree_gist`.
2. Wire the direct `pg` transactional adapter in `apps/api/src/server.ts` against staging `DATABASE_URL` and re-run the 50-parallel test against live Postgres.
3. Run Playwright E2E (`pnpm exec playwright install chromium && pnpm test:e2e`) and record staging URL + restore-drill timestamp.

