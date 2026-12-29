# Speed Credit production milestones

Updated: 2026-12-29
Working branch: `production/cloudflare-d1-cloudinary`

## Milestone 1 — D1 baseline audit

**Status: complete**

- Confirmed the Cloudflare database `speed-credit-sql`.
- Audited the existing PascalCase schema and confirmed all 21 application model tables are present.
- Verified representative core tables (`User`, `LoanApplication`, `Loan`, `PaymentSubmission`, `FileRecord`) currently contain no rows.
- Removed the temporary empty snake_case duplicate tables created during the initial metadata reconciliation. The original PascalCase tables were retained.
- Added `D1_SCHEMA_AUDIT.md` to record the finding and migration boundary.

## Milestone 2 — Worker foundation

**Status: implemented in source; 5/5 foundation tests passed locally with Node 22; not deployed**

- Added `Worker/src/index.js` with D1 connectivity health check, CORS preflight handling, and explicit migration-in-progress responses.
- Added `Worker/wrangler.toml` with the `DB` binding to `speed-credit-sql`.
- Added Node test cases for healthy/unavailable D1, preflight, unknown routes, and the not-ready API response.
- The Worker deliberately reports `apiReady: false`. It must not receive production frontend traffic yet.

## Milestone 3 — Authentication and D1 data access

**Status: in progress — authentication route slice implemented in Worker source; verification and remaining security routes pending**

- [x] Add prepared-statement repository helpers for user lookup/creation, login failure/success updates, and session creation/lookup/revocation.
- [x] Add D1 helpers for security-policy reads, audit/security event writes, verified recovery-contact lookup, verification-code replacement/attempt/consume, and password-change request persistence.
- [x] Implement Worker routes for registration, account verification, login, admin MFA challenge, refresh, logout, current-user lookup, password recovery/reset, and password change.
- [x] Add bcrypt-compatible password hashing, Web Crypto HS256 access JWTs, opaque hashed refresh tokens, session idle checks, lockout checks, and role-based IP-policy checks during authentication.
- [x] Connect email code delivery to Resend and WhatsApp code delivery to the separate authenticated WhatsApp service contract.
- [x] Configure Cloudflare edge rate limiting for auth endpoints (50 authentication requests per 60 seconds per account key and 300 application requests per 60 seconds per authenticated user; approximate per location).
- [x] Verify existing D1 User table has unique email and phone indexes.
- [ ] Port full reusable authorization middleware and security-admin/IP-rule management routes.
- [ ] Add and verify unique nullable email/phone indexes and all remaining auth constraints.
- Preserve password hashing, token rotation, expiry, lockout, and audit behavior.
- [ ] Run the Worker test suite and add integration tests against a local D1-compatible SQLite database and Cloudflare staging.
- [ ] Add distributed authentication rate limiting and verify token rotation/reuse behavior under concurrent requests.

## Milestone 4 — Loan and financial lifecycle

**Status: in progress — client application and loan approval/disbursement slice committed; payment and ledger parity pending**

- [x] Port client loan application creation/listing and local/Smile ID KYC decision handling.
- [x] Port loan application review/rejection, approval, schedule generation, and disbursement using D1 SQL and atomic batches.
- [x] Port client loan lists/details, eligible installment calculations, overdue summary, and core notifications.
- [x] Port client profile, recovery contacts, primary-contact verification, and activity feed.
- [x] Port loan-admin dashboard, client list/detail, application queues, and loan details.
- [x] Port payment evidence upload/retrieval using authenticated Cloudinary assets, D1 file ownership records, MIME/signature checks, and short-lived private downloads.
- [x] Port client payment-evidence listing and admin paginated evidence queue, approve/reject, overdue queue, and ledger adjustment/reversal.
- [x] Port repayment allocation to the targeted installment and update LoanSchedule, LoanTransaction, Loan and PaymentSubmission in one guarded D1 batch.
- [ ] Complete penalty calculation/allocation, repayment reconciliation, and idempotent replay integration tests.
- [ ] Complete all remaining admin/security/client routes and notification delivery tracking.
- [ ] Verify every financial transition with D1 integration tests and reconciliation before cutover.

## Milestone 5 — Files and messaging

**Status: pending**

- Implement private Cloudinary uploads and authenticated retrieval/deletion for PDF, JPEG, and PNG.
- Preserve file ownership checks and validate MIME type plus file signatures.
- Connect the persistent WhatsApp service through a restricted authenticated bridge; do not run whatsapp-web.js inside Workers.
- Add notification delivery status, retries, and audit coverage.

## Milestone 6 — Frontend cutover and production verification

**Status: pending**

- Port reports, exports, admin/security routes, and realtime behavior.
- Run frontend and backend builds/tests, end-to-end role tests, security checks, and financial reconciliation tests.
- Deploy Worker only after route parity is verified; then set frontend `VITE_API_URL` to the Worker origin.
- Configure production secrets privately and verify Firebase Hosting, Worker, D1, Cloudinary, and WhatsApp from real smoke tests.

## Current production boundary

The Express backend still uses Prisma with a MongoDB datasource. The frontend still uses its existing API client contract. The Worker scaffold is not a replacement backend. Do not claim the application is production-ready or change the frontend API URL until Milestones 3–6 pass.
