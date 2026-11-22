import type {
  LoanStatus,
  RepaymentStatus,
  PaymentSubmissionStatus,
  UserStatus,
} from "../../types"

type BadgeProps = { className?: string }

const loanStatusConfig: Record<LoanStatus, {
  label: string
  className: string
}> = {
  APPLICATION: {
    label: "Application",
    className: "bg-blue-500/15 text-blue-400 border-blue-500/30",
  },
  PENDING_REVIEW: {
    label: "Pending Review",
    className: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  },
  APPROVED: {
    label: "Approved",
    className: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  },
  ACTIVE: {
    label: "Active",
    className: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  },
  OVERDUE: {
    label: "Overdue",
    className: "bg-red-500/15 text-red-400 border-red-500/30",
  },
  COMPLETED: {
    label: "Completed",
    className: "bg-indigo-500/15 text-indigo-400 border-indigo-500/30",
  },
  REJECTED: {
    label: "Rejected",
    className: "bg-red-500/15 text-red-400 border-red-500/30",
  },
  CANCELLED: {
    label: "Cancelled",
    className: "bg-slate-500/15 text-slate-400 border-slate-500/30",
  },
  DEFAULTED: {
    label: "Defaulted",
    className: "bg-red-700/15 text-red-500 border-red-700/30",
  },
}

const repaymentStatusConfig: Record<RepaymentStatus, {
  label: string
  className: string
}> = {
  UPCOMING: {
    label: "Upcoming",
    className: "bg-slate-500/15 text-slate-400 border-slate-500/30",
  },
  DUE: {
    label: "Due",
    className: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  },
  PAID: {
    label: "Paid",
    className: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  },
  PARTIALLY_PAID: {
    label: "Partial",
    className: "bg-blue-500/15 text-blue-400 border-blue-500/30",
  },
  OVERDUE: {
    label: "Overdue",
    className: "bg-red-500/15 text-red-400 border-red-500/30",
  },
  PAYMENT_UNDER_REVIEW: {
    label: "Under Review",
    className: "bg-blue-500/15 text-blue-400 border-blue-500/30",
  },
}

const paymentSubmissionStatusConfig: Record<PaymentSubmissionStatus, {
  label: string
  className: string
  icon: React.ReactNode
}> = {
  PENDING_REVIEW: {
    label: "Pending Review",
    className: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    icon: (
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-80 animate-pulse" />
    ),
  },
  APPROVED: {
    label: "Approved",
    className: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    icon: <span className="w-1.5 h-1.5 rounded-full bg-current" />,
  },
  REJECTED: {
    label: "Rejected",
    className: "bg-red-500/15 text-red-400 border-red-500/30",
    icon: <span className="w-1.5 h-1.5 rounded-full bg-current" />,
  },
  RESUBMITTED: {
    label: "Resubmitted",
    className: "bg-blue-500/15 text-blue-400 border-blue-500/30",
    icon: (
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-80 animate-pulse" />
    ),
  },
}

export function LoanStatusBadge({ status, className }: BadgeProps & { status: LoanStatus }) {
  const cfg = loanStatusConfig[status]
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium border rounded-full ${cfg.className} ${className ?? ""}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-80" />
      {cfg.label}
    </span>
  )
}

export function RepaymentStatusBadge({
  status,
  className,
}: BadgeProps & { status: RepaymentStatus }) {
  const cfg = repaymentStatusConfig[status]
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium border rounded-full ${cfg.className} ${className ?? ""}`}
    >
      {status === "PAYMENT_UNDER_REVIEW" && (
        <span className="w-1.5 h-1.5 rounded-full bg-current opacity-80 animate-pulse" />
      )}
      {cfg.label}
    </span>
  )
}

export function PaymentSubmissionStatusBadge({
  status,
  className,
}: BadgeProps & {
  status: PaymentSubmissionStatus
}) {
  const cfg = paymentSubmissionStatusConfig[status]
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium border rounded-full ${cfg.className} ${className ?? ""}`}
    >
      {cfg.icon}
      {cfg.label}
    </span>
  )
}

const clientStatusConfig: Record<UserStatus, { label: string; className: string }> = {
  ACTIVE: {
    label: "Active",
    className: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  },
  PENDING: {
    label: "Pending",
    className: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  },
  SUSPENDED: {
    label: "Suspended",
    className: "bg-red-500/15 text-red-400 border-red-500/30",
  },
  LOCKED: {
    label: "Locked",
    className: "bg-red-700/15 text-red-500 border-red-700/30",
  },
}

export function ClientStatusBadge({
  status,
  className,
}: BadgeProps & { status: UserStatus }) {
  const cfg = clientStatusConfig[status] ?? clientStatusConfig.ACTIVE
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium border rounded-full ${cfg.className} ${className ?? ""}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {cfg.label}
    </span>
  )
}
