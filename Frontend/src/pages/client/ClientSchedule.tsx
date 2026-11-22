import { useState } from "react"
import { useApiData } from "../../hooks/useApi"
import { formatRWF, formatDate } from "../../utils/format"
import { RepaymentStatusBadge } from "../../components/ui/Badge"
import type {
  ApiLoanWithSchedules,
  ApiSchedule,
} from "../../types"
import {
  CalendarDays,
  BarChart3,
  Menu,
  AlertCircle,
  Loader2,
  ChevronDown,
} from "lucide-react"

type ScheduleRow = ApiSchedule & { loanNumber: string; loanId: string }

export default function ClientSchedule() {
  const loans = useApiData<ApiLoanWithSchedules[]>("/api/v1/client/loans")
  const [selectedLoanId, setSelectedLoanId] = useState<string>("")
  const [view, setView] = useState("table")

  // A selected loan is re-read from its own endpoint so the statuses shown here
  // are always the latest; otherwise every schedule is flattened from the list.
  const detail = useApiData<ApiLoanWithSchedules>(
    selectedLoanId ? `/api/v1/client/loans/${selectedLoanId}` : null,
    undefined,
    [selectedLoanId],
  )

  if (loans.loading && !loans.data) {
    return (
      <div className="flex items-center gap-3 text-slate-400 text-sm py-16 justify-center">
        <Loader2 size={16} className="animate-spin" /> Loading your schedule…
      </div>
    )
  }

  if (loans.error) {
    return (
      <div className="bg-[#111827] border border-red-500/30 rounded-2xl p-6 flex items-start gap-3">
        <AlertCircle size={18} className="text-red-400 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-slate-200 font-medium text-sm">
            Could not load your schedule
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

  const allLoans = loans.data ?? []
  const rows: ScheduleRow[] =
    selectedLoanId && detail.data
      ? detail.data.schedules.map((s) => ({
          ...s,
          loanNumber: detail.data!.loanNumber,
          loanId: detail.data!.id,
        }))
      : allLoans.flatMap((loan) =>
          loan.schedules.map((s) => ({
            ...s,
            loanNumber: loan.loanNumber,
            loanId: loan.id,
          })),
        )

  const selectedLoan = allLoans.find((l) => l.id === selectedLoanId)
  const subtitle = selectedLoan
    ? `${selectedLoan.loanNumber} — ${selectedLoan.repaymentPeriod}-month schedule`
    : allLoans.length > 0
      ? `All ${allLoans.length} loan${allLoans.length !== 1 ? "s" : ""} on your account`
      : "No active loan schedule found."

  const maxAmount = rows.reduce((max, r) => Math.max(max, r.amountDue), 0)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl md:text-3xl text-slate-100 mb-1">
          Repayment Schedule
        </h1>
        <p className="text-slate-500 text-sm">{subtitle}</p>
      </div>

      {allLoans.length > 0 && (
        <div className="relative max-w-md">
          <select
            value={selectedLoanId}
            onChange={(e) => setSelectedLoanId(e.target.value)}
            className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-emerald-500/50 appearance-none pr-10"
          >
            <option value="">All loans</option>
            {allLoans.map((loan) => (
              <option key={loan.id} value={loan.id}>
                {loan.loanNumber} — {formatRWF(loan.outstandingBalance)}{" "}
                outstanding
              </option>
            ))}
          </select>
          <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" size={16} />
        </div>
      )}

      {selectedLoanId && detail.loading && !detail.data ? (
        <div className="flex items-center gap-3 text-slate-400 text-sm py-10 justify-center">
          <Loader2 size={16} className="animate-spin" /> Loading this loan's
          schedule…
        </div>
      ) : selectedLoanId && detail.error ? (
        <div className="bg-[#111827] border border-red-500/30 rounded-2xl p-6 flex items-start gap-3">
          <AlertCircle size={18} className="text-red-400 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-slate-200 font-medium text-sm">
              Could not load this loan
            </p>
            <p className="text-slate-500 text-sm mt-1">{detail.error}</p>
            <button
              onClick={() => void detail.reload()}
              className="mt-3 text-xs text-emerald-400 hover:text-emerald-300 transition-colors"
            >
              Try again
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* View Toggle */}
          <div className="flex flex-col sm:flex-row gap-2 mb-4">
            <button
              onClick={() => setView("table")}
              disabled={view === "table"}
              className={`flex-1 flex items-center justify-center gap-2 px-4 py-2.5 md:py-3 rounded-xl transition-colors font-medium ${
                view === "table"
                  ? "bg-emerald-500 text-white"
                  : "text-slate-400 hover:text-slate-200 hover:bg-white/5"
              }`}
            >
              <Menu size={14} className="text-emerald-400" /> Table View
            </button>
            <button
              onClick={() => setView("bar")}
              disabled={view === "bar"}
              className={`flex-1 flex items-center justify-center gap-2 px-4 py-2.5 md:py-3 rounded-xl transition-colors font-medium ${
                view === "bar"
                  ? "bg-emerald-500 text-white"
                  : "text-slate-400 hover:text-slate-200 hover:bg-white/5"
              }`}
            >
              <BarChart3 size={14} className="text-emerald-400" /> Bar View
            </button>
          </div>

          {rows.length === 0 ? (
            <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-8 md:p-12 text-center">
              <CalendarDays size={24} className="text-slate-600 mx-auto mb-3" />
              <p className="text-slate-400">No schedule available.</p>
            </div>
          ) : view === "bar" ? (
            <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-4 md:p-6 space-y-3">
              {rows.map((row) => (
                <div key={row.id} className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-mono">
                      {row.loanNumber} · #{row.installmentNumber} ·{" "}
                      {formatDate(row.dueDate)}
                    </span>
                    <RepaymentStatusBadge status={row.status} />
                  </div>
                  <div className="h-6 bg-[#0d1626] border border-[#1e2d45] rounded-lg overflow-hidden">
                    <div
                      className={`h-full ${
                        row.status === "PAID"
                          ? "bg-gradient-to-r from-emerald-700 to-emerald-500"
                          : row.status === "OVERDUE"
                            ? "bg-gradient-to-r from-red-700 to-red-500"
                            : "bg-gradient-to-r from-amber-700 to-amber-500"
                      }`}
                      style={{
                        width: `${maxAmount > 0 ? Math.max((row.amountDue / maxAmount) * 100, 4) : 4}%`,
                      }}
                    />
                  </div>
                  <p className="text-xs font-mono text-slate-400">
                    {formatRWF(row.amountDue)} due ·{" "}
                    {formatRWF(row.remainingBalance)} remaining
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[700px]">
                  <thead>
                    <tr className="border-b border-[#1e2d45]">
                      {[
                        "Loan",
                        "#",
                        "Due Date",
                        "Amount Due",
                        "Principal",
                        "Interest",
                        "Penalty",
                        "Paid",
                        "Balance",
                        "Status",
                      ].map((h) => (
                        <th
                          key={h}
                          className="text-left px-4 py-3 text-xs text-slate-500 uppercase tracking-wider font-medium whitespace-nowrap"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr
                        key={row.id}
                        className={`border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02] transition-colors ${
                          row.status === "OVERDUE"
                            ? "bg-red-500/5"
                            : row.status === "DUE"
                              ? "bg-amber-500/5"
                              : ""
                        }`}
                      >
                        <td className="px-4 py-3 text-slate-500 font-mono text-xs">
                          {row.loanNumber}
                        </td>
                        <td className="px-4 py-3 text-slate-500 font-mono">
                          {row.installmentNumber}
                        </td>
                        <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                          {formatDate(row.dueDate)}
                        </td>
                        <td className="px-4 py-3 font-mono font-medium text-slate-200">
                          {formatRWF(row.amountDue)}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-400">
                          {formatRWF(row.principalAmount)}
                        </td>
                        <td className="px-4 py-3 font-mono text-amber-400/80">
                          {formatRWF(row.interestAmount)}
                        </td>
                        <td className="px-4 py-3 font-mono text-red-400/80">
                          {formatRWF(row.penaltyAmount)}
                        </td>
                        <td className="px-4 py-3 font-mono text-emerald-400">
                          {formatRWF(row.amountPaid)}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-300">
                          {formatRWF(row.remainingBalance)}
                        </td>
                        <td className="px-4 py-3">
                          <RepaymentStatusBadge status={row.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
