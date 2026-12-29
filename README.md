# Speed Credit

Speed Credit is a loan-management platform for borrower onboarding, loan origination, repayment schedules, payment verification, risk monitoring and administrative operations.

## Architecture

- **Frontend:** React, TypeScript, Vite, Tailwind CSS and PWA support; hosted on Firebase Hosting.
- **API:** Cloudflare Workers (the `Worker/` project).
- **Relational database:** Cloudflare D1, accessed through the Worker `DB` binding and parameterized SQL statements.
- **File storage:** Cloudinary for authenticated evidence uploads and downloads; D1 stores file metadata and ownership.
- **Messaging:** Resend for email and the separately hosted WhatsApp Node service for WhatsApp delivery.
- **Security:** Role-based authorization, audit logging, rate limiting, session tracking and refresh-token rotation.
- **Offline support:** IndexedDB-guided queueing and service-worker caching. Financial approvals remain server-authoritative.

The Cloudflare Worker is the sole backend implementation in this repository. There is no Prisma or external database connection in the application runtime.

## Project structure

- `Frontend/` — PWA client and admin portals.
- `Worker/` — Cloudflare Worker API, D1 repositories, scheduled jobs and SQL migrations.
- `WhatsAppService/` — persistent WhatsApp Web bridge, deployed separately from Workers.
- `PRODUCTION_ENV.md` — environment and secret names for deployment.
- `PRODUCTION_MILESTONES.md` — remaining production verification and cutover gates.

## Local development

### Frontend

```bash
cd Frontend
npm ci
npm run dev
```

Set `VITE_API_URL` to the Worker API origin when running against a deployed or locally proxied Worker.

### Cloudflare Worker

```bash
cd Worker
npm install
npm test
npx wrangler dev
```

The Worker requires a D1 binding named `DB`. The production binding is declared in `Worker/wrangler.toml` and points to `speed-credit-sql`. Use Wrangler's local D1 mode for local development; bootstrap a new local database from `Worker/schema/0000_initial_schema.sql` before applying `Worker/migrations/`. Never apply the baseline file to an already initialized database, and do not add a database URL to the frontend or Worker.

Apply new SQL migrations using the project's Wrangler D1 migration workflow. Review the SQL and target database before applying remote migrations.

### WhatsApp service

See `WhatsAppService/README.md`. This service needs a persistent host and storage for its WhatsApp LocalAuth session. It is not part of the Worker runtime.

## Verification

Run the checks relevant to the changed component:

```bash
cd Worker && npm test && npx wrangler deploy --dry-run
cd Frontend && npm ci && npm run build
```

GitHub Actions runs Worker tests and a Wrangler deploy dry-run, frontend production builds, and WhatsApp service checks.

## Production boundary

The D1-backed Worker is the intended API, but production cutover is gated. Do not route production frontend traffic to it until the remaining financial, provider, security/concurrency, role-based end-to-end and staging checks in `PRODUCTION_MILESTONES.md` have passed. Configure secrets using Cloudflare's secret management; never commit real provider credentials or expose them through `VITE_*` variables.
