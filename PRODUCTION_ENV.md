# Speed Credit production environment configuration

This file records configuration names only. Never commit real credentials.

## Runtime architecture

The Cloudflare Worker in `Worker/` is the sole API implementation and uses Cloudflare D1 through the `DB` binding. The configured D1 database is `speed-credit-sql`. SQL migrations are maintained in `Worker/migrations/`. The retired Express/Prisma application and its database configuration are no longer part of the repository or CI.

The Worker includes authentication, client, loan, payment, security, messaging, public-support, reporting and realtime route groups. It is not yet approved for production cutover: financial reconciliation, live provider verification, full D1 integration/security/concurrency and role-based end-to-end tests, and staging validation remain. Worker Cron Triggers run notification delivery/retries every five minutes; financial, reminder and first-login suspension jobs hourly; Cloudinary orphan cleanup daily at 03:30 UTC; and audit-log retention daily at 04:00 UTC.

## 1. Cloudflare Worker

### D1 binding

- Binding: `DB`
- Database: `speed-credit-sql`
- Database ID is configured in `Worker/wrangler.toml`; it is not a secret and must not be exposed to the browser.
- Apply migrations from `Worker/migrations/` using Wrangler after reviewing the target environment.

### Worker variables

- `FRONTEND_URL` — exact Firebase Hosting origin; currently configured in `Worker/wrangler.toml`.
- `DEFAULT_AFTER_DAYS` — overdue-to-default escalation threshold (default `90`).
- `REMINDER_LEAD_DAYS` — pre-due reminder lead time (default `3`).
- `FIRST_LOGIN_SUSPENSION_DAYS` — first-login suspension threshold (default `3`).
- `CLOUDINARY_ORPHAN_GRACE_HOURS` — orphan cleanup grace period (default `24`).

### Worker secrets

Configure these through Cloudflare Worker secrets. Never commit their values.

- `JWT_ACCESS_SECRET` — high-entropy signing secret (32+ random characters).
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`
- `RESEND_API_KEY`
- `RESEND_FROM`
- `RESEND_WEBHOOK_SECRET` — Svix signing secret for Resend webhook verification.
- `WHATSAPP_SERVICE_URL` — HTTPS base URL for the persistent WhatsApp service.
- `WHATSAPP_SERVICE_SECRET` — shared authentication secret for the WhatsApp service.
- `KYC_API_KEY` and `KYC_API_URL` when a live KYC provider is selected.

Optional settings:

- `GEMINI_API_KEY` and `GEMINI_MODEL` for AI support chat.
- `KYC_PROVIDER` and `KYC_COUNTRY`.
- `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL`, `VERIFICATION_CODE_TTL_MS`.
- `MAX_UPLOAD_BYTES`.

The D1 `NotificationDelivery` table stores queued email and WhatsApp delivery state, retry metadata and provider receipts. Failed deliveries retry with bounded backoff. Resend webhook delivery-state reconciliation is implemented; register the Worker public webhook URL after deployment:

`https://speed-credit-api.ahub-api.workers.dev/api/v1/public/webhooks/resend`

Subscribe to `email.sent`, `email.delivery_delayed`, `email.delivered`, `email.bounced`, `email.failed` and `email.complained`. Set the webhook's Svix signing secret as `RESEND_WEBHOOK_SECRET`.

## 2. Firebase frontend

Set this Vite build-time variable when building the frontend:

- `VITE_API_URL=https://speed-credit-api.ahub-api.workers.dev`

This is the expected Worker origin from the configured Cloudflare workers.dev subdomain. It must only be used for the production frontend after the Worker is deployed, staging checks pass and cutover is approved. Vite variables are embedded at build time; rebuild and redeploy Firebase Hosting after changing the value. Never put provider secrets in `VITE_*` variables.

## 3. Cloudinary file storage

The Worker uses Cloudinary for authenticated PDF, JPEG, PNG, GIF and WebP uploads/downloads. D1 stores file ownership and metadata. The Worker supports deletion of rejected evidence and scheduled cleanup of unreferenced assets after the grace period.

Required secrets:

- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`

Live upload/download/delete and failure-recovery verification remain pending. Never expose `CLOUDINARY_API_SECRET` in frontend variables or browser code.

## 4. WhatsApp service

`WhatsAppService/` is a separate Node process using whatsapp-web.js and LocalAuth. It is not a Worker workload. The Docker Compose deployment supports persistent LocalAuth and message-deduplication data. The host must remain online for WhatsApp delivery.

Service environment:

- `WHATSAPP_SERVICE_PORT` (optional; defaults to 3001)
- `WHATSAPP_SESSION_PATH` (persistent disk path)
- `WHATSAPP_CLIENT_ID` (optional; defaults to `speed-credit-main`)
- `WHATSAPP_SERVICE_SECRET` (required shared secret)
- `PUPPETEER_EXECUTABLE_PATH` if the host needs a custom Chromium path

The Worker calls the service's authenticated `/send-message`, `/status`, `/qr`, `/connect` and `/disconnect` routes using `WHATSAPP_SERVICE_URL` and `WHATSAPP_SERVICE_SECRET`.

## 5. Deployment safety

- Do not configure a database URL; D1 is accessed only through the Worker `DB` binding.
- Do not expose Cloudinary, Resend, KYC, JWT or WhatsApp secrets to the frontend.
- Keep WhatsApp LocalAuth on persistent storage, not an ephemeral filesystem.
- Do not switch production frontend traffic until all remaining production gates pass.
