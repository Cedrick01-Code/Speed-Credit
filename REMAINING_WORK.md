# Speed Credit — Remaining Work Checklist

## 1. Authentication and account lifecycle
- [ ] Real client registration with email or phone
- [ ] Verification code sending for email/SMS/WhatsApp
- [ ] Single-use and expiring codes
- [ ] Account suspension after 3 days without first login
- [ ] Login checks for status, password, KYC, and suspension state
- [ ] Session tracking with 5-minute inactivity logout
- [ ] Password recovery with generic response for unknown users
- [ ] Recovery email/phone verification logic

## 2. Role-based security and authorization
- [ ] Client-only access restrictions
- [ ] Loan admin portal and permissions
- [ ] Security admin portal and permissions
- [ ] Loan admin cannot change password without security approval
- [ ] Security actions must be audited
- [ ] Protected routes enforced on the backend
- [ ] Never trust client-sent role, loanId, userId, and financial values

## 3. KYC and loan application flow
- [ ] Real KYC provider abstraction
- [ ] Integration design for Smile ID or similar provider
- [ ] National ID + document verification
- [ ] Loan submission validation and 6-month limit enforcement
- [ ] Application status tracking
- [ ] Admin notification for new loan applications

## 4. Loan approval and financial engine
- [ ] Loan admin approval logic
- [ ] Transactional loan approval with rollback rules
- [ ] Interest rate and method configuration
- [ ] Repayment period and penalty configuration
- [ ] Automated repayment schedule generation
- [ ] Deterministic schedule creation on backend
- [ ] Loan disbursement state tracking

## 5. Payments and penalties
- [ ] Payment evidence upload validation
- [ ] Pending verification before payment becomes authoritative
- [ ] Payment approval/rejection workflow
- [ ] Financial ledger creation and immutable transaction records
- [ ] Partial, multiple, and early payment allocation logic
- [ ] Penalty engine with idempotent accrual
- [ ] Overdue detection with aging categories

## 6. Notifications and reminders
- [ ] In-app notifications
- [ ] Email/SMS/WhatsApp providers abstraction
- [ ] Reminder schedule starting 5 days before due date
- [ ] Daily notifications until due date
- [ ] Overdue notifications for client and admin
- [ ] Notification delivery logs and retry logic

## 7. Reporting and exports
- [ ] Customer, loan, payment, and overdue reports
- [ ] PDF, Excel, Word, and CSV export generation
- [ ] Backend-generated reports only
- [ ] Report access restricted to authorized admins

## 8. Security monitoring
- [ ] Security events model and event types
- [ ] Failed login detection and rate limiting
- [ ] Session revocation
- [ ] Account suspension/reactivation logic
- [ ] Security alerts after suspicious activity
- [ ] Audit log append-only flow

## 9. Offline and PWA requirements
- [ ] IndexedDB offline cache for safe read-only data
- [ ] Offline queue for allowed actions
- [ ] Sync engine after reconnect
- [ ] Duplicate action protection and idempotency keys
- [ ] No offline-authoritative financial transactions

## 10. Database and advanced backend requirements
- [ ] PostgreSQL schema finalization
- [ ] Prisma migrations
- [ ] Seed scripts for demo users and loan scenarios
- [ ] Indexes for email, phone, national ID, due date, status, and events
- [ ] Decimal-based money values only
- [ ] Transactional financial operations

## 11. Testing
- [ ] Auth tests
- [ ] Authorization tests
- [ ] Loan tests
- [ ] Payment tests
- [ ] Offline queue tests
- [ ] Security tests

## 12. Deployment and production readiness
- [ ] Replace all demo credentials before production
- [ ] Configure real secret management
- [ ] Production database and environment setup
- [ ] HTTPS and secure cookie/token configuration
- [ ] Real provider integration for KYC/email/SMS/WhatsApp
- [ ] Review and finalize security policies

---

## Current status
The repository now has a working foundation and verified build/test state, but the full production loan-management feature set still remains to be implemented.
