import { Link } from "react-router"
import { useApiData } from "../../hooks/useApi"
import { useState } from "react"
import { formatRWF, formatDate } from "../../utils/format"
import { LoanStatusBadge } from "../../components/ui/Badge"
import RepaymentCountdown from "../../components/ui/RepaymentCountdown"
import type { ApiLoanWithSchedules } from "../../types"
import { ArrowRight, CreditCard, AlertCircle, Loader2, Search } from "lucide-react"

export default function ClientLoans() {
  const loans = useApiData<ApiLoanWithSchedules[]>("/api/v1/client/loans")
  const [query, setQuery] = useState("")

  if (loans.loading && !loans.data) {
    return (
      <div className="flex items-center gap-3 text-slate-400 text-sm py-16 justify-center">
        <Loader2 size={16} className="animate-spin" /> Loading your loans…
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

  const rows = (loans.data ?? []).filter(loan => `${loan.loanNumber} ${loan.status} ${loan.principalAmount}`.toLowerCase().includes(query.toLowerCase()))

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl md:text-3xl text-slate-100 mb-1">
          My Loans
        </h1>
        <p className="text-slate-500 text-sm">
          All your loan accounts in one place.
        </p>
      </div>

      <label className="flex items-center gap-2 rounded-xl border border-[#1e2d45] bg-[#111827] px-3 py-2.5 text-slate-400"><Search size={16}/><input aria-label="Search loans" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search loans by number or status" className="w-full bg-transparent text-sm text-slate-200 outline-none placeholder:text-slate-600"/></label>

      {rows.length === 0 ? (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-8 md:p-12 text-center">
          <CreditCard size={24} className="text-slate-600 mx-auto mb-3" />
          <p className="text-slate-400">No loans found.</p>
          <Link
            to="/client/apply"
            className="inline-flex items-center gap-2 mt-4 px-4 py-2 bg-emerald-500 text-white text-sm rounded-xl hover:bg-emerald-400 transition-colors"
          >
            Apply for a Loan <ArrowRight size={14} />
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {rows.map((loan) => {
            const paidCount = loan.schedules.filter(
              (s) => s.status === "PAID",
            ).length
            const progressPercent =
              loan.schedules.length > 0
                ? Math.min(
                    Math.round((paidCount / loan.schedules.length) * 100),
                    100,
                  )
                : 0

            return (
              <div
                key={loan.id}
                className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-4 md:p-6 hover:border-slate-600 transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between mb-4 gap-3">
                  <div>
                    <p className="text-xs text-slate-500 font-mono mb-1">
                      {loan.loanNumber}
                    </p>
                    <h3 className="text-slate-100 font-semibold">
                      {formatRWF(loan.principalAmount)} Loan
                    </h3>
                  </div>
                  <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:items-end">
                    <RepaymentCountdown
                      schedules={loan.schedules}
                      disbursed={Boolean(loan.disbursedAt)}
                      compact
                    />
                    <LoanStatusBadge status={loan.status} className="self-start sm:self-end" />
                  </div>
                </div>

                {loan.status === "APPROVED" && !loan.disbursedAt && (
                  <p className="mb-4 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-200">
                    Your loan is approved and is waiting for the loan team to release the funds. Payment evidence becomes available after disbursement.
                  </p>
                )}

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                  {[
                    {
                      label: "Outstanding",
                      value: formatRWF(loan.outstandingBalance),
                      accent:
                        loan.outstandingBalance > 0
                          ? "text-amber-400"
                          : "text-emerald-400",
                    },
                    {
                      label: "Total Paid",
                      value: formatRWF(loan.totalPaid),
                      accent: "text-emerald-400",
                    },
                    {
                      label: "Interest Rate",
                      value: `${loan.interestRate}% p.a.`,
                      accent: "text-slate-200",
                    },
                    {
                      label: "End Date",
                      value: formatDate(loan.endDate),
                      accent: "text-slate-200",
                    },
                  ].map(({ label, value, accent }) => (
                    <div key={label}>
                      <p className="text-xs text-slate-600 uppercase tracking-wider mb-1">
                        {label}
                      </p>
                      <p
                        className={`text-sm font-medium ${accent}`}
                        style={{ fontFamily: "var(--font-data)" }}
                      >
                        {value}
                      </p>
                    </div>
                  ))}
                </div>

                {loan.schedules.length > 0 && (
                  <div className="mb-4">
                    <div className="flex justify-between text-xs text-slate-500 mb-1.5">
                      <span>
                        {paidCount} of {loan.schedules.length} installments paid
                      </span>
                      <span>{progressPercent}%</span>
                    </div>
                    <div className="h-1.5 bg-[#1e2d45] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 rounded-full"
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex justify-end">
                  <Link
                    to={`/client/loans/${loan.id}`}
                    className="flex items-center gap-2 text-sm text-emerald-400 hover:text-emerald-300 transition-colors"
                  >
                    View Details <ArrowRight size={14} />
                  </Link>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
