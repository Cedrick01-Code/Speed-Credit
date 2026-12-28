# Speed Credit hosting and database migration

## Target architecture

- Frontend: Firebase Hosting project `speed-credit-d6443`, serving the Vite build from `Frontend/dist`.
- API: Cloudflare Worker (not deployed yet). The current API is Express/Node and must be ported route-by-route; it cannot be deployed unchanged as a Worker.
- Relational data: Cloudflare D1 (SQLite) is the intended native SQL target for a D1-backed Worker. The existing Prisma schema currently targets MongoDB. Do not point the live application at a blank D1 database or switch the production API until schema, query, transaction, and data migration parity has been tested.
- Evidence files: move to Cloudflare R2 before removing the current local/S3 storage path.
- Scheduled tasks: replace the in-process `node-cron` scheduler with Cloudflare Cron Triggers and idempotent jobs/Queues.
- WhatsApp: keep the linked WhatsApp Web client in a separate persistent Node service. Chromium/Puppeteer and the LocalAuth browser profile are not a suitable fit for a standard Workers runtime. The Worker should call this service over an authenticated private endpoint.

## Firebase deployment

The workflow at `.github/workflows/firebase-hosting.yml` builds `Frontend` and deploys Hosting. Configure these GitHub repository Actions secrets before running it:

- `FIREBASE_SERVICE_ACCOUNT_SPEED_CREDIT_D6443`: service-account JSON for Firebase project `speed-credit-d6443`, with Firebase Hosting deployment permissions.
- `VITE_API_URL`: the HTTPS base URL of the production API Worker, with no trailing slash.

The workflow intentionally fails rather than baking the local `http://localhost:4000` API fallback into a production build. Until the Cloudflare Worker is deployed and this secret is set, Firebase production deployment is blocked.

## SQL migration rules

1. Keep MongoDB as the source of truth during the migration.
2. Inventory and export every collection, including users, sessions, loans, schedules, transactions, payment submissions, notification deliveries, audit/security records, idempotency keys, and file metadata.
3. Create the D1 schema and explicit indexes/constraints. D1 is SQLite, not PostgreSQL: use SQLite-compatible types, foreign keys, partial unique indexes for optional email/phone values, and explicit integer representation for RWF minor/whole-unit amounts.
4. Port all Prisma repository calls and verify transaction semantics. Do not mechanically replace `provider = "mongodb"` with another provider; the existing API uses Prisma relation queries, groupBy, transactions, and Mongo-specific id mappings.
5. Import and reconcile row counts, balances, loan schedules, payment ledger totals, and audit history before switching reads/writes.
6. Run integration tests against a staging D1 database. Keep rollback/export snapshots before cutover.

## WhatsApp flow to preserve

1. An authorized admin/system event creates a notification or reply.
2. API validates the user's stored international phone number and message.
3. API calls the separate WhatsApp service using a bearer secret and stable request ID.
4. WhatsApp service sends using the linked dedicated account and returns the WhatsApp message ID.
5. API stores provider reference and status in notification delivery/message reply records.
6. WhatsApp acknowledgements update SENT/DELIVERED/READ; errors are retained as FAILED/UNKNOWN for safe reconciliation.

Current implementation uses `whatsapp-web.js` with `LocalAuth`. Its browser session requires a persistent disk mounted at `WHATSAPP_SESSION_PATH`. The service currently keeps accepted request IDs and acknowledgement mappings in process memory, so a restart loses deduplication/status history. This must be made durable before production cutover. Never expose the QR/status management endpoints publicly; keep the service behind authenticated networking and use a dedicated account. This unofficial WhatsApp Web integration may disconnect or be restricted by WhatsApp.

## Current blockers

- No deployed Speed Credit Cloudflare Worker or D1 database has been provisioned in the connected Cloudflare account. The only visible Worker and D1 resource belong to a different application and must not be repurposed.
- Firebase workflow requires the two GitHub secrets listed above.
- Existing MongoDB data has not been exported or imported; no live database switch is safe yet.
- WhatsApp service has not been deployed or tested with a persistent disk and a linked account.
