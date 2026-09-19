import type { LoanStatus, RepaymentStatus } from "../../types";

const loanStatusConfig: Record<LoanStatus, { label: string; className: string }> = {
  APPLICATION: { label: "Application", className: "bg-blue-500/15 text-blue-400 border-blue-500/30" },
  PENDING_REVIEW: { label: "Pending Review", className: "bg-amber-500/15 text-amber-400 border-amber-500/30" },
  APPROVED: { label: "Approved", className: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30" },
  ACTIVE: { label: "Active", className: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30" },
  COMPLETED: { label: "Completed", className: "bg-indigo-500/15 text-indigo-400 border-indigo-500/30" },
  REJECTED: { label: "Rejected", className: "bg-red-500/15 text-red-400 border-red-500/30" },
  CANCELLED: { label: "Cancelled", className: "bg-slate-500/15 text-slate-400 border-slate-500/30" },
  DEFAULTED: { label: "Defaulted", className: "bg-red-700/15 text-red-500 border-red-700/30" },
};

const repaymentStatusConfig: Record<RepaymentStatus, { label: string; className: string }> = {
  UPCOMING: { label: "Upcoming", className: "bg-slate-500/15 text-slate-400 border-slate-500/30" },
  DUE: { label: "Due", className: "bg-amber-500/15 text-amber-400 border-amber-500/30" },
  PAID: { label: "Paid", className: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30" },
  PARTIALLY_PAID: { label: "Partial", className: "bg-blue-500/15 text-blue-400 border-blue-500/30" },
  OVERDUE: { label: "Overdue", className: "bg-red-500/15 text-red-400 border-red-500/30" },
};

export function LoanStatusBadge({ status }: { status: LoanStatus }) {
  const cfg = loanStatusConfig[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium border rounded-full ${cfg.className}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-80" />
      {cfg.label}
    </span>
  );
}

export function RepaymentStatusBadge({ status }: { status: RepaymentStatus }) {
  const cfg = repaymentStatusConfig[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium border rounded-full ${cfg.className}`}>
      {cfg.label}
    </span>
  );
}

export function ClientStatusBadge({ status }: { status: "ACTIVE" | "SUSPENDED" }) {
  return status === "ACTIVE"
    ? <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium border rounded-full bg-emerald-500/15 text-emerald-400 border-emerald-500/30"><span className="w-1.5 h-1.5 rounded-full bg-current" />Active</span>
    : <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium border rounded-full bg-red-500/15 text-red-400 border-red-500/30"><span className="w-1.5 h-1.5 rounded-full bg-current" />Suspended</span>;
}
