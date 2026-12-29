# Speed Credit Cloudflare Worker

The Cloudflare Worker is the sole backend implementation for Speed Credit. It contains authentication, client, loan, payment, security, messaging, public-support, reporting and realtime route groups. Its D1 schema, incremental migrations and repository/scheduled-job SQL have passed clean local integration checks and the Worker suite (61/61 tests). The Worker is **not yet approved for production cutover**: financial reconciliation, live provider verification, integration/concurrency tests and staging validation must pass first.

## Local checks

For a **brand-new local D1 database only**, bootstrap the baseline schema, then apply the incremental migrations:

```bash
npx wrangler d1 execute speed-credit-sql --local --file=./schema/0000_initial_schema.sql
npx wrangler d1 migrations apply speed-credit-sql --local
```

Do not run the baseline file against an initialized database. The existing Cloudflare database already has migrations 0001–0004 recorded; use Wrangler migrations only for future changes.

```bash
npm install
npm test
npx wrangler dev
npx wrangler deploy --dry-run
```

## Bindings and configuration

- D1 binding: `DB` → `speed-credit-sql`.
- D1 migrations: `migrations/`; `0001_refresh_token_history.sql` creates token-history storage and backfills existing session hashes. `0002_notification_delivery_retries.sql` adds delivery retry/receipt timestamps. `0003_operational_query_indexes.sql` adds composite indexes for payment review, overdue schedules, the admin inbox and WhatsApp delivery polling. `0004_admin_inbox_ordering.sql` aligns the admin inbox index with its mixed sort order.
- Rate-limit bindings: `AUTH_RATE_LIMITER`, `API_RATE_LIMITER`, `CHAT_RATE_LIMITER` and `CONTACT_RATE_LIMITER`.
- `FRONTEND_URL`: exact Firebase Hosting origin.

## Worker secrets and variables

- Auth and delivery: `JWT_ACCESS_SECRET`, `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL`, `VERIFICATION_CODE_TTL_MS`, `RESEND_API_KEY`, `RESEND_FROM`, `RESEND_WEBHOOK_SECRET`, `WHATSAPP_SERVICE_URL`, `WHATSAPP_SERVICE_SECRET`.
- Cloudinary: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, optional `MAX_UPLOAD_BYTES`.
- KYC: `KYC_PROVIDER` (defaults to `mock`), `KYC_API_KEY`, `KYC_API_URL`, optional `KYC_COUNTRY`.
- Support chat: optional `GEMINI_API_KEY` and `GEMINI_MODEL`.

Never commit real values. Do not expose Cloudinary or provider secrets as `VITE_*` variables.

## D1 repository and security

`src/db.js` uses prepared statements for user lookup/creation, login lockout counters, successful-login timestamps, session creation/lookup/revocation and refresh-token history. Refresh rotation is atomic; a consumed refresh token is detected and revokes the user's active sessions.

`src/security-db.js` provides security-policy reads, audit/security event writes, verified recovery-contact lookup, verification-code replacement/attempt/consume, and password-change request persistence. Verification-code consumption checks expiry, attempts and replay state.

## API areas

- Authentication: registration, verification, login, admin MFA, refresh, logout, current user, password recovery/reset and password change.
- Client: profile, recovery contacts, contact changes, activity feed/PDF, applications, loans, eligible installments, overdue summary and notifications.
- Loan administration: dashboard, clients, applications, loan details, approval, rejection and disbursement.
- Payments: evidence upload/history, admin queue, private evidence retrieval, approve/reject, overdue queue, ledger adjustment/reversal.
- Security administration: policy, IP allow/block rules, users, suspension/reactivation, forced resets, sessions, events, audit logs/CSV export, password requests, admin creation, provider status, WhatsApp session controls and D1 JSON backup/restore.
- Messaging/public: loan-admin inbox, email/WhatsApp replies, contact form, support chat fallback/Gemini and public guide/config.
- Reports/realtime: portfolio, payments, overdue and customer datasets, server-side PDF exports, and authenticated D1-polled SSE invalidation events.

Cloudinary stores authenticated assets. The Worker accepts PDF/JPEG/PNG/GIF/WebP, validates file signatures, enforces the D1 upload policy, stores file ownership metadata in D1 and returns short-lived authenticated download URLs. Loan admins can delete rejected evidence; a daily scheduled cleanup removes unreferenced Cloudinary assets after a 24-hour grace period. If an upload succeeds but the D1 commit fails and Cloudinary deletion is unavailable, the Worker records the orphan in `FileRecord` so the scheduled cleanup can retry it. Notifications queue email/WhatsApp deliveries in D1 and retry failed sends with backoff; the Worker runs every five minutes and polls WhatsApp delivery/read state. The public Resend webhook verifies Svix signatures and records delivered/bounced/failed events.

## Six remaining production tasks

1. Reconcile financial ledger transitions and verify partial, late, reversed, duplicate and concurrent payment edge cases against approved financial rules.
2. Verify Cloudinary upload/download/delete with live provider credentials and test cleanup recovery after provider or D1 failures.
3. Configure and verify live Resend/WhatsApp notification delivery, Resend webhook events and retry/failure recovery with real credentials.
4. Run the packaged WhatsApp Node service on an always-on host, configure a stable HTTPS tunnel and verify pairing plus end-to-end send/delivery/read acknowledgements.
5. Finish endpoint-level authorization/security/concurrency, report/realtime and role-based end-to-end tests. Worker unit tests and Wrangler deploy dry-run, frontend production build and WhatsApp service syntax/Docker image build are enforced by GitHub Actions.
6. Complete staging validation with real provider credentials, then perform the approved production deployment, Firebase `VITE_API_URL` cutover and production smoke tests.

## Still required before cutover

Complete the six tasks listed above before changing production traffic. The Worker health endpoint deliberately returns `apiReady: false`; keep the frontend on its current API until all gates pass.
