# Speed Credit Worker

This is the Cloudflare Workers migration entry point. It is intentionally a **foundation-only** Worker: it verifies the D1 binding and exposes health/preflight responses, but it does not yet replace the Express API.

## Local checks

```bash
npm install
npm test
```

## Cloudflare configuration

- D1 binding: `DB` → `speed-credit-sql`
- Worker secrets to add privately when the relevant features are implemented: `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
- Worker variable: `FRONTEND_URL` (the exact Firebase Hosting origin).

Do not point the production frontend at this Worker until authentication, authorization, loan, payment/ledger, notification, upload, messaging and report routes have been ported and tested. The health response deliberately returns `apiReady: false`.

## D1 repository layer (in progress)

`src/db.js` contains prepared-statement helpers for user lookup/creation, login lockout counters, successful-login timestamps, session creation/lookup, and session revocation. All values are bound as SQL parameters. The helpers target the existing Prisma-derived PascalCase table and column names; they do not use MongoDB or Prisma.

`src/security-db.js` adds D1 persistence for security policy reads, audit/security events, verified recovery-contact lookup, verification-code replacement/attempt/consume operations, and pending password-change requests. Verification-code replacement uses a D1 batch; consume is conditional on not already being consumed, not expired, and staying under the attempt limit. `src/security-db.test.js` covers these repository contracts.

The repository layer is a first authentication/data-access slice, not yet the complete authentication API. Route handlers, password hashing/JWT integration, actual MFA/code delivery, authorization middleware, and the rest of the application domain still need to be ported before the Worker can replace Express.
