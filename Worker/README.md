# Speed Credit Worker

This is the Cloudflare Workers migration entry point. The Worker now serves the first D1-backed authentication routes, but it is **not yet a complete replacement** for the Express API.

## Local checks

```bash
npm install
npm test
```

## Cloudflare configuration

- D1 binding: `DB` → `speed-credit-sql`
- Worker secrets/variables required by the authentication slice: `JWT_ACCESS_SECRET` (minimum 32 characters), `ACCESS_TOKEN_TTL` (optional, seconds), `REFRESH_TOKEN_TTL` (optional, seconds), `VERIFICATION_CODE_TTL_MS` (optional, milliseconds), `RESEND_API_KEY` and `RESEND_FROM` for email delivery, `WHATSAPP_SERVICE_URL` and `WHATSAPP_SERVICE_SECRET` for WhatsApp delivery.
- Worker secrets for later milestones: `JWT_REFRESH_SECRET`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
- Worker variable: `FRONTEND_URL` (the exact Firebase Hosting origin).

Do not point the production frontend at this Worker until authentication, authorization, loan, payment/ledger, notification, upload, messaging and report routes have been ported and tested. The health response deliberately returns `apiReady: false` until every application route has parity and the end-to-end suite passes.

## D1 repository layer (in progress)

`src/db.js` contains prepared-statement helpers for user lookup/creation, login lockout counters, successful-login timestamps, session creation/lookup, and session revocation. All values are bound as SQL parameters. The helpers target the existing Prisma-derived PascalCase table and column names; they do not use MongoDB or Prisma.

`src/security-db.js` adds D1 persistence for security policy reads, audit/security events, verified recovery-contact lookup, verification-code replacement/attempt/consume operations, and pending password-change requests. Verification-code replacement uses a D1 batch; consume is conditional on not already being consumed, not expired, and staying under the attempt limit. `src/security-db.test.js` covers these repository contracts.

The authentication route handlers and bcrypt/JWT integration are now present in `src/auth.js`. This is still a partial backend migration: full authorization middleware for the remaining API, IP-rule/security administration routes, request throttling, notification delivery tracking, and the loan/financial/file/report domains must be ported and tested before the Worker can replace Express.

## Authentication API (first route migration)

The Worker now routes these existing Express-compatible paths under `/api/v1/auth`: `POST /register`, `POST /verify`, `POST /login`, `POST /login-mfa`, `POST /refresh`, `POST /logout`, `GET /me`, `POST /forgot-password`, `POST /reset-password`, and `POST /change-password`. Responses retain the `{ status: "success", data }` / `{ status: "error", message }` envelope. Password hashes remain bcrypt-compatible through `bcryptjs`; access tokens are HS256 JWTs signed with Web Crypto; refresh tokens are random opaque values stored only as SHA-256 hashes in D1.

Email verification/recovery and admin MFA delivery use Resend when `RESEND_API_KEY` and `RESEND_FROM` are configured. Phone delivery uses the separate WhatsApp service's existing `POST /send-message` contract. The Worker never hosts whatsapp-web.js itself. If a delivery provider is missing or unavailable, the response reports `delivered: false` for MFA; the service does not pretend that a message was sent.

The Worker now includes client profile/contact-verification flows, loan application submission/listing, borrower loan/schedule views, overdue summaries, notifications, loan-admin dashboard/client/application/loan reads, application rejection/approval with server-side schedule generation, disbursement, payment evidence submission, private Cloudinary file storage, admin evidence review, repayment posting to the loan ledger, overdue queue, and repayment adjustments. It still does not have full route parity: remaining admin/security management, payment penalty allocation/reconciliation, notification delivery tracking, WhatsApp admin controls, exports, reports, and realtime routes remain to be migrated. Cloudflare rate limits are approximate and per Cloudflare location. Authentication keys use the supplied account identifier where available; authenticated application routes use the D1 user ID, avoiding a broad IP-only limit on shared mobile networks. D1 failed-login lockout and verification-code attempt caps remain separate controls. The frontend must stay on the existing API until the full parity gate is passed.
