# Speed Credit production milestones

Updated: 2026-12-29  
Working branch: `production/cloudflare-d1-cloudinary`

## Milestone 1 — D1 baseline audit

**Status: complete**

- Confirmed the Cloudflare database `speed-credit-sql`.
- Audited the existing PascalCase schema and confirmed all 21 application model tables are present.
- Verified representative core tables (`User`, `LoanApplication`, `Loan`, `PaymentSubmission`, `FileRecord`) currently contain no rows.
- Removed temporary duplicate snake_case tables; the original Prisma-derived tables were retained.
- Added `D1_SCHEMA_AUDIT.md`.

## Milestone 2 — Worker foundation

**Status: implemented in source; 5/5 foundation tests passed locally with Node 22; not deployed**

- Added the Worker entry point, CORS preflight, D1 health check and explicit not-ready response.
- Configured the `DB` binding and account-scoped Cloudflare rate-limit bindings.
- Worker health deliberately returns `apiReady: false`.

## Milestone 3 — Authentication and security

**Status: route implementation in progress verification; full auth/security route groups now present**

- [x] Prepared-statement repositories for users, lockout, sessions, security policy, audit/security events, recovery contacts, verification codes and password requests.
- [x] Port registration, verification, login, admin MFA, refresh, logout, current user, forgot/reset password and change-password.
- [x] Bcrypt-compatible password hashing and Web Crypto HS256 access JWTs.
- [x] Opaque hashed refresh tokens with D1 token history and replay-triggered session-family revocation.
- [x] Session expiry/idle checks, lockout, verified MFA contact selection, IP/CIDR policy enforcement for IPv4 and IPv6.
- [x] Security-admin policy, IP rules, user/session controls, events, audit logs/CSV, password approvals, admin creation, provider status, WhatsApp session controls and D1 backup/restore.
- [x] Added the idempotent D1 migration `Worker/migrations/0001_refresh_token_history.sql`; the additive table is present in D1.
- [ ] Run and pass the full auth/security tests, D1 integration tests, concurrent refresh/replay tests and staging smoke tests.

## Milestone 4 — Loan and financial lifecycle

**Status: core client/admin loan and payment route groups implemented; reconciliation and penalty work pending**

- [x] Client profile, recovery contacts, contact changes, activity feed and PDF export.
- [x] Loan application submission, KYC decision handling, application review/rejection, approval, schedule generation and disbursement.
- [x] Client loans, installment eligibility, overdue summary and notifications.
- [x] Loan-admin dashboard, client list/detail, application queue and loan details.
- [x] Payment evidence submission/history, authenticated Cloudinary storage, admin evidence queue, approval/rejection, overdue queue and ledger adjustments/reversals.
- [x] Repayment approval updates schedule, loan totals and ledger transaction in guarded D1 batches.
- [ ] Port and verify penalty accrual/allocation, repayment reconciliation and all edge cases (partial, overpayment, late payment, reversal, duplicate submissions).
- [ ] Complete financial integration tests and compare D1 results against the original backend.

## Milestone 5 — Files and messaging

**Status: core file and messaging routes implemented; provider operations and delivery lifecycle pending**

- [x] Authenticated Cloudinary upload for PDF, JPEG and PNG with MIME/signature validation and D1 ownership records.
- [x] Short-lived authenticated download URLs; Cloudinary deletion helper.
- [x] Loan-admin client inbox, email replies through Resend, WhatsApp replies through the existing authenticated Node service contract, and delivery-status polling for WhatsApp.
- [x] Public contact form, support chat local fallback and optional Gemini integration.
- [ ] Add Cloudinary orphan cleanup, file deletion routes and lifecycle reconciliation.
- [ ] Add email delivery webhooks/status tracking, retries and notification delivery tracking.
- [ ] Deploy and verify the persistent WhatsApp Node service with durable LocalAuth storage.

## Milestone 6 — Reports, realtime and production cutover

**Status: report and realtime route groups implemented; testing and deployment pending**

- [x] Portfolio, payments, overdue and customer report datasets.
- [x] Server-side PDF report exports and client activity PDF export.
- [x] Authenticated SSE invalidation stream using D1 polling for notifications, business, support and security updates.
- [ ] Complete report and realtime integration/performance tests.
- [ ] Run all Worker unit tests and local D1 integration tests; build the Worker and frontend.
- [ ] Deploy a staging Worker and test all roles and workflows with real provider credentials.
- [ ] Deploy production only after parity is verified, then update Firebase `VITE_API_URL`.
- [ ] Run production smoke tests and financial reconciliation after cutover.

## Current production boundary

The Express backend still uses Prisma with a MongoDB datasource. The Firebase frontend still uses its existing API URL. The Cloudflare Worker is not deployed as the production replacement. Do not claim the migration is complete or change frontend traffic until Milestones 3–6 pass.
