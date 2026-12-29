# Speed-Credit production environment configuration

This file records the environment-variable names for the production migration. Do not commit real values.

## Important implementation status

The current production backend remains Express/Prisma using MongoDB. The separate Cloudflare Worker branch now contains D1-backed authentication, loan, payment, security, messaging, public support, report and realtime route groups. The Worker is not deployed as the production replacement; financial reconciliation, provider verification and end-to-end tests remain before cutover. Worker Cron Triggers run notification delivery/retries every five minutes; financial, reminder and first-login suspension jobs hourly; Cloudinary orphan cleanup daily at 03:30 UTC; and audit-log retention daily at 04:00 UTC.

## 1. Cloudflare Worker secrets and variables (target API)

Configure these privately before enabling the Worker authentication routes (never commit real values):

- `JWT_ACCESS_SECRET` — random high-entropy secret for access-token signing.
- `CLOUDINARY_CLOUD_NAME` — Cloudinary cloud name.
- `CLOUDINARY_API_KEY` — Cloudinary API key.
- `CLOUDINARY_API_SECRET` — Cloudinary API secret; secret only.
- `FRONTEND_URL` — exact Firebase Hosting origin. Already configured in `Worker/wrangler.toml` as `https://speed-credit-d6443.web.app`; it is a Worker variable, not a secret.
- `GEMINI_API_KEY` — optional, only if AI support chat is enabled.
- `GEMINI_MODEL` — optional model override for support chat.
- `RESEND_API_KEY` and `RESEND_FROM` — email verification, recovery, notifications and admin replies.
- `RESEND_WEBHOOK_SECRET` — Svix signing secret for Resend delivery-event verification.
- `WHATSAPP_SERVICE_URL` and `WHATSAPP_SERVICE_SECRET` — authenticated bridge to the persistent WhatsApp Node service.
- `KYC_PROVIDER`, `KYC_API_KEY`, `KYC_API_URL`, `KYC_COUNTRY` — KYC provider configuration.
- `MAX_UPLOAD_BYTES` — optional Worker-side upload size ceiling.
- `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL`, `VERIFICATION_CODE_TTL_MS` — optional token/code lifetime overrides.
- `DEFAULT_AFTER_DAYS` — overdue-to-default escalation threshold (default `90`; currently a Wrangler variable).
- `REMINDER_LEAD_DAYS` — lead time for pre-due reminders (default `3`).
- `FIRST_LOGIN_SUSPENSION_DAYS` — suspend clients who have never signed in after this many days (default `3`).
- `CLOUDINARY_ORPHAN_GRACE_HOURS` — minimum age before unreferenced Cloudinary assets are eligible for cleanup (default `24`; currently a Wrangler variable).

The D1 `NotificationDelivery` table has retry/receipt metadata from migration `0002_notification_delivery_retries`; migration `0003_operational_query_indexes` adds composite indexes for payment evidence review, overdue scans, inbox ordering and WhatsApp delivery polling; migration `0004_admin_inbox_ordering` aligns the inbox index with its mixed sort order. Notification rows created by the Worker queue email and WhatsApp deliveries; failed deliveries retry with bounded backoff. Resend webhook delivery-state reconciliation is implemented; configure `RESEND_WEBHOOK_SECRET` and register the Worker public webhook URL with Resend before enabling provider events. Register this exact Resend webhook URL after Worker deployment: `https://speed-credit-api.ahub-api.workers.dev/api/v1/public/webhooks/resend`. Subscribe to `email.sent`, `email.delivery_delayed`, `email.delivered`, `email.bounced`, `email.failed`, and `email.complained`. The Svix signing secret provided by Resend is the value for `RESEND_WEBHOOK_SECRET`.

D1 is a Worker binding, not a secret. The intended binding name is `DB`, bound to database `speed-credit-sql`. Do not put a D1 database ID or database URL in a secret.

## 2. Firebase frontend build variable

Set this Vite build-time variable when building the frontend for Firebase Hosting:

- `VITE_API_URL=https://speed-credit-api.ahub-api.workers.dev`

The Cloudflare account's configured `workers.dev` subdomain is `ahub-api`, so this is the expected API origin after the `speed-credit-api` Worker is deployed. It is not live yet. Rebuild the frontend after setting it; Firebase Hosting does not inject Vite variables at runtime. Never put provider secrets in `VITE_*` variables.

## 3. Existing Express backend variables

These are read by the current Node backend today. They are not a substitute for the Worker migration:

- `NODE_ENV=production`
- `PORT` (the hosting platform's assigned port)
- `FRONTEND_URL`
- `DATABASE_URL` (currently Prisma MongoDB URL; do not point this at D1)
- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`
- `ACCESS_TOKEN_TTL` (optional; seconds)
- `REFRESH_TOKEN_TTL` (optional; seconds)
- `SESSION_IDLE_TIMEOUT_MS` (optional; milliseconds)
- `MAX_FAILED_LOGINS` (optional)
- `LOCKOUT_MINUTES` (optional)
- `ENABLE_JOBS` (optional)

Do not deploy this Express backend as though it were a D1 Worker. Prisma's current datasource provider is `mongodb`.

## 4. Cloudinary configuration

The current Express `Backend/src/services/storage.ts` supports local and S3 storage only. The Worker branch now contains authenticated Cloudinary upload/download, deletion of rejected payment evidence, and a daily orphan-cleanup job with a 24-hour grace period. Provider credentials have not yet been configured, so live upload/download/delete and failure-recovery verification remain pending. Do not expose any Cloudinary secret in frontend variables.

Planned Cloudinary variables are exactly:

- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`
- `MAX_UPLOAD_BYTES` (optional; enforce server-side)

Never expose `CLOUDINARY_API_SECRET` in frontend variables or browser code.

## 5. WhatsApp service

The separate `WhatsAppService` is a Node process using whatsapp-web.js and LocalAuth. It is not a Cloudflare Worker workload. A Docker Compose deployment is included for a user-owned always-on Linux PC, with persistent LocalAuth and message-deduplication data. This avoids a paid cloud host, but the PC must stay online.

WhatsApp service environment:

- `WHATSAPP_SERVICE_PORT` (optional; defaults to 3001)
- `WHATSAPP_SESSION_PATH` (persistent disk path)
- `WHATSAPP_CLIENT_ID` (optional; defaults to `speed-credit-main`)
- `WHATSAPP_SERVICE_SECRET` (required shared secret)
- `PUPPETEER_EXECUTABLE_PATH` (only if the host needs a custom Chromium path)

Existing backend bridge environment:

- `WHATSAPP_SERVICE_URL` — HTTPS base URL of the persistent WhatsApp service.
- `WHATSAPP_SERVICE_SECRET` — same value as the service secret.
- `WHATSAPP_PROVIDER=whatsapp-web`

The Worker uses `WHATSAPP_SERVICE_URL` and `WHATSAPP_SERVICE_SECRET` to call the persistent service's authenticated `/send-message`, `/status`, `/qr`, `/connect` and `/disconnect` routes.

## 5. Frontend build variables

The frontend API client reads `VITE_API_URL` (verify the deployment build configuration before setting it). Set it to the deployed API origin, not the D1 database or Cloudinary URL. Only public values belong in `VITE_*` variables.

## 6. Do not configure yet

Do not insert a MongoDB URL into a Worker, do not expose Cloudinary secrets as Vite variables, and do not set the WhatsApp session path to an ephemeral filesystem. Do not put any real credentials in this file or in Git.
