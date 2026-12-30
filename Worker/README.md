# Speed Credit Cloudflare Worker

The Worker is the D1 migration target for Speed Credit. It now contains the main authentication, client, loan, payment, security, messaging, public-support, reporting and realtime route groups. It is **not yet approved for production cutover**: tests, financial reconciliation, delivery retries, and a real staging deployment must pass first.

## Local checks

```bash
npm install
npm test
npx wrangler deploy --dry-run
```

## Bindings and configuration

- D1 binding: `DB` → `speed-credit-sql`.
- D1 migrations: `migrations/`; `0001_refresh_token_history.sql` creates token-history storage and backfills any existing session hashes. `0002_notification_delivery_retries.sql` adds delivery retry/receipt timestamps. `0003_operational_query_indexes.sql` adds composite indexes for payment review, overdue schedules, the admin inbox and WhatsApp delivery polling. `0004_admin_inbox_ordering.sql` aligns the admin inbox index with its mixed sort order. `0005_firebase_admin_auth.sql` records whether a session was established through Firebase or the existing password flow.
- Rate-limit bindings: `AUTH_RATE_LIMITER`, `API_RATE_LIMITER`, `CHAT_RATE_LIMITER`, and `CONTACT_RATE_LIMITER`.
- `FRONTEND_URL`: exact Firebase Hosting origin.

## Worker secrets and variables

- Auth and delivery: `JWT_ACCESS_SECRET` (32+ random characters), `FIREBASE_PROJECT_ID` (set in `wrangler.toml`), `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL`, `VERIFICATION_CODE_TTL_MS`, `EMAIL_API_URL`, `EMAIL_API_KEY`, `EMAIL_FROM`, `WHATSAPP_SERVICE_URL`, `WHATSAPP_SERVICE_SECRET`.
- Cloudinary: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, optional `MAX_UPLOAD_BYTES`.
- KYC: `KYC_PROVIDER` (defaults to `mock`), `KYC_API_KEY`, `KYC_API_URL`, optional `KYC_COUNTRY`.
- Support chat: optional `GEMINI_API_KEY` and `GEMINI_MODEL`.

Never commit real values. Do not expose Cloudinary or provider secrets as `VITE_*` variables.

## D1 repository and security

`src/db.js` uses prepared statements for user lookup/creation, login lockout counters, successful-login timestamps, session creation/lookup/revocation and refresh-token history. Refresh rotation is atomic; a consumed refresh token is detected and revokes the user's active sessions.

`src/security-db.js` provides security-policy reads, audit/security event writes, verified recovery-contact lookup, verification-code replacement/attempt/consume, and password-change request persistence. Verification-code consumption checks expiry, attempts and replay state.

## Ported API areas

- Authentication: client phone/email password login, client verification/recovery/reset, Firebase-verified admin email sessions with mandatory Firebase MFA, refresh, logout and current user. Client password change remains on the existing API flow.

Admin identities can be imported from D1 to Firebase Auth while preserving their existing bcrypt passwords. Run the importer after initial setup and whenever a new admin is created. Existing Firebase UIDs are skipped. From `Worker/`, securely pipe the remote admin query directly into the importer (never save the output):

```bash
npx wrangler d1 execute speed-credit-sql --remote --json --command "SELECT id,email,emailVerified,passwordHash,status,role FROM User WHERE role != 'CLIENT' AND email IS NOT NULL" \
  | GOOGLE_APPLICATION_CREDENTIALS=/secure/path/firebase-service-account.json node scripts/import-firebase-admins.mjs
```

The service account needs Firebase Authentication Admin privileges. The import preserves password hashes but not Firebase MFA enrollment; each admin must enroll a TOTP or SMS factor at first sign-in. Enable Firebase Email/Password sign-in and the TOTP MFA provider in Firebase Authentication. Set the verification and password-reset email templates to return to the Hosting domain. SMS MFA also requires Firebase Blaze billing and an authorized Hosting domain. Configure GitHub Actions secrets `FIREBASE_WEB_API_KEY` and `FIREBASE_WEB_APP_ID` to enable the deployed frontend build; local frontend values are documented in `Frontend/.env.example`.
- Client: profile, recovery contacts, contact changes, activity feed/PDF, applications, loans, eligible installments, overdue summary and notifications.
- Loan administration: dashboard, clients, applications, loan details, approval, rejection and disbursement.
- Payments: evidence upload/history, admin queue, private evidence retrieval, approve/reject, overdue queue, ledger adjustment/reversal.
- Security administration: policy, IP allow/block rules, users, suspension/reactivation, forced resets, sessions, events, audit logs/CSV export, password requests, admin creation, provider status, WhatsApp session controls and D1 JSON backup/restore.
- Messaging/public: loan-admin inbox, email/WhatsApp replies, contact form, support chat fallback/Gemini and public guide/config.
- Reports/realtime: portfolio, payments, overdue and customer datasets, server-side PDF exports, and authenticated D1-polled SSE invalidation events.

Cloudinary stores authenticated assets. The Worker accepts PDF/JPEG/PNG/GIF/WebP, validates file signatures, enforces the D1 upload policy, stores file ownership metadata in D1 and returns short-lived authenticated download URLs. Loan admins can delete rejected evidence; a daily scheduled cleanup removes unreferenced Cloudinary assets after a 24-hour grace period. If an upload succeeds but the D1 commit fails and Cloudinary deletion is unavailable, the Worker records the orphan in `FileRecord` so the scheduled cleanup can retry it. Notifications queue email/WhatsApp deliveries in D1 and retry failed sends with backoff; the worker runs every five minutes and polls WhatsApp delivery/read state. Email notifications use a provider-neutral authenticated HTTP gateway configured with `EMAIL_API_URL`, `EMAIL_API_KEY`, and `EMAIL_FROM`; the gateway accepts `{from,to,subject,text}` JSON and may return an `id` or `messageId`.

## Six remaining production tasks

1. Reconcile financial ledger transitions and verify partial, late, reversed, duplicate and concurrent payment edge cases against the original Express behavior.
2. Verify Cloudinary upload/download/delete with live provider credentials and test cleanup recovery after provider or D1 failures.
3. Configure and verify the generic email HTTP gateway and WhatsApp notification delivery, including retry/failure recovery with real credentials.
4. Run the packaged WhatsApp Node service on an always-on host, configure a stable HTTPS tunnel and verify pairing plus end-to-end send/delivery/read acknowledgements.
5. Finish D1 integration, security/concurrency, report/realtime and role-based end-to-end tests. The Worker CI currently passes 60/60 unit tests plus Wrangler deploy dry-run; the legacy backend CI passes 77/77 unit tests and its TypeScript build with zero reported npm audit vulnerabilities; frontend production build and WhatsApp service syntax/Docker image build also pass their CI gates.
6. Complete staging validation with real provider credentials, then perform the approved production deployment, Firebase `VITE_API_URL` cutover and production smoke tests.

## Readiness

The Worker health endpoint reports `apiReady: true` only when D1 is reachable and `JWT_ACCESS_SECRET` is securely configured. Provider configuration is reported separately so optional integrations do not silently appear ready.
