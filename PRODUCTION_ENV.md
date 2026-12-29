# Speed-Credit production environment configuration

This file records the environment-variable names for the production migration. Do not commit real values.

## Important implementation status

The current application backend is still Express/Prisma using MongoDB. A foundation-only Cloudflare Worker and a D1 binding configuration now exist in the repository, and the existing D1 schema has been audited. The Worker is not deployed and does not implement the application routes or a D1 data adapter. Therefore, the Worker and Cloudinary values below are not yet active application settings.

## 1. Cloudflare Worker secrets (target API)

Add these as Worker secrets after the D1 Worker and Cloudinary adapter are implemented:

- `JWT_ACCESS_SECRET` — random high-entropy secret for access-token signing.
- `JWT_REFRESH_SECRET` — a different random high-entropy secret for refresh-token signing.
- `CLOUDINARY_CLOUD_NAME` — Cloudinary cloud name.
- `CLOUDINARY_API_KEY` — Cloudinary API key.
- `CLOUDINARY_API_SECRET` — Cloudinary API secret; secret only.
- `FRONTEND_URL` — exact Firebase Hosting origin, e.g. `https://<your-project>.web.app`.
- `GEMINI_API_KEY` — optional, only if AI features are enabled.

D1 is a Worker binding, not a secret. The intended binding name is `DB`, bound to database `speed-credit-sql`. Do not put a D1 database ID or database URL in a secret.

## 2. Existing Express backend variables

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

## 3. Cloudinary configuration

The current `Backend/src/services/storage.ts` supports local and S3 storage only. The Worker foundation only checks whether Cloudinary values are present; it does not upload, retrieve, or delete files yet. Do not add Cloudinary credentials until the secure Cloudinary adapter is implemented and tested; otherwise the values will be unused.

Planned Cloudinary variables are exactly:

- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`
- `CLOUDINARY_FOLDER` (optional; default should be `speed-credit`)
- `MAX_UPLOAD_BYTES` (optional; enforce server-side)
- `ALLOWED_UPLOAD_MIME_TYPES` (optional; server-side allowlist)

Never expose `CLOUDINARY_API_SECRET` in frontend variables or browser code.

## 4. WhatsApp service

The separate `WhatsAppService` is a Node process using whatsapp-web.js and LocalAuth. It is not a Cloudflare Worker workload. Host it on a persistent Node service with a persistent disk for the LocalAuth session.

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

The current backend's config also accepts the legacy fallback `AHUB_WHATSAPP_SERVICE_SECRET`; use `WHATSAPP_SERVICE_SECRET` for Speed-Credit and remove the legacy fallback during cleanup.

## 5. Frontend build variables

The frontend API client reads `VITE_API_URL` (verify the deployment build configuration before setting it). Set it to the deployed API origin, not the D1 database or Cloudinary URL. Only public values belong in `VITE_*` variables.

## 6. Do not configure yet

Do not insert a MongoDB URL into a Worker, do not expose Cloudinary secrets as Vite variables, and do not set the WhatsApp session path to an ephemeral filesystem. Do not put any real credentials in this file or in Git.
