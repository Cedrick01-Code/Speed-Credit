# Speed Credit

Speed Credit is a production-oriented loan management platform for managing borrower onboarding, loan origination, repayment schedules, payment verification, risk monitoring, and administrative operations.

## Architecture

- Frontend: React + TypeScript + Vite + Tailwind CSS + installable PWA, hosted on Render
- Backend: Cloudflare Worker (`speed-credit-api`) with D1-backed JWT authentication and role-based API routes
- Database: Cloudflare D1 (`speed-credit-sql`)
- Security: password hashing, optional email/WhatsApp MFA, audit logging, rate limiting and session tracking
- Offline support: IndexedDB queueing and service-worker caching; financial transactions remain server-authoritative

## Project structure

- Frontend/ — PWA client and admin portal
- Backend/ — legacy Express/MongoDB implementation retained for reference; not used by the deployed PWA
- .env.example — environment variables for backend and app configuration

## Local development

1. Copy .env.example to .env and fill in the required values.
2. Start MongoDB as a replica set and ensure DATABASE_URL points to a valid database.
3. Install frontend dependencies:
   - cd Frontend && npm install
4. Install backend dependencies:
   - cd Backend && npm install
5. Generate Prisma client:
   - cd Backend && npx prisma generate
6. Generate database indexes if needed:
   - cd Backend && npx prisma db push
7. Seed initial data:
   - cd Backend && npm run prisma:seed
8. Start the backend:
   - cd Backend && npm run dev
9. Start the frontend:
   - cd Frontend && npm run dev

## Required environment variables

See the root .env.example file for the full list of placeholders, including:

- DATABASE_URL
- JWT_ACCESS_SECRET
- JWT_REFRESH_SECRET
- FRONTEND_URL
- EMAIL_PROVIDER, SMS_PROVIDER, WHATSAPP_PROVIDER, KYC_PROVIDER
- FILE_STORAGE_PROVIDER

Production note: replace all seed credentials and development-only values before deployment.

## Frontend startup

- cd Frontend
- npm install
- npm run dev

## Backend startup

- cd Backend
- npm install
- npm run dev

## Build verification

Run the following before declaring the app production-ready:

- cd Frontend && npm install && npm run build
- cd Backend && npm install && npm run build
- cd Backend && npx prisma validate

## PWA and offline notes

- The frontend is installable as a PWA through the manifest and service worker.
- Offline read-only data should be cached in IndexedDB and synced when the network returns.
- Financial transactions remain server-authoritative and are never approved offline.

## Security notes

- Never trust client sent role or financial values.
- Authorization occurs on the backend.
- Sensitive actions are audited and logged.
- All critical financial operations are transactional and idempotent.

## Deployment

- Render hosts the frontend from `Frontend/` on the `main` branch.
- Cloudflare Worker `speed-credit-api` serves the API and uses D1 database `speed-credit-sql`.
- The frontend uses `VITE_API_URL=https://speed-credit-api.ahub-api.workers.dev`.
- Configure Worker secrets and provider credentials through Cloudflare, never in frontend variables.

## Production checklist

- Replace all demo credentials.
- Configure production database and backup strategy.
- Set secure JWT secrets.
- Validate file upload policies.
- Configure rate limiting and audit retention.
- Review admin and security roles before launch.
