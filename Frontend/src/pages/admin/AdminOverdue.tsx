import { useMemo } from "react"
import { Link } from "react-router"
import { useApiData } from "../../hooks/useApi"
import type { ApiOverdueRow } from "../../types"
import { formatRWF, formatDate } from "../../utils/format"
import { RepaymentStatusBadge } from "../../components/ui/Badge"
import { AlertTriangle } from "lucide-react"

function overdueCategory(days: number): { label: string; color: string } {
  if (days <= 0) return { label: "Current", color: "text-emerald-400" }
  if (days < 30) return { label: "1–29 Days", color: "text-amber-400" }
  if (days < 60) return { label: "30–59 Days", color: "text-orange-400" }
  if (days < 90) return { label: "60–89 Days", color: "text-red-400" }
  return { label: "90+ Days", color: "text-red-600" }
}

const BUCKETS: { label: string; test: (days: number) => boolean; color: string }[] = [
  {
    label: "1–29 Days",
    test: (d) => d >= 1 && d < 30,
    color: "amber",
  },
  {
    label: "30–59 Days",
    test: (d) => d >= 30 && d < 60,
    color: "orange",
  },
  {
    label: "60–89 Days",
    test: (d) => d >= 60 && d < 90,
    color: "red",
  },
  {
    label: "90+ Days",
    test: (d) => d >= 90,
    color: "red",
  },
]

export default function AdminOverdue() {
  const { data, error, loading, reload } = useApiData<ApiOverdueRow[]>(
    "/api/v1/admin/overdue",
  )

  const rows = data ?? []

  // Buckets below are groupings of the server-provided daysOverdue and
  // remainingBalance values — nothing is recalculated here.
  const bucketed = useMemo(
    () =>
      BUCKETS.map((b) => {
        const inBucket = rows.filter((r) => b.test(r.daysOverdue))
        return {
          ...b,
          count: inBucket.length,
          amount: inBucket.reduce((s, r) => s + r.remainingBalance, 0),
        }
      }),
    [rows],
  )

  const totalOutstanding = rows.reduce((s, r) => s + r.remainingBalance, 0)
  const sorted = [...rows].sort((a, b) => b.daysOverdue - a.daysOverdue)

  return (
    <div className="p-6 md:p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="font-display text-3xl text-slate-100 mb-1">
            Overdue Loans
          </h1>
          <p className="text-slate-500 text-sm">
            {loading
              ? "Loading overdue schedule…"
              : error
                ? "Could not load overdue loans"
                : (
                    <>
                      {rows.length} installments —{" "}
                      <span className="text-red-400 font-mono">
                        {formatRWF(totalOutstanding)}
                      </span>{" "}
                      outstanding
                    </>
                  )}
          </p>
        </div>
        <button
          onClick={() => void reload()}
          className="px-4 py-2 text-xs border border-[#1e2d45] text-slate-400 hover:text-slate-200 rounded-lg transition-colors"
        >
          Refresh
        </button>
      </div>

      {error ? (
        <div className="bg-[#111827] border border-red-500/30 rounded-2xl p-12 text-center">
          <AlertTriangle size={24} className="text-red-400 mx-auto mb-3" />
          <p className="text-slate-300 text-sm mb-1">Request failed</p>
          <p className="text-slate-500 text-xs mb-4">{error}</p>
          <button
            onClick={() => void reload()}
            className="px-4 py-2 text-xs bg-emerald-500 hover:bg-emerald-400 text-white rounded-lg transition-colors"
          >
            Retry
          </button>
        </div>
      ) : loading ? (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-16 flex items-center justify-center">
          <div className="w-8 h-8 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
        </div>
      ) : (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            {bucketed.map(({ label, count, amount, color }) => (
              <div
                key={label}
                className={`bg-[#111827] border rounded-xl p-4 ${
                  count > 0 ? `border-${color}-500/20` : "border-[#1e2d45]"
                }`}
              >
                <p className="text-xs text-slate-500 mb-1">{label}</p>
                <p
                  className={`text-2xl font-semibold font-mono ${
                    count > 0 ? `text-${color}-400` : "text-slate-600"
                  }`}
                >
                  {count}
                </p>
                <p className="text-xs text-slate-600 mt-1 font-mono">
                  {formatRWF(amount)}
                </p>
              </div>
            ))}
          </div>

          {sorted.length === 0 ? (
            <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-12 text-center">
              <AlertTriangle size={24} className="text-slate-600 mx-auto mb-3" />
              <p className="text-slate-400">No overdue loans.</p>
            </div>
          ) : (
            <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#1e2d45]">
                      {[
                        "Client",
                        "Loan #",
                        "Installment",
                        "Due Date",
                        "Amount Due",
                        "Remaining",
                        "Penalty",
                        "Overdue",
                        "Category",
                        "Status",
                        "",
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
                    {sorted.map((r) => {
                      const cat = overdueCategory(r.daysOverdue)
                      return (
                        <tr
                          key={r.id}
                          className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02]"
                        >
                          <td className="px-4 py-3.5">
                            <p className="text-slate-200 font-medium whitespace-nowrap">
                              {r.clientName ?? "—"}
                            </p>
                            <p className="text-xs text-slate-500 whitespace-nowrap">
                              {r.clientEmail ?? r.clientPhone ?? ""}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-slate-500 whitespace-nowrap">
                            {r.loanNumber}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-slate-400 text-center">
                            #{r.installmentNumber}
                          </td>
                          <td className="px-4 py-3.5 text-slate-400 whitespace-nowrap">
                            {formatDate(r.dueDate)}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-slate-300 whitespace-nowrap">
                            {r.amountDue === undefined
                              ? "—"
                              : formatRWF(r.amountDue)}
                          </td>
                          <td className="px-4 py-3.5 font-mono font-semibold text-red-400 whitespace-nowrap">
                            {formatRWF(r.remainingBalance)}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-red-400/80 whitespace-nowrap">
                            {formatRWF(r.penaltyAmount)}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-red-400 font-semibold">
                            {r.daysOverdue}d
                          </td>
                          <td className="px-4 py-3.5">
                            <span className={`text-xs font-medium ${cat.color}`}>
                              {cat.label}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <RepaymentStatusBadge status={r.status} />
                              {r.hasPendingReview && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium border rounded-full bg-blue-500/15 text-blue-400 border-blue-500/30">
                                  Review pending
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            {r.loanId ? (
                              <Link
                                to={`/admin/loans/${r.loanId}`}
                                className="text-xs text-emerald-400 hover:text-emerald-300 transition-colors whitespace-nowrap"
                              >
                                View →
                              </Link>
                            ) : (
                              <span className="text-slate-600 text-xs">—</span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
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
