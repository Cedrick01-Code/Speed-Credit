import { useApiData } from "../../hooks/useApi"
import { formatRWF, formatDate } from "../../utils/format"
import { PaymentSubmissionStatusBadge } from "../../components/ui/Badge"
import type {
  ApiPaymentSubmission,
  ApiLoanWithSchedules,
  PaymentMethod,
  RepaymentStatus,
} from "../../types"
import { History, AlertCircle, Loader2, Search } from "lucide-react"
import { useState } from "react"

const methodLabel: Record<PaymentMethod, string> = {
  CASH: "Cash",
  BANK_TRANSFER: "Bank Transfer",
  MOBILE_MONEY: "Mobile Money",
  OTHER: "Other",
}

/** GET /client/payment-evidence joins the loan number and the installment row. */
type PaymentRow = ApiPaymentSubmission & {
  method: PaymentMethod
  loan: { loanNumber: string }
  schedule: {
    installmentNumber: number
    dueDate: string
    amountDue: number
    status: RepaymentStatus
  }
}

export default function ClientPayments() {
  const paymentsQuery = useApiData<PaymentRow[]>("/api/v1/client/payment-evidence")
  const loansQuery = useApiData<ApiLoanWithSchedules[]>("/api/v1/client/loans")
  const [query, setQuery] = useState("")

  if (paymentsQuery.loading && !paymentsQuery.data) {
    return (
      <div className="flex items-center gap-3 text-slate-400 text-sm py-16 justify-center">
        <Loader2 size={16} className="animate-spin" /> Loading your payments…
      </div>
    )
  }

  if (paymentsQuery.error) {
    return (
      <div className="bg-[#111827] border border-red-500/30 rounded-2xl p-6 flex items-start gap-3">
        <AlertCircle size={18} className="text-red-400 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-slate-200 font-medium text-sm">
            Could not load your payments
          </p>
          <p className="text-slate-500 text-sm mt-1">{paymentsQuery.error}</p>
          <button
            onClick={() => void paymentsQuery.reload()}
            className="mt-3 text-xs text-emerald-400 hover:text-emerald-300 transition-colors"
          >
            Try again
          </button>
        </div>
      </div>
    )
  }

  const payments = (paymentsQuery.data ?? []).filter((p) => `${p.loan.loanNumber} ${p.reference ?? ""} ${p.method} ${p.status} ${p.schedule.installmentNumber}`.toLowerCase().includes(query.toLowerCase()))

  const reversals = (loansQuery.data ?? []).flatMap((loan) =>
    (loan.transactions ?? [])
      .filter((transaction) => transaction.type === "REVERSAL")
      .map((transaction) => ({ ...transaction, loanNumber: loan.loanNumber })),
  )

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl md:text-3xl text-slate-100 mb-1">
          Payment History
        </h1>
        <p className="text-slate-500 text-sm">
          {payments.length} payment{payments.length !== 1 ? "s" : ""} submitted.
          A payment only settles an installment once it is approved.
        </p>
      </div>

      <label className="flex items-center gap-2 rounded-xl border border-[#1e2d45] bg-[#111827] px-3 py-2.5 text-slate-400"><Search size={16}/><input aria-label="Search payment history" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search loan, reference, method, or status" className="w-full bg-transparent text-sm text-slate-200 outline-none placeholder:text-slate-600"/></label>

      {payments.length === 0 ? (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-8 md:p-12 text-center">
          <History size={24} className="text-slate-600 mx-auto mb-3" />
          <p className="text-slate-400">No payments recorded yet.</p>
        </div>
      ) : (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[760px]">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {[
                    "Payment Date",
                    "Loan",
                    "Installment",
                    "Amount Paid",
                    "Amount Due",
                    "Method",
                    "Reference",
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
                {[...payments]
                  .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))
                  .map((p) => (
                    <tr
                      key={p.id}
                      className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                        {formatDate(p.paymentDate)}
                      </td>
                      <td className="px-4 py-3 text-slate-500 font-mono text-xs">
                        {p.loan.loanNumber}
                      </td>
                      <td className="px-4 py-3 text-slate-300">
                        #{p.schedule.installmentNumber} —{" "}
                        {formatDate(p.schedule.dueDate)}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-emerald-400">
                        {formatRWF(p.amount)}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-300">
                        {formatRWF(p.schedule.amountDue)}
                      </td>
                      <td className="px-4 py-3 text-slate-400">
                        {methodLabel[p.method] ?? p.method}
                      </td>
                      <td className="px-4 py-3 text-slate-500 font-mono text-xs">
                        {p.reference ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        <PaymentSubmissionStatusBadge status={p.status} />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {payments.some((p) => p.status === "REJECTED" && p.rejectionReason) && (
            <div className="px-4 py-3 border-t border-[#1e2d45] text-xs text-slate-500">
              Rejected submissions show their reason in the payment submission details.
            </div>
          )}
        </div>
      )}

      {reversals.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="font-display text-xl text-slate-100">Loan account adjustments</h2>
            <p className="text-slate-500 text-sm">Reversals and corrections that changed your outstanding loan balance.</p>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-[#1e2d45] bg-[#111827]">
            <table className="w-full min-w-[700px] text-sm">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {["Date", "Loan", "Type", "Amount", "Reference", "Reason"].map((heading) => (
                    <th key={heading} className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...reversals].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((entry) => (
                  <tr key={entry.id} className="border-b border-[#1e2d45] last:border-0">
                    <td className="px-4 py-3 whitespace-nowrap text-slate-300">{formatDate(entry.createdAt)}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-400">{entry.loanNumber}</td>
                    <td className="px-4 py-3 font-semibold text-red-400">REVERSAL</td>
                    <td className="px-4 py-3 font-mono font-semibold text-red-300">{formatRWF(entry.amount)}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-400">{entry.reference ?? "—"}</td>
                    <td className="px-4 py-3 text-slate-300">{entry.reason ?? "Payment reversed"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
