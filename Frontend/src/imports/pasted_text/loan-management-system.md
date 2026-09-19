# Build a Complete Loan Management System name is speed credit

Build a production-ready, responsive **Loan Management System** with three major areas:

1. **Public Homepage**
2. **Client Portal**
3. **Admin Portal**

The system must have a complete authentication flow, role-based access control, client management, loan management, repayment tracking, overdue tracking, penalties, interest configuration, and outstanding-balance calculations.  Build prototype for client

---

# 1. Recommended Technology Stack

Use:

### Frontend

* React
* TypeScript
* Vite
* React Router
* Tailwind CSS
* Lucide React icons
* TanStack Query for API/server state
* Recharts for dashboard charts
* React Hook Form + Zod for forms

### Backend

* Node.js
* Express.js
* TypeScript
* REST API
* JWT authentication
* bcrypt/argon2 password hashing
* Zod validation

### Database

Use PostgreSQL with Prisma ORM.

### Security

Implement:

* Password hashing
* JWT access/refresh authentication
* Role-based authorization
* Protected API routes
* Input validation
* Rate limiting
* CORS configuration
* Secure HTTP headers
* Audit logging
* Session/token expiration
* Server-side authorization checks
* Never trust role information sent by the frontend

Use environment variables for secrets and database credentials.

---

# 2. User Roles

Create two primary roles:

```text
ADMIN
CLIENT
```

The system must enforce role-based access.

### ADMIN

Can:

* Login
* View dashboard
* Create clients
* View clients
* Edit clients
* Suspend clients
* Create loans
* Approve loans
* Reject loans
* View active loans
* Record repayments
* View repayment history
* Configure interest
* Configure penalties
* Monitor overdue loans
* View 30/60/90+ day overdue categories
* View outstanding balances
* Generate reports
* View audit logs

### CLIENT

Can:

* Sign up
* Login
* Complete profile
* View personal information
* View loan status
* View loan details
* View repayment schedule
* View payment history
* View outstanding balance
* View interest
* View penalties
* View overdue status
* View notifications

A client must NEVER be able to access another client's information.

---

# 3. Public Homepage

Create a professional financial/loan-service homepage.

Design style:

* Modern
* Clean
* Professional
* Responsive
* Mobile-first
* Trustworthy
* Modern cards
* Subtle animations
* Clear typography
* Accessible UI

Homepage sections:

## Navbar

Include:

```text
Logo
Home
How It Works
Loan Services
About
Contact
Login
Get Started
```

On mobile, use a hamburger menu.

---

# Hero Section

Create a strong hero section:

```text
Simple, Transparent Loan Management

Manage your loans, repayments, interest and balances
from one secure platform.

[Apply for a Loan]
[Login]
```

Include a professional financial illustration/dashboard visual.

Do not make false claims such as "guaranteed approval" or "instant loans."

---

# How It Works

Show:

```text
1. Create an Account
2. Submit Your Information
3. Loan Review
4. Loan Approval
5. Receive Loan
6. Make Scheduled Repayments
```

Use attractive cards/icons.

---

# Loan Services

Show examples:

* Personal Loans
* Business Loans
* Short-Term Loans
* Flexible Repayment Plans

Make the actual services configurable by the admin instead of hard-coding financial promises.

---

# Transparency Section

Explain that clients can see:

* Loan amount
* Interest
* Repayment schedule
* Payments
* Penalties
* Outstanding balance
* Due dates
* Overdue status

---

# Security Section

Explain:

* Secure authentication
* Protected client accounts
* Encrypted passwords
* Role-based access
* Secure data handling

Do not claim certifications that have not actually been implemented.

---

# Contact Section

Include:

```text
Phone
Email
Address
Business hours
Contact form
```

Make these configurable through environment/configuration where practical.

---

# Footer

Include:

```text
Company
Services
Help
Contact
Privacy Policy
Terms
Login
Register
```

---

# 4. Authentication System

Create a complete authentication flow.

Routes:

```text
/login
/signup
/forgot-password
/reset-password
```

Optional:

```text
/verify-email
```

---

# Client Signup

Create a registration form containing:

```text
Full Name
National ID
Phone Number
Email
Address
Password
Confirm Password
Accept Terms
```

Validation:

* Required fields
* Valid phone format
* Valid email
* Password strength
* Password confirmation
* National ID validation rules should be configurable
* Prevent duplicate email
* Prevent duplicate National ID
* Prevent duplicate phone number where appropriate

After signup:

```text
Signup
 ↓
Account Created
 ↓
Login
 ↓
Client Dashboard
```

Do not automatically approve a loan merely because the user created an account.

---

# Client Login

Client enters:

```text
Email/Phone
Password
```

After successful authentication:

```text
CLIENT → /client/dashboard
```

If an admin logs in:

```text
ADMIN → /admin/dashboard
```

Prevent users from manually changing URLs to access unauthorized dashboards.

---

# 5. Client Dashboard

Create:

```text
/client/dashboard
```

Dashboard cards:

```text
Active Loan
Original Loan Amount
Outstanding Balance
Next Payment
Next Due Date
Days Overdue
```

Example:

```text
Active Loan
RWF 500,000

Outstanding Balance
RWF 325,000

Next Payment
RWF 75,000

Due Date
October 16, 2026

Status
Active
```

---

# Client Loan Details

Route:

```text
/client/loans/:loanId
```

Show:

```text
Loan ID
Original Amount
Interest Rate
Interest Method
Start Date
End Date
Repayment Period
Total Interest
Total Paid
Outstanding Principal
Penalties
Outstanding Balance
Loan Status
```

---

# Client Repayment Schedule

Display a table:

```text
Payment #
Due Date
Amount Due
Principal
Interest
Penalty
Amount Paid
Payment Date
Remaining Balance
Status
```

Statuses:

```text
UPCOMING
DUE
PAID
PARTIALLY_PAID
OVERDUE
```

---

# 6. Admin Authentication

Create a separate protected admin area:

```text
/admin/login
```

Admin must authenticate before accessing any admin page.

Do not allow public signup to create an ADMIN account.

Admin accounts must be created through a secure administrative process or initial seed/setup process.

---

# 7. Admin Dashboard

Route:

```text
/admin/dashboard
```

Create dashboard statistics:

```text
Total Clients
Active Loans
Pending Loans
Completed Loans
Overdue Loans
Total Loaned
Total Repaid
Total Outstanding
Total Interest
Total Penalties
```

Add charts:

### Loan Status

```text
Active
Pending
Completed
Overdue
Rejected
```

### Repayment Performance

Show monthly:

```text
Expected Payments
Actual Payments
Outstanding
```

### Overdue Distribution

Show:

```text
Current
1–29 Days
30–59 Days
60–89 Days
90+ Days
```

---

# 8. Client Management

Admin route:

```text
/admin/clients
```

Features:

* Search clients
* Filter clients
* Pagination
* View client
* Edit client
* Suspend client
* Reactivate client
* View client's loans
* View repayment history

Client table:

```text
Name
National ID
Phone
Email
Address
Active Loans
Outstanding Balance
Status
Created Date
Actions
```

---

# 9. Client Profile

Admin route:

```text
/admin/clients/:clientId
```

Show:

```text
Personal Information
Loan Summary
Payment History
Outstanding Balance
Overdue Information
Account Status
Audit History
```

---

# 10. Loan Creation

Admin route:

```text
/admin/loans/create
```

Form:

```text
Select Client
Loan Amount
Repayment Period
Interest Rate
Interest Method
Start Date
End Date
Payment Frequency
Penalty Rate
Notes
```

Payment frequency should support:

```text
WEEKLY
BIWEEKLY
MONTHLY
CUSTOM
```

The system should calculate the proposed repayment schedule automatically.

---

# 11. Loan Lifecycle

Implement:

```text
APPLICATION
 ↓
PENDING_REVIEW
 ↓
APPROVED
 ↓
ACTIVE
 ↓
COMPLETED
```

Alternative states:

```text
REJECTED
CANCELLED
DEFAULTED
```

Do not allow invalid state transitions.

For example:

```text
COMPLETED → ACTIVE
```

should not happen without an explicit administrative action and audit record.

---

# 12. Loan Database Model

Create a Loan model similar to:

```text
Loan
- id
- clientId
- loanNumber
- principalAmount
- interestRate
- interestMethod
- repaymentPeriod
- paymentFrequency
- startDate
- endDate
- penaltyRate
- status
- totalInterest
- totalPenalties
- totalPaid
- outstandingPrincipal
- outstandingBalance
- createdAt
- updatedAt
```

Do not store calculated financial values blindly if they can become inconsistent.

Where appropriate, calculate balances from immutable financial transactions and/or maintain derived values with reliable reconciliation.

---

# 13. Repayment Model

Create:

```text
Repayment
- id
- loanId
- paymentNumber
- dueDate
- amountDue
- principalAmount
- interestAmount
- penaltyAmount
- amountPaid
- paymentDate
- status
- createdAt
- updatedAt
```

Support:

```text
PAID
PARTIALLY_PAID
UNPAID
OVERDUE
```

---

# 14. Interest Calculation

IMPORTANT:

Do NOT assume that every loan uses the same interest calculation.

Create a configurable interest system.

Support at minimum:

```text
FLAT
REDUCING_BALANCE
```

The admin should select the method when creating/configuring a loan.

Create a dedicated calculation service:

```text
calculateInterest()
calculatePaymentSchedule()
calculateOutstandingBalance()
```

All financial calculations must happen on the backend.

Never rely on frontend calculations for authoritative balances.

---

# 15. Penalty Calculation

Create configurable late-payment penalties.

Fields:

```text
Penalty Type
Penalty Rate
Grace Period
Calculation Frequency
Maximum Penalty
```

Example configuration:

```text
Grace Period: 0 days
Penalty Rate: 2% per month
```

But do not assume this is the actual business rule.

The administrator must be able to configure the applicable rules.

Clearly separate:

```text
Principal
Interest
Penalty
Fees
```

Do not combine them into one unexplained number.

---

# 16. Overdue Tracking

Automatically calculate:

```text
daysOverdue
```

based on the repayment due date and applicable current date.

Categories:

```text
CURRENT
1–29 DAYS
30–59 DAYS
60–89 DAYS
90+ DAYS
```

Display these categories in the admin dashboard.

Example:

```text
Jean Claude
35 Days Overdue
Outstanding: RWF 150,000
```

---

# 17. Outstanding Balance

Create a reliable backend calculation:

```text
Outstanding Balance =
Remaining Principal
+ Accrued Interest
+ Applicable Penalties
+ Applicable Fees
```

The exact components must depend on the loan agreement and configured rules.

Show the components separately.

Example:

```text
Original Principal       RWF 500,000
Principal Paid           RWF 200,000
Remaining Principal      RWF 300,000

Accrued Interest         RWF 20,000
Penalties                RWF 5,000

Outstanding Balance      RWF 325,000
```

---

# 18. Repayment Recording

Admin should have:

```text
Record Payment
```

Form:

```text
Loan
Payment Amount
Payment Date
Payment Method
Reference Number
Notes
```

Payment methods:

```text
CASH
BANK_TRANSFER
MOBILE_MONEY
OTHER
```

When a payment is recorded:

1. Validate the loan.
2. Validate the payment amount.
3. Create an immutable payment transaction.
4. Apply payment according to the configured allocation rules.
5. Update repayment status.
6. Recalculate outstanding balance.
7. Recalculate overdue status.
8. Create an audit log.
9. Notify the client where notifications are enabled.

Never simply overwrite historical payments.

---

# 19. Payment Allocation

Create a configurable payment allocation strategy.

For example:

```text
Penalty
↓
Fees
↓
Interest
↓
Principal
```

But make this configurable because the actual business/legal agreement may require another order.

---

# 20. Notifications

Create a notification system.

Client notifications:

```text
Loan Approved
Payment Due Soon
Payment Received
Payment Overdue
30 Days Overdue
60 Days Overdue
90+ Days Overdue
Loan Completed
```

Create notification preferences.

Do not send real SMS/email until provider credentials are configured.

Create provider interfaces so services can later be added:

```text
EmailProvider
SMSProvider
```

---

# 21. Admin Loan Table

Create:

```text
/admin/loans
```

Columns:

```text
Loan Number
Client
Principal
Interest
Outstanding
Start Date
End Date
Days Overdue
Status
Actions
```

Filters:

```text
All
Pending
Active
Completed
Overdue
Rejected
Defaulted
```

---

# 22. Reports

Create:

```text
/admin/reports
```

Reports:

```text
Loan Portfolio
Outstanding Balances
Repayments
Overdue Loans
Interest Earned
Penalties
Client Activity
Monthly Performance
```

Add date filtering:

```text
Today
This Week
This Month
Last Month
Custom Range
```

Allow CSV export.

---

# 23. Audit Logs

Every important administrative action must be recorded.

Examples:

```text
Admin logged in
Client created
Client edited
Loan created
Loan approved
Loan rejected
Payment recorded
Loan modified
Penalty configuration changed
Client suspended
```

Audit model:

```text
AuditLog
- id
- userId
- action
- entityType
- entityId
- metadata
- ipAddress
- userAgent
- createdAt
```

Never expose sensitive authentication secrets in audit logs.

---

# 24. Admin Navigation

Create a professional sidebar:

```text
Dashboard

Clients
Loans
Repayments
Overdue
Reports

Interest & Penalties
Notifications

Audit Logs
Settings
```

Admin profile menu:

```text
Profile
Security
Logout
```

---

# 25. Client Navigation

Create:

```text
Dashboard
My Loans
Repayment Schedule
Payment History
Notifications
Profile
Security
Logout
```

---

# 26. Database Relationships

Use proper relational relationships:

```text
User
 │
 ├── ClientProfile
 │
 └── AuditLogs

Client
 │
 └── Loans
      │
      ├── Repayments
      │
      ├── PaymentSchedule
      │
      └── LoanTransactions
```

Use foreign keys and indexes.

Important indexes:

```text
User.email
User.phone
Client.nationalId
Loan.loanNumber
Loan.clientId
Loan.status
Repayment.loanId
Repayment.dueDate
```

---

# 27. Financial Transaction Ledger

For financial correctness, create a transaction/ledger model rather than relying only on mutable totals.

Example:

```text
LoanTransaction
- id
- loanId
- type
- amount
- principalComponent
- interestComponent
- penaltyComponent
- reference
- transactionDate
- createdAt
```

Transaction types:

```text
LOAN_DISBURSEMENT
REPAYMENT
INTEREST_ACCRUAL
PENALTY_ACCRUAL
ADJUSTMENT
REVERSAL
```

Never delete financial transactions.

If a mistake occurs, create a reversal/adjustment transaction and record the reason.

---

# 28. Security Requirements

Implement:

### Authentication

* Secure password hashing
* JWT
* Refresh token rotation where applicable
* Token expiration
* Logout/revocation strategy

### Authorization

Every backend endpoint must verify:

```text
Authenticated user
+
Correct role
+
Resource ownership
```

### Validation

Validate all input on the server.

### Rate Limiting

Apply rate limits to:

```text
Login
Signup
Password Reset
Sensitive Admin APIs
```

### Security Headers

Use Helmet or equivalent.

### CORS

Allow only configured frontend origins.

### Secrets

Use:

```text
DATABASE_URL
JWT_SECRET
JWT_REFRESH_SECRET
FRONTEND_URL
```

Never commit secrets.

---

# 29. UI/UX Requirements

Make the interface look like a real modern financial application.

Use:

* Responsive layouts
* Clean cards
* Data tables
* Status badges
* Charts
* Modal dialogs
* Toast notifications
* Loading skeletons
* Empty states
* Error states
* Confirmation dialogs
* Accessible forms

Use consistent status colors semantically:

```text
Success
Warning
Danger
Information
Neutral
```

Do not rely on color alone; include text/icons.

---

# 30. Mobile Responsiveness

The entire system must work on:

```text
Desktop
Laptop
Tablet
Android
iPhone
```

Tables should become responsive cards or horizontally scrollable containers on small screens.

The admin dashboard should remain usable on mobile.

---

# 31. API Structure

Create APIs similar to:

```text
POST   /api/auth/register
POST   /api/auth/login
POST   /api/auth/logout
POST   /api/auth/refresh
POST   /api/auth/forgot-password
POST   /api/auth/reset-password

GET    /api/clients/me
PUT    /api/clients/me

GET    /api/client/loans
GET    /api/client/loans/:id
GET    /api/client/loans/:id/schedule
GET    /api/client/loans/:id/payments

GET    /api/admin/dashboard
GET    /api/admin/clients
POST   /api/admin/clients
GET    /api/admin/clients/:id
PUT    /api/admin/clients/:id

GET    /api/admin/loans
POST   /api/admin/loans
GET    /api/admin/loans/:id
PUT    /api/admin/loans/:id
POST   /api/admin/loans/:id/approve
POST   /api/admin/loans/:id/reject

GET    /api/admin/repayments
POST   /api/admin/repayments

GET    /api/admin/overdue
GET    /api/admin/reports
GET    /api/admin/audit-logs
```

Use consistent API response formats.

---

# 32. Error Handling

Create centralized backend error handling.

Return appropriate HTTP statuses:

```text
400 Bad Request
401 Unauthorized
403 Forbidden
404 Not Found
409 Conflict
422 Validation Error
429 Too Many Requests
500 Internal Server Error
```

Never expose stack traces or database errors to production users.

---

# 33. Seed Data

Create development seed data.

Create:

```text
1 Admin
5 Clients
Several Loans
Several Repayments
Several Overdue Payments
```

Include examples of:

```text
Current loan
30-day overdue loan
60-day overdue loan
90+ day overdue loan
Completed loan
Partially paid loan
```

Clearly mark seed credentials as development-only and require changing/removing them before production.

---

# 34. Project Structure

Use a clean structure similar to:

```text
loan-management-system/

├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   │   ├── public/
│   │   │   ├── auth/
│   │   │   ├── client/
│   │   │   └── admin/
│   │   ├── layouts/
│   │   ├── hooks/
│   │   ├── services/
│   │   ├── api/
│   │   ├── types/
│   │   └── utils/
│   └── package.json
│
├── backend/
│   ├── src/
│   │   ├── controllers/
│   │   ├── services/
│   │   ├── routes/
│   │   ├── middleware/
│   │   ├── models/
│   │   ├── validators/
│   │   ├── utils/
│   │   └── server.ts
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── seed.ts
│   └── package.json
│
├── README.md
└── .env.example
```

---

# 35. Important Financial Rules

Do NOT make assumptions about the actual company's financial/legal rules.

Make these configurable:

```text
Interest rate
Interest method
Repayment frequency
Grace period
Penalty rate
Penalty calculation frequency
Maximum penalty
Payment allocation order
Loan status rules
Overdue thresholds
```

The system must clearly distinguish:

```text
Loan Principal
Interest
Penalties
Fees
Payments
Outstanding Principal
Outstanding Balance
```

---

# 36. Testing

Create tests for:

### Authentication

```text
Signup
Login
Invalid password
Duplicate email
Unauthorized access
Role protection
```

### Loan calculations

Test:

```text
Principal
Interest
Repayment schedule
Outstanding balance
Partial payments
Full payments
Overdue days
Penalties
30/60/90+ day classifications
```

### Authorization

Verify:

```text
Client A cannot access Client B
Client cannot access admin APIs
Admin can access authorized admin APIs
Unauthenticated users cannot access protected APIs
```

### Financial consistency

Verify that:

```text
Total loan transactions
=
Expected loan balance
```

after payments, adjustments, and reversals.

---

# 37. Final Deliverable

Build the complete working application.

Do not stop at creating pages.

The finished application must include:

```text
PUBLIC WEBSITE
        ↓
SIGN UP / LOGIN
        ↓
ROLE DETECTION
        ↓
 ┌───────────────┐
 │               │
CLIENT         ADMIN
 │               │
 ↓               ↓
Dashboard      Dashboard
My Loans       Clients
Payments       Loans
Schedule       Repayments
Profile        Overdue
Notifications  Reports
               Settings
               Audit Logs
```

All pages must be connected to the backend.

All important data must be persisted in PostgreSQL.

All financial calculations must be performed and validated server-side.

All protected resources must enforce authorization.

Create the database schema, migrations, API endpoints, frontend pages, reusable components, authentication flow, calculation services, seed data, tests, `.env.example`, and README.

Before finishing, run the application, run the tests, fix build errors, fix TypeScript errors, fix API errors, and verify the complete signup → login → client dashboard and admin login → admin dashboard flows.

The final result should feel like a complete real-world loan management platform rather than a static demo.
