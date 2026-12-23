# SlotSync — Super Admin Guide

Platform governance only — admins never manage a shop's day-to-day appointments.

1. **Approve New Shops (`/admin/approvals`):**
   - Review pending registrations (address, category, coordinates, phone).
   - **Approve** to publish the shop at `/s/<slug>` and include it in nearby discovery.
   - **Request changes** or **Reject** with a clear reason (logged in `status_history` & `audit_log`).
2. **Monitor Platform Health (`/admin/analytics`):**
   - View live totals for approved/pending shops, bookings (completed, cancelled, no-show), online vs walk-in split, and gross booked value.
3. **Reconcile Payments (`/admin/reconciliation`):**
   - Check captured payments, auto-refunds, webhook processing counts, and flagged mismatches against Razorpay.
4. **Support Tickets (`/admin/support`):**
   - Triage complaints from customers and owners, reply inside the conversation log, and mark resolved/closed.
5. **Plans & Feature Flags (`/admin/plans`):**
   - Gate Pro-only capabilities (`csv_reports`, `dynamic_capacity_advanced`, `gst_receipts`) without redeploying code.
6. **Security Best Practices:**
   - Enable 2FA on every admin account and review immutable `audit_log` entries regularly.

