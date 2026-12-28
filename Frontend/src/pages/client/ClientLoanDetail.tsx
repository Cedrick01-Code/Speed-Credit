import { useParams, Link } from "react-router"
import { useApiData } from "../../hooks/useApi"
import { formatRWF, formatDate } from "../../utils/format"
import {
  LoanStatusBadge,
  RepaymentStatusBadge,
} from "../../components/ui/Badge"
import RepaymentCountdown from "../../components/ui/RepaymentCountdown"
import type { ApiLoanWithSchedules, ApiTransaction } from "../../types"
import { ArrowLeft, AlertCircle, Loader2 } from "lucide-react"

const transactionLabel: Record<ApiTransaction["type"], string> = {
  DISBURSEMENT: "Disbursement",
  REPAYMENT: "Repayment",
  PENALTY: "Penalty",
  ADJUSTMENT: "Adjustment",
  REVERSAL: "Reversal",
  INTEREST: "Interest",
}

export default function ClientLoanDetail() {
  const { loanId } = useParams<{ loanId: string }>()
  const detail = useApiData<ApiLoanWithSchedules>(
    loanId ? `/api/v1/client/loans/${loanId}` : null,
    undefined,
    [loanId],
  )

  const backLink = (
    <Link
      to="/client/loans"
      className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-300 text-sm transition-colors"
    >
      <ArrowLeft size={14} />
      Back to My Loans
    </Link>
  )

  if (detail.loading && !detail.data) {
    return (
      <div className="flex items-center gap-3 text-slate-400 text-sm py-16 justify-center">
        <Loader2 size={16} className="animate-spin" /> Loading loan details…
      </div>
    )
  }

  if (detail.error || !detail.data) {
    return (
      <div className="space-y-4">
        {backLink}
        <div className="bg-[#111827] border border-red-500/30 rounded-2xl p-6 flex items-start gap-3">
          <AlertCircle size={18} className="text-red-400 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-slate-200 font-medium text-sm">
              Loan not found or access denied
            </p>
            <p className="text-slate-500 text-sm mt-1">
              {detail.error ?? "This loan is not available on your account."}
            </p>
            <button
              onClick={() => void detail.reload()}
              className="mt-3 text-xs text-emerald-400 hover:text-emerald-300 transition-colors"
            >
              Try again
            </button>
          </div>
        </div>
      </div>
    )
  }

  const loan = detail.data
  const schedule = loan.schedules
  const transactions = loan.transactions ?? []

  return (
    <div className="space-y-6">
      {backLink}

      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-8">
        <div>
          <p className="text-xs text-slate-500 font-mono mb-1">
            {loan.loanNumber}
          </p>
          <h1 className="font-display text-2xl md:text-3xl text-slate-100">
            Loan Details
          </h1>
        </div>
        <div className="flex flex-col items-end gap-2">
          <RepaymentCountdown schedules={loan.schedules} disbursed={Boolean(loan.disbursedAt)} compact />
          <LoanStatusBadge status={loan.status} className="flex-shrink-0" />
        </div>
      </div>

      {loan.status === "APPROVED" && !loan.disbursedAt && (
        <div className="mb-6 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm leading-relaxed text-amber-200">
          Your loan is approved and waiting for funds to be released. Payment evidence will be available after disbursement.
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-6">
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-4 md:p-6">
          <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">
            Loan Terms
          </h2>
          {[
            { label: "Loan ID", value: loan.loanNumber },
            {
              label: "Original Amount",
              value: formatRWF(loan.principalAmount),
            },
            { label: "Interest Rate", value: `${loan.interestRate}% p.a.` },
            {
              label: "Interest Method",
              value:
                loan.interestMethod === "FLAT"
                  ? "Flat Rate"
                  : "Reducing Balance",
            },
            {
              label: "Repayment Period",
              value: `${loan.repaymentPeriod} months`,
            },
            { label: "Payment Frequency", value: loan.paymentFrequency },
            { label: "Start Date", value: formatDate(loan.startDate) },
            { label: "End Date", value: formatDate(loan.endDate) },
          ].map(({ label, value }) => (
            <div
              key={label}
              className="flex flex-col sm:flex-row sm:justify-between py-2.5 border-b border-[#1e2d45] last:border-0 gap-2"
            >
              <span className="text-sm text-slate-500">{label}</span>
              <span className="text-sm text-slate-200 font-mono text-right sm:text-left">
                {value}
              </span>
            </div>
          ))}
        </div>

        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-4 md:p-6">
          <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">
            Balance Summary
          </h2>
          {[
            {
              label: "Principal Amount",
              value: formatRWF(loan.principalAmount),
              color: "text-slate-200",
            },
            {
              label: "Total Interest",
              value: formatRWF(loan.totalInterest),
              color: "text-amber-400",
            },
            {
              label: "Penalties",
              value: formatRWF(loan.totalPenalties),
              color:
                loan.totalPenalties > 0 ? "text-red-400" : "text-slate-500",
            },
            {
              label: "Total Paid",
              value: formatRWF(loan.totalPaid),
              color: "text-emerald-400",
            },
            {
              label: "Installments Paid",
              value: `${schedule.filter((s) => s.status === "PAID").length} of ${
                schedule.length
              }`,
              color: "text-slate-200",
            },
          ].map(({ label, value, color }) => (
            <div
              key={label}
              className="flex flex-col sm:flex-row sm:justify-between py-2.5 border-b border-[#1e2d45] last:border-0 gap-2"
            >
              <span className="text-sm text-slate-500">{label}</span>
              <span
                className={`text-sm font-mono font-medium ${color}`}
                style={{ fontFamily: "var(--font-data)" }}
              >
                {value}
              </span>
            </div>
          ))}
          <div className="mt-4 flex flex-col sm:flex-row sm:justify-between py-3 bg-emerald-500/10 rounded-xl px-4 border border-emerald-500/20 gap-2">
            <span className="text-sm font-semibold text-emerald-300">
              Outstanding Balance
            </span>
            <span className="text-sm font-mono font-bold text-emerald-400 text-right sm:text-left">
              {formatRWF(loan.outstandingBalance)}
            </span>
          </div>
        </div>
      </div>

      {/* Repayment Schedule */}
      {schedule.length > 0 ? (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
          <div className="px-4 md:px-6 py-4 border-b border-[#1e2d45]">
            <h2 className="text-slate-200 font-semibold">Repayment Schedule</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[700px]">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {[
                    "#",
                    "Due Date",
                    "Amount Due",
                    "Principal",
                    "Interest",
                    "Penalty",
                    "Amount Paid",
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
                {schedule.map((row) => (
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
                    <td className="px-4 py-3 text-slate-500 font-mono">
                      {row.installmentNumber}
                    </td>
                    <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                      {formatDate(row.dueDate)}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-200">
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
      ) : (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-8 text-center">
          <p className="text-slate-400 text-sm">
            No repayment schedule yet — it is generated once the loan is
            approved and disbursed.
          </p>
        </div>
      )}

      {/* Ledger activity */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
        <div className="px-4 md:px-6 py-4 border-b border-[#1e2d45]">
          <h2 className="text-slate-200 font-semibold">Loan Activity</h2>
        </div>
        {transactions.length === 0 ? (
          <div className="p-6 md:p-10 text-center">
            <p className="text-slate-400 text-sm">
              No transactions recorded on this loan yet.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {[
                    "Date",
                    "Type",
                    "Amount",
                    "Reference",
                    "Reason",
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
                {transactions.map((t) => (
                  <tr
                    key={t.id}
                    className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                      {formatDate(t.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      {transactionLabel[t.type] ?? t.type}
                    </td>
                    <td
                      className={`px-4 py-3 font-mono ${
                        t.type === "REPAYMENT" || t.type === "DISBURSEMENT"
                          ? "text-emerald-400"
                          : t.type === "PENALTY"
                            ? "text-red-400"
                            : "text-slate-300"
                      }`}
                    >
                      {formatRWF(t.amount)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-400">
                      {t.reference ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-slate-400">
                      {t.reason ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
