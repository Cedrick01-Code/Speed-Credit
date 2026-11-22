import { Link } from "react-router"
import { useAuth } from "../../contexts/AuthContext"
import { useApiData } from "../../hooks/useApi"
import { formatRWF, formatDate } from "../../utils/format"
import { LoanStatusBadge } from "../../components/ui/Badge"
import type {
  ApiLoanWithSchedules,
  ApiNotification,
  ApiOverdueRow,
} from "../../types"
import {
  CreditCard,
  AlertTriangle,
  AlertCircle,
  Bell,
  ArrowRight,
  TrendingUp,
  Loader2,
} from "lucide-react"

export default function ClientDashboard() {
  const { user } = useAuth()
  const loans = useApiData<ApiLoanWithSchedules[]>("/api/v1/client/loans")
  const overdue = useApiData<ApiOverdueRow[]>("/api/v1/client/overdue-summary")
  const notifications = useApiData<ApiNotification[]>(
    "/api/v1/client/notifications",
  )

  const firstName = user?.fullName?.trim().split(" ")[0] ?? ""
  const unread = (notifications.data ?? []).filter((n) => !n.read).length

  if (loans.loading && !loans.data) {
    return (
      <div className="flex items-center gap-3 text-slate-400 text-sm py-16 justify-center">
        <Loader2 size={16} className="animate-spin" /> Loading your dashboard…
      </div>
    )
  }

  if (loans.error) {
    return (
      <div className="bg-[#111827] border border-red-500/30 rounded-2xl p-6 flex items-start gap-3">
        <AlertCircle size={18} className="text-red-400 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-slate-200 font-medium text-sm">
            Could not load your loans
          </p>
          <p className="text-slate-500 text-sm mt-1">{loans.error}</p>
          <button
            onClick={() => void loans.reload()}
            className="mt-3 text-xs text-emerald-400 hover:text-emerald-300 transition-colors"
          >
            Try again
          </button>
        </div>
      </div>
    )
  }

  const activeLoan = (loans.data ?? []).filter(
    (l) => l.status === "ACTIVE" || l.status === "OVERDUE",
  )[0]

  const overdueRows = activeLoan
    ? (overdue.data ?? []).filter((r) => r.loanNumber === activeLoan.loanNumber)
    : []
  const daysOverdue = overdueRows.reduce(
    (max, row) => Math.max(max, row.daysOverdue),
    0,
  )

  const paidInstallments = activeLoan
    ? activeLoan.schedules.filter((s) => s.status === "PAID").length
    : 0
  const progressPercent =
    activeLoan && activeLoan.schedules.length > 0
      ? Math.round((paidInstallments / activeLoan.schedules.length) * 100)
      : 0

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl md:text-3xl text-slate-100">
          Good morning,
        </h1>
        <p className="text-emerald-400 font-display text-xl md:text-2xl">
          {firstName || "Welcome"}
        </p>
        <p className="text-slate-500 text-sm mt-1">
          Here's a summary of your loan activity.
        </p>
      </div>

      {unread > 0 && (
        <Link
          to="/client/notifications"
          className="flex items-center gap-3 px-4 py-3 bg-amber-500/10 border border-amber-500/30 rounded-xl mb-6 hover:border-amber-500/50 transition-colors group"
        >
          <Bell size={16} className="text-amber-400 flex-shrink-0" />
          <span className="text-sm text-amber-300 flex-1 min-w-0">
            You have {unread} unread notification{unread !== 1 ? "s" : ""}.
          </span>
          <ArrowRight
            size={14}
            className="text-amber-400 group-hover:translate-x-0.5 transition-transform flex-shrink-0"
          />
        </Link>
      )}

      {activeLoan ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
            {[
              {
                label: "Loan Amount",
                value: formatRWF(activeLoan.principalAmount),
                accent: "text-slate-100",
              },
              {
                label: "Outstanding Balance",
                value: formatRWF(activeLoan.outstandingBalance),
                accent: "text-red-400",
              },
              {
                label: "Total Paid",
                value: formatRWF(activeLoan.totalPaid),
                accent: "text-emerald-400",
              },
            ].map(({ label, value, accent }) => (
              <div
                key={label}
                className="bg-[#111827] border border-[#1e2d45] rounded-xl p-4"
              >
                <p className="text-xs text-slate-500 uppercase tracking-wider mb-1.5">
                  {label}
                </p>
                <p
                  className={`text-base md:text-xl font-semibold ${accent}`}
                  style={{ fontFamily: "var(--font-data)" }}
                >
                  {value}
                </p>
              </div>
            ))}
          </div>

          <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-4 md:p-6 mb-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-5 gap-3">
              <div>
                <p className="text-xs text-slate-500 uppercase tracking-wider font-mono mb-1">
                  {activeLoan.loanNumber}
                </p>
                <h2 className="text-slate-100 font-semibold text-lg">
                  Active Loan
                </h2>
              </div>
              <LoanStatusBadge status={activeLoan.status} />
            </div>

            {daysOverdue > 0 && (
              <div className="flex items-center gap-2 px-3 py-2.5 bg-red-500/10 border border-red-500/30 rounded-xl mb-4 text-sm text-red-400">
                <AlertTriangle size={14} className="flex-shrink-0" />
                <span>
                  {overdueRows.length} overdue installment
                  {overdueRows.length !== 1 ? "s" : ""} — up to {daysOverdue}{" "}
                  days past due. Please contact us immediately.
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4 mb-5">
              {[
                {
                  label: "Interest Rate",
                  value: `${activeLoan.interestRate}% p.a. (${
                    activeLoan.interestMethod === "FLAT"
                      ? "Flat"
                      : "Reducing Balance"
                  })`,
                },
                {
                  label: "Repayment Period",
                  value: `${activeLoan.repaymentPeriod} months`,
                },
                {
                  label: "Start Date",
                  value: formatDate(activeLoan.startDate),
                },
                { label: "End Date", value: formatDate(activeLoan.endDate) },
              ].map(({ label, value }) => (
                <div key={label}>
                  <p className="text-xs text-slate-600 uppercase tracking-wider mb-1">
                    {label}
                  </p>
                  <p className="text-sm text-slate-300">{value}</p>
                </div>
              ))}
            </div>

            {activeLoan.schedules.length > 0 && (
              <div className="mb-4">
                <div className="flex justify-between text-xs text-slate-500 mb-1.5">
                  <span>Repayment progress</span>
                  <span>
                    {paidInstallments} of {activeLoan.schedules.length}{" "}
                    installments paid ({progressPercent}%)
                  </span>
                </div>
                <div className="h-2 bg-[#1e2d45] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 rounded-full transition-all"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
            )}

            <div className="border-t border-[#1e2d45] pt-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500 mb-1">
                    Outstanding Balance
                  </p>
                  <p
                    className="text-xl md:text-2xl font-bold text-slate-100"
                    style={{ fontFamily: "var(--font-data)" }}
                  >
                    {formatRWF(activeLoan.outstandingBalance)}
                  </p>
                </div>
                <Link
                  to={`/client/loans/${activeLoan.id}`}
                  className="flex items-center gap-2 px-4 py-2 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-sm rounded-xl hover:bg-emerald-500/20 transition-colors w-full sm:w-auto justify-center"
                >
                  View Details <ArrowRight size={14} />
                </Link>
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-8 md:p-12 text-center mb-6">
          <div className="w-12 h-12 rounded-xl bg-slate-800 flex items-center justify-center mx-auto mb-4">
            <CreditCard size={20} className="text-slate-500" />
          </div>
          <h3 className="text-slate-300 font-semibold mb-2">No Active Loans</h3>
          <p className="text-sm text-slate-500 mb-5">
            You don't have any active loans at the moment.
          </p>
          <Link
            to="/client/apply"
            className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-500 text-white text-sm rounded-xl hover:bg-emerald-400 transition-colors"
          >
            Apply for a Loan <ArrowRight size={14} />
          </Link>
        </div>
      )}

      {overdue.error && (
        <div className="flex items-start gap-2.5 px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-xl text-sm text-red-400">
          <AlertCircle size={14} className="flex-shrink-0 mt-0.5" />
          <span>Could not load your overdue summary: {overdue.error}</span>
        </div>
      )}

      {activeLoan && (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-4 md:p-6">
          <div className="flex items-center gap-2 mb-5">
            <TrendingUp size={16} className="text-emerald-400" />
            <h3 className="text-slate-200 font-semibold">Balance Breakdown</h3>
          </div>
          {[
            {
              label: "Original Principal",
              value: formatRWF(activeLoan.principalAmount),
              color: "text-slate-200",
            },
            {
              label: "Total Interest",
              value: formatRWF(activeLoan.totalInterest),
              color: "text-amber-400",
            },
            {
              label: "Penalties",
              value: formatRWF(activeLoan.totalPenalties),
              color: activeLoan.totalPenalties > 0 ? "text-red-400" : "text-slate-400",
            },
            {
              label: "Total Paid",
              value: formatRWF(activeLoan.totalPaid),
              color: "text-emerald-400",
            },
          ].map(({ label, value, color }) => (
            <div
              key={label}
              className="flex justify-between py-2.5 border-b border-[#1e2d45] last:border-0"
            >
              <span className="text-sm text-slate-400">{label}</span>
              <span
                className={`text-sm font-mono font-medium ${color}`}
                style={{ fontFamily: "var(--font-data)" }}
              >
                {value}
              </span>
            </div>
          ))}
          <div className="mt-4 flex justify-between py-3 bg-emerald-500/10 rounded-xl px-4 border border-emerald-500/20">
            <span className="text-sm font-semibold text-emerald-300">
              Outstanding Balance
            </span>
            <span className="text-sm font-mono font-bold text-emerald-400">
              {formatRWF(activeLoan.outstandingBalance)}
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-3">
            All figures come from your loan account and update after each
            approved payment.
          </p>
        </div>
      )}
    </div>
  )
}
