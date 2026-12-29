# Speed Credit

Speed Credit is a production-oriented loan management platform for managing borrower onboarding, loan origination, repayment schedules, payment verification, risk monitoring, and administrative operations.

## Architecture

- Frontend: React + TypeScript + Vite + Tailwind CSS + PWA support
- Backend: Node.js + TypeScript + Express.js + JWT authentication
- Database: MongoDB + Prisma ORM
- Security: Role-based authorization, audit logging, rate limiting, session tracking
- Offline support: IndexedDB-guided queueing and service worker caching

## Project structure

- Frontend/ — PWA client and admin portal
- Backend/ — API, validation, Prisma schema, and seed scripts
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

- Use environment-based secret storage.
- Keep MongoDB credentials outside source control.
- Use secure HTTPS and production cookies or secure tokens.
- Configure provider adapters for email, SMS, WhatsApp, and KYC before production use.

## Production checklist

- Replace all demo credentials.
- Configure production database and backup strategy.
- Set secure JWT secrets.
- Validate file upload policies.
- Configure rate limiting and audit retention.
- Review admin and security roles before launch.
