export type UserRole = "ADMIN" | "CLIENT";

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  phone: string;
  nationalId?: string;
  address?: string;
  status: "ACTIVE" | "SUSPENDED";
  createdAt: string;
}

export type LoanStatus =
  | "APPLICATION"
  | "PENDING_REVIEW"
  | "APPROVED"
  | "ACTIVE"
  | "COMPLETED"
  | "REJECTED"
  | "CANCELLED"
  | "DEFAULTED";

export type InterestMethod = "FLAT" | "REDUCING_BALANCE";
export type PaymentFrequency = "WEEKLY" | "BIWEEKLY" | "MONTHLY" | "CUSTOM";
export type RepaymentStatus = "UPCOMING" | "DUE" | "PAID" | "PARTIALLY_PAID" | "OVERDUE";
export type PaymentMethod = "CASH" | "BANK_TRANSFER" | "MOBILE_MONEY" | "OTHER";

export interface Loan {
  id: string;
  loanNumber: string;
  clientId: string;
  clientName: string;
  principalAmount: number;
  interestRate: number;
  interestMethod: InterestMethod;
  repaymentPeriod: number;
  paymentFrequency: PaymentFrequency;
  startDate: string;
  endDate: string;
  penaltyRate: number;
  status: LoanStatus;
  totalInterest: number;
  totalPenalties: number;
  totalPaid: number;
  outstandingPrincipal: number;
  outstandingBalance: number;
  daysOverdue: number;
  notes?: string;
  createdAt: string;
}

export interface RepaymentSchedule {
  id: string;
  loanId: string;
  paymentNumber: number;
  dueDate: string;
  amountDue: number;
  principalAmount: number;
  interestAmount: number;
  penaltyAmount: number;
  amountPaid: number;
  paymentDate?: string;
  remainingBalance: number;
  status: RepaymentStatus;
}

export interface Payment {
  id: string;
  loanId: string;
  loanNumber: string;
  clientName: string;
  amount: number;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  reference: string;
  notes?: string;
  principalComponent: number;
  interestComponent: number;
  penaltyComponent: number;
}

export interface AuditLog {
  id: string;
  userId: string;
  userEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
  ipAddress: string;
  createdAt: string;
}

export interface Notification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: "LOAN_APPROVED" | "PAYMENT_DUE" | "PAYMENT_RECEIVED" | "OVERDUE" | "LOAN_COMPLETED" | "INFO";
  read: boolean;
  createdAt: string;
}

export interface DashboardStats {
  totalClients: number;
  activeLoans: number;
  pendingLoans: number;
  completedLoans: number;
  overdueLoans: number;
  totalLoaned: number;
  totalRepaid: number;
  totalOutstanding: number;
  totalInterest: number;
  totalPenalties: number;
}
