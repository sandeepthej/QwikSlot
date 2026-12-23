# SlotSync — API Reference

Base URL (local): `http://localhost:4000`  
All errors return `{ error: { code, message, details? }, requestId }`.  
Protected routes require `Authorization: Bearer <supabase-jwt>`.

## System & Auth
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Service health, env, Supabase configuration flag |
| `POST` | `/api/v1/auth/otp/request` | Public (rate-limited) | Sends OTP via configured `OtpProvider` (`mock` in dev) |
| `POST` | `/api/v1/auth/otp/verify` | Public (rate-limited) | Verifies 6-digit OTP |
| `GET` | `/api/v1/me` | Authenticated | Returns profile + role home path |

## Public Discovery & Booking
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/shops/public` | Public | Lists approved shops (filters: `category`, `city`) |
| `GET` | `/api/v1/shops/public/:slug` | Public | Approved shop detail + hours + services + staff (`404` if unapproved) |
| `GET` | `/api/v1/shops/nearby` | Public | PostGIS distance search (`lat`, `lng`, `radiusKm`, `category`, `city`, `maxPricePaise`) |
| `POST` | `/api/v1/shops/:slug/slots` | Public | Pure scheduling engine slot search |
| `POST` | `/api/v1/bookings/hold` | Public (`Idempotency-Key`) | Serialized hold transaction; returns `409 SLOT_TAKEN` + 3 alternatives if taken |
| `POST` | `/api/v1/bookings/:bookingId/confirm` | Public (`Idempotency-Key`) | Confirms pay-at-shop hold |
| `GET` | `/api/v1/bookings/manage/:bookingCode?t=` | Signed token | View booking without login |
| `POST` | `/api/v1/bookings/manage/:bookingCode/cancel?t=` | Signed token | Cancel with reason & release allocations |
| `POST` | `/api/v1/bookings/manage/:bookingCode/reschedule?t=` | Signed token | Atomic swap (keeps original booking if new slot fails) |
| `GET` | `/api/v1/bookings/manage/:bookingCode/receipt.pdf?t=` | Signed token | Download `%PDF-1.4` receipt (optional `&gst=`) |

## Owner Catalog & Operations
| Method | Path | Role | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/owner/shops` | `owner`, `staff` | List scoped shops |
| `POST` | `/api/v1/owner/shops` | `owner` | Register shop (`status` forced to `pending`) |
| `GET` | `/api/v1/owner/shops/:shopId/setup-checklist` | `owner` | Onboarding progress |
| `PUT` | `/api/v1/owner/shops/:shopId/hours` | `owner` | Replace 7-day shop opening hours |
| `POST` | `/api/v1/owner/shops/:shopId/closures` | `owner` | Add closure range |
| `GET/POST` | `/api/v1/owner/shops/:shopId/resource-types` | `owner` | Manage generic resource types |
| `GET/POST/PATCH` | `/api/v1/owner/shops/:shopId/resources` | `owner` | Manage physical & staff resources |
| `GET/POST/PATCH` | `/api/v1/owner/shops/:shopId/staff` | `owner` | Manage staff (auto-creates linked staff resource) |
| `GET/POST/PATCH` | `/api/v1/owner/shops/:shopId/services` | `owner` | Manage services & combos (integer paise) |
| `GET` | `/api/v1/owner/shops/:shopId/bookings` | `owner`, `staff` | Shop bookings list |
| `GET` | `/api/v1/owner/shops/:shopId/board` | `owner`, `staff` | Derived live resource status board |
| `POST/DELETE` | `/api/v1/owner/shops/:shopId/blocks` | `owner` | Safe block (`409 BLOCK_CONFLICT` + affected bookings) / unblock |
| `POST` | `/api/v1/owner/shops/:shopId/walkins` | `owner`, `staff` | Register walk-in token via same engine |
| `GET` | `/api/v1/owner/shops/:shopId/queue` | `owner`, `staff` | Live queue with estimated waits |
| `POST` | `/api/v1/owner/shops/:shopId/bookings/:id/{start,complete,no-show,extend}` | `owner`, `staff` | Lifecycle actions (`complete` trims allocation; `extend` runs 3-step overrun resolver) |
| `GET/POST` | `/api/v1/owner/shops/:shopId/capacity*` | `owner` | Capacity rules, quick stepper, smart release trigger |
| `GET` | `/api/v1/owner/shops/:shopId/payouts` | `owner` | Captured/refunded/net payable report |
| `GET` | `/api/v1/owner/shops/:shopId/reports/export.csv` | `owner` (Pro) | Formula-safe CSV export (`403 FEATURE_NOT_IN_PLAN` on Free) |

## Payments, Webhooks & Support
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/v1/payments/orders` | Public | Create Razorpay order from DB policy amount |
| `POST` | `/webhooks/razorpay` | HMAC raw body | Idempotent webhook (`payment.captured`, `payment.failed`, `refund.processed`, auto-refund on expired hold) |
| `POST` | `/api/v1/complaints` | Authenticated | Create support ticket |

## Super Admin
| Method | Path | Role | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/admin/overview` | `admin` | Platform shop/profile counts |
| `GET` | `/api/v1/admin/shops` | `admin` | Filter shops by status (`pending`, `approved`, etc.) |
| `POST` | `/api/v1/admin/shops/:shopId/review` | `admin` | `approve`, `reject`, or `request_changes` (reason required) |
| `GET` | `/api/v1/admin/analytics` | `admin` | Live booking/source/revenue totals |
| `GET` | `/api/v1/admin/reconciliation` | `admin` | Ledger vs gateway reconciliation summary |
| `GET/PATCH` | `/api/v1/admin/plans`, `/feature-flags/:key` | `admin` | Govern plans & feature flag gates |
| `GET/POST/PATCH` | `/api/v1/admin/complaints*` | `admin` | Reply & update complaint status |

