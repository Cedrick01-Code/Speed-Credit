/**
 * Shapes returned by the Speed Credit API (see Backend/src/routes/*).
 * Money is a plain number of whole RWF; dates are ISO strings.
 */

export type UserRole = "CLIENT" | "LOAN_ADMIN" | "SECURITY_ADMIN"

export type UserStatus = "PENDING" | "ACTIVE" | "SUSPENDED" | "LOCKED"

/** What /auth/login, /auth/me and /security/users expose about an account. */
export interface ApiUser {
  id: string
  email: string | null
  phone: string | null
  fullName: string | null
  nationalId?: string | null
  address?: string | null
  district?: string | null
  sector?: string | null
  lat?: number | null
  lng?: number | null
  lastLocationVerifiedAt?: string | null
  role: UserRole
  status: UserStatus
  mfaEnabled?: boolean
  firstLoginAt?: string | null
  lastLoginAt?: string | null
  createdAt?: string
}

export type LoanStatus =
  | "APPLICATION"
  | "PENDING_REVIEW"
  | "APPROVED"
  | "ACTIVE"
  | "OVERDUE"
  | "COMPLETED"
  | "REJECTED"
  | "CANCELLED"
  | "DEFAULTED"

export type ApplicationStatus = "SUBMITTED" | "UNDER_REVIEW" | "APPROVED" | "REJECTED"
export type KycStatus = "NOT_STARTED" | "VERIFIED" | "FAILED"
export type InterestMethod = "FLAT" | "REDUCING_BALANCE"
export type PaymentFrequency = "WEEKLY" | "BIWEEKLY" | "MONTHLY"
export type RepaymentStatus =
  | "UPCOMING"
  | "DUE"
  | "PAID"
  | "PARTIALLY_PAID"
  | "OVERDUE"
  | "PAYMENT_UNDER_REVIEW"
export type PaymentMethod = "CASH" | "BANK_TRANSFER" | "MOBILE_MONEY" | "OTHER"
export type PaymentSubmissionStatus = "PENDING_REVIEW" | "APPROVED" | "REJECTED" | "RESUBMITTED"
export type TransactionType =
  | "DISBURSEMENT"
  | "REPAYMENT"
  | "PENALTY"
  | "ADJUSTMENT"
  | "REVERSAL"
  | "INTEREST"

export interface ApiLoan {
  id: string
  loanNumber: string
  clientId: string
  applicationId: string
  principalAmount: number
  interestRate: number
  interestMethod: InterestMethod
  repaymentPeriod: number
  paymentFrequency: PaymentFrequency
  penaltyRate: number
  startDate: string
  endDate: string
  status: LoanStatus
  totalInterest: number
  totalPenalties: number
  totalPaid: number
  outstandingBalance: number
  approvedAt?: string | null
  disbursedAt?: string | null
  defaultedAt?: string | null
  notes?: string | null
  createdAt: string
}

export interface ApiSchedule {
  id: string
  loanId: string
  installmentNumber: number
  dueDate: string
  amountDue: number
  principalAmount: number
  interestAmount: number
  penaltyAmount: number
  amountPaid: number
  remainingBalance: number
  status: RepaymentStatus
  paidAt?: string | null
}

export interface ApiTransaction {
  id: string
  loanId: string
  scheduleId?: string | null
  type: TransactionType
  amount: number
  reference?: string | null
  reason?: string | null
  createdBy?: string | null
  createdAt: string
}

export interface ApiApplication {
  id: string
  reference: string
  clientId: string
  fullName: string
  nationalId: string
  phone?: string | null
  email?: string | null
  address?: string | null
  principalAmount: number
  repaymentPeriod: number
  paymentFrequency: PaymentFrequency
  purpose?: string | null
  status: ApplicationStatus
  kycStatus: KycStatus
  kycProvider?: string | null
  kycReference?: string | null
  kycMessage?: string | null
  reviewNote?: string | null
  reviewedAt?: string | null
  createdAt: string
}

export interface ApiPaymentSubmission {
  id: string
  loanId: string
  scheduleId: string
  clientId: string
  amount: number
  paymentDate: string
  method: PaymentMethod
  carrier?: string | null
  reference?: string | null
  evidenceUrl?: string | null
  evidenceFileName?: string | null
  evidenceMimeType?: string | null
  notes?: string | null
  status: PaymentSubmissionStatus
  reviewedBy?: string | null
  reviewedAt?: string | null
  rejectionReason?: string | null
  createdAt: string
}

export interface ApiNotification {
  id: string
  userId: string
  title: string
  message: string
  type:
    | "LOAN_APPROVED"
    | "LOAN_APPLICATION_SUBMITTED"
    | "PAYMENT_DUE"
    | "PAYMENT_RECEIVED"
    | "OVERDUE"
    | "LOAN_COMPLETED"
    | "INFO"
  read: boolean
  loanId?: string | null
  entityType?: string | null
  entityId?: string | null
  createdAt: string
}

/** GET /client/loans/:id/eligible-installments */
export interface ApiEligibleInstallment {
  id: string
  paymentNumber: number
  dueDate: string
  amountDue: number
  principalAmount: number
  interestAmount: number
  penaltyAmount: number
  amountPaid: number
  remainingBalance: number
  status: RepaymentStatus
  hasPendingSubmission: boolean
  pendingAmount: number
  availableAmount: number
}

/** GET /admin/dashboard */
export interface ApiDashboardStats {
  totalClients: number
  activeLoans: number
  pendingLoans: number
  completedLoans: number
  overdueLoans: number
  totalLoaned: number
  totalRepaid: number
  totalOutstanding: number
  totalInterest: number
  totalPenalties: number
  disbursements: number
}

/** GET /admin/overdue and GET /client/overdue-summary share this row shape. */
export interface ApiOverdueRow {
  id: string
  loanId?: string
  loanNumber: string
  installmentNumber: number
  dueDate: string
  amountDue?: number
  remainingBalance: number
  penaltyAmount: number
  status: RepaymentStatus
  daysOverdue: number
  clientName?: string
  clientEmail?: string | null
  clientPhone?: string | null
  hasPendingReview?: boolean
}

/** Loan rows always arrive with their schedule/transaction edges attached. */
export interface ApiLoanWithSchedules extends ApiLoan {
  schedules: ApiSchedule[]
  transactions?: ApiTransaction[]
}

export interface ApiLoanDetail extends ApiLoanWithSchedules {
  client: { id: string; fullName: string | null; email: string | null; phone: string | null }
  payments: ApiPaymentSubmission[]
  application?: ApiApplication | null
}

export interface ApiClientRow {
  id: string
  fullName: string | null
  email: string | null
  phone: string | null
  nationalId: string | null
  address: string | null
  status: UserStatus
  createdAt: string
  lastLoginAt: string | null
  firstLoginAt: string | null
  _count?: { loans: number }
}

export interface ApiClientDetail extends ApiClientRow {
  suspensionReason?: string | null
  suspendedAt?: string | null
  loans: ApiLoanWithSchedules[]
  paymentSubmissions: ApiPaymentSubmission[]
  applications: ApiApplication[]
}

/** POST /admin/payment-evidence/:id/approve result (ledger allocation + the submission it settled). */
export interface ApiPaymentAllocation {
  appliedTotal: number
  surplus: number
  touched: { id: string; number: number; applied: number }[]
  submissionId: string
  amount: number
}
