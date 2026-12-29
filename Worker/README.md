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
