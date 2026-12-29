# Cloudflare D1 baseline audit

Date: 2026-12-29

Database: `speed-credit-sql`

## Findings

The Cloudflare database already contained the original Prisma-model tables in PascalCase before this milestone. The initial account-list metadata reported zero tables, but querying `sqlite_master` confirmed the tables were present. Do not use the account-list `num_tables` field as the schema verification source for this database.

The existing application tables are:

- `User`, `RecoveryContact`, `Session`, `VerificationCode`
- `LoanApplication`, `Loan`, `LoanSchedule`, `PaymentSubmission`, `LoanTransaction`
- `Notification`, `NotificationDelivery`, `ReminderLog`
- `AuditLog`, `SecurityPolicy`, `IpAccessRule`, `SecurityEvent`, `PasswordChangeRequest`
- `ClientMessage`, `ClientMessageReply`, `IdempotencyKey`, `FileRecord`

The schema also contains Cloudflare's internal `_cf_KV` table. This is not an application table. The Wrangler migration ledger `d1_migrations` is also present and records the four additive Worker migrations applied to this database.

## Cleanup performed

A temporary snake_case schema was mistakenly created while the account-list metadata was being reconciled. It was empty and duplicated the existing PascalCase schema. Those newly created snake_case tables were dropped. The existing PascalCase application tables were not dropped or renamed.

## Migration boundary

This audit does **not** mean the backend has migrated to D1. The current backend still uses Prisma with a MongoDB datasource and Express. Before production cutover, the Worker must use the existing PascalCase D1 schema consistently, and each existing route/service needs a verified D1 implementation. The original schema should be evolved through additive, reviewed migrations; do not create a second parallel naming convention.

## Applied Worker migrations

- `0001_refresh_token_history.sql`: creates `RefreshToken`, indexes session history and backfills existing `Session.refreshTokenHash` values.
- `0002_notification_delivery_retries.sql`: adds `nextAttemptAt`, `lastAttemptAt`, `deliveredAt` and `readAt` to `NotificationDelivery`, plus the retry index.
- `0003_operational_query_indexes.sql`: adds composite indexes for payment evidence reservation/review, overdue schedule scans, admin inbox ordering and WhatsApp delivery-status polling. Applied to the target D1 database on 2026-12-29.
- `0004_admin_inbox_ordering.sql`: aligns the admin inbox composite index with its mixed ascending/descending sort order. Applied to the target D1 database on 2026-12-29.

All four migration filenames are recorded in `d1_migrations`. The application-level `schema_migrations` table records the baseline audit plus migrations `0002`, `0003` and `0004`.
