# Speed Credit production milestones

Updated: 2026-12-29  
**Remaining production tasks: 6**
Working branch: `production/cloudflare-d1-cloudinary`

## Milestone 1 — D1 baseline audit

**Status: complete**

- Confirmed the Cloudflare database `speed-credit-sql`.
- Audited the existing PascalCase schema and confirmed all 21 application model tables are present.
- Verified representative core tables (`User`, `LoanApplication`, `Loan`, `PaymentSubmission`, `FileRecord`) currently contain no rows.
- Removed temporary duplicate snake_case tables; the original Prisma-derived tables were retained.
- Added `D1_SCHEMA_AUDIT.md`.
- Added and applied `0003_operational_query_indexes.sql` for payment evidence, overdue schedule, admin inbox and WhatsApp delivery polling queries.
- Added and applied `0004_admin_inbox_ordering.sql`; verified the inbox query no longer requires a temporary sort.

## Milestone 2 — Worker foundation

**Status: implemented in source; latest Worker CI passed 60/60 tests and Wrangler deploy dry-run; not deployed**

- Added the Worker entry point, CORS preflight, D1 health check and runtime readiness response.
- Configured the `DB` binding and account-scoped Cloudflare rate-limit bindings.
- Worker health reports `apiReady: true` only when D1 and a secure JWT secret are available.

## Milestone 3 — Authentication and security

**Status: auth/security route groups implemented; 60/60 Worker unit tests pass; D1 integration, concurrency and staging verification pending**

- [x] Prepared-statement repositories for users, lockout, sessions, security policy, audit/security events, recovery contacts, verification codes and password requests.
- [x] Port registration, verification, login, admin MFA, refresh, logout, current user, forgot/reset password and change-password.
- [x] Bcrypt-compatible password hashing and Web Crypto HS256 access JWTs.
- [x] Opaque hashed refresh tokens with D1 token history and replay-triggered session-family revocation.
- [x] Session expiry/idle checks, lockout, verified MFA contact selection, IP/CIDR policy enforcement for IPv4 and IPv6.
- [x] Security-admin policy, IP rules, user/session controls, events, audit logs/CSV, password approvals, admin creation, provider status, WhatsApp session controls and D1 backup/restore.
- [x] Added the idempotent D1 migration `Worker/migrations/0001_refresh_token_history.sql`; the additive table is present in D1.


## Milestone 4 — Loan and financial lifecycle

**Status: core loan/payment routes and scheduled financial/account maintenance are implemented; ledger reconciliation and edge-case verification pending**

- [x] Client profile, recovery contacts, contact changes, activity feed and PDF export.
- [x] Loan application submission, KYC decision handling, application review/rejection, approval, schedule generation and disbursement.
- [x] Client loans, installment eligibility, overdue summary and notifications.
- [x] Loan-admin dashboard, client list/detail, application queue and loan details.
- [x] Payment evidence submission/history, authenticated Cloudinary storage, admin evidence queue, approval/rejection, overdue queue and ledger adjustments/reversals.
- [x] Repayment approval updates schedule, loan totals and ledger transaction in guarded D1 batches.
- [x] Add hourly D1 maintenance for overdue transitions, cumulative prorated penalty deltas, default escalation and completion sweeps; guard penalty entries with per-installment/per-day ledger idempotency keys.
- [x] Port daily pre-due/due-today/overdue reminders with unique ReminderLog claims, three-day first-login suspension and policy-based audit-log retention.
- [ ] Reconcile financial ledger transitions and verify partial payment, overpayment, late payment, reversal, duplicate submission and concurrent review edge cases against the original backend. Financial sign-off must confirm the Worker’s incremental penalty delta against the approved loan policy; the legacy job added the full cumulative target each day.


## Milestone 5 — Files and messaging

**Status: Cloudinary lifecycle and queued notification retries implemented in source/D1; live provider verification pending**

- [x] Authenticated Cloudinary upload for PDF, JPEG, PNG, GIF and WebP with MIME/signature validation and D1 ownership records.
- [x] Short-lived authenticated download URLs; Cloudinary deletion helper.
- [x] Loan-admin client inbox, email replies through Resend, WhatsApp replies through the existing authenticated Node service contract, and delivery-status polling for WhatsApp.
- [x] Public contact form, support chat local fallback and optional Gemini integration.
- [x] Add admin deletion for rejected payment evidence, removing Cloudinary assets and clearing linked D1 metadata.
- [x] Add a daily orphan cleanup job with a 24-hour grace period and D1 reference checks.
- [x] Record Cloudinary uploads whose compensating delete fails, allowing the scheduled orphan cleanup to recover them after the grace period.
- [x] Queue email and WhatsApp deliveries for loan, payment, security, public-support and scheduled financial notifications.
- [x] Add a five-minute delivery worker with five-step retry backoff, idempotency keys, delivery leases and WhatsApp status polling.
- [x] Apply D1 migration `0002_notification_delivery_retries` for retry and delivery timestamps.
- [x] Add signed Resend webhook verification and D1 status updates for delivered, bounced, failed and complained events.
- [ ] Configure Cloudinary credentials and verify upload/download/delete plus orphan-cleanup recovery against the live provider.
- [ ] Configure Resend and WhatsApp credentials, register the Resend webhook and verify delivery, retries and provider failure recovery.
- [x] Add a Docker-based WhatsApp Node service deployment with Chromium, persistent LocalAuth volume, durable request-deduplication state and acknowledgement storage.
- [x] Pass the WhatsApp service syntax and Docker image build checks in GitHub Actions.
- [ ] Run it on an always-on host, configure a stable HTTPS tunnel/Worker URL, pair the dedicated account and verify end-to-end delivery/read acknowledgements.

## Milestone 6 — Reports, realtime and production cutover

**Status: report and realtime route groups implemented; testing and deployment pending**

- [x] Portfolio, payments, overdue and customer report datasets.
- [x] Server-side PDF report exports and client activity PDF export.
- [x] Replace ExcelJS with a bounded JSZip/OOXML XLSX writer; spreadsheet text is emitted as inline strings and exports enforce row/column limits.
- [x] Authenticated SSE invalidation stream using D1 polling for notifications, business, support and security updates.
- [x] Add passing GitHub Actions checks for Worker unit tests plus Wrangler dry-run, backend 77/77 unit tests, TypeScript build and clean npm audit, WhatsApp service syntax/Docker image build and frontend production build.
- [ ] Finish D1 integration, security/concurrency, report/realtime and role-based end-to-end tests for every portal and financial workflow.
- [ ] Complete staging validation with real provider credentials, then perform the approved production Worker deployment, Firebase `VITE_API_URL` cutover and post-deployment smoke tests.

## Remaining work summary

There are **6 remaining production tasks**: financial ledger reconciliation and edge-case verification; live Cloudinary provider/lifecycle verification; live notification-provider configuration and webhook verification; persistent WhatsApp service deployment; complete automated/build/end-to-end verification; and staging validation followed by production cutover.

## Current production boundary

The Express backend still uses Prisma with a MongoDB datasource. The Firebase frontend still uses its existing API URL. The Cloudflare Worker is not deployed as the production replacement. Do not claim the migration is complete or change frontend traffic until Milestones 3–6 pass.
