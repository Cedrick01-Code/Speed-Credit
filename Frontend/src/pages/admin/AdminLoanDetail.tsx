import { useMemo, useRef, useState } from "react"
import { useParams, Link } from "react-router"
import { api } from "../../services/api"
import { useAction, useApiData } from "../../hooks/useApi"
import type { ApiLoanDetail, ApiLoanWithSchedules } from "../../types"
import { formatRWF, formatDate } from "../../utils/format"
import {
  LoanStatusBadge,
  RepaymentStatusBadge,
  PaymentSubmissionStatusBadge,
} from "../../components/ui/Badge"
import { ToastContainer, type ToastType } from "../../components/ui/Toast"
import { ArrowLeft, CheckCircle, AlertTriangle } from "lucide-react"

type AdjustBody = {
  loanId: string
  amount: number
  reason: string
  type: "ADJUSTMENT" | "REVERSAL"
}

export default function AdminLoanDetail() {
  const { loanId } = useParams<{ loanId: string }>()
  const {
    data: loan,
    error,
    loading,
    reload,
  } = useApiData<ApiLoanDetail>(loanId ? `/api/v1/admin/loans/${loanId}` : null)

  const toastsRef = useRef(1)
  const [toasts, setToasts] = useState<
    Array<{ id: string; message: string; type: ToastType }>
  >([])
  const pushToast = (message: string, type: ToastType) =>
    setToasts((prev) => [
      ...prev,
      { id: `t${toastsRef.current++}`, message, type },
    ])
  const removeToast = (id: string) =>
    setToasts((prev) => prev.filter((t) => t.id !== id))

  const disburse = useAction<undefined, ApiLoanWithSchedules>(
    () =>
      api.post<ApiLoanWithSchedules>(`/api/v1/admin/loans/${loanId}/disburse`),
    (updated) => {
      pushToast(
        `Loan ${updated.loanNumber} disbursed — funds marked released.`,
        "success",
      )
      void reload()
    },
  )

  const [adjust, setAdjust] = useState({
    amount: "",
    reason: "",
    type: "ADJUSTMENT" as "ADJUSTMENT" | "REVERSAL",
  })

  const adjustAction = useAction<AdjustBody, unknown>(
    (body) => api.post("/api/v1/admin/repayments/adjust", body),
    () => {
      pushToast(
        adjust.type === "REVERSAL"
          ? "Reversal recorded in the ledger."
          : "Adjustment recorded in the ledger.",
        "success",
      )
      setAdjust((a) => ({ ...a, amount: "", reason: "" }))
      void reload()
    },
  )

  const schedule = useMemo(
    () => [...(loan?.schedules ?? [])].sort((a, b) => a.installmentNumber - b.installmentNumber),
    [loan],
  )
  const transactions = loan?.transactions ?? []
  const payments = loan?.payments ?? []

  if (loading) {
    return (
      <div className="p-6 md:p-8 flex items-center justify-center min-h-[50vh]">
        <div className="w-8 h-8 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
      </div>
    )
  }

  if (error || !loan) {
    return (
      <div className="p-6 md:p-8 max-w-5xl mx-auto">
        <Link
          to="/admin/loans"
          className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-300 text-sm mb-6 transition-colors"
        >
          <ArrowLeft size={14} />
          Back to Loans
        </Link>
        <div className="bg-[#111827] border border-red-500/30 rounded-2xl p-8 text-center max-w-md mx-auto mt-12">
          <AlertTriangle size={24} className="text-red-400 mx-auto mb-3" />
          <p className="text-slate-300 text-sm mb-1">Could not load loan</p>
          <p className="text-slate-500 text-xs mb-4">{error ?? "Not found."}</p>
          <button
            onClick={() => void reload()}
            className="px-4 py-2 text-xs bg-emerald-500 hover:bg-emerald-400 text-white rounded-lg transition-colors"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  const handleAdjust = (e: React.FormEvent) => {
    e.preventDefault()
    if (!loanId) return
    const amount = Number(adjust.amount)
    if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount <= 0) {
      pushToast("Enter a whole RWF amount greater than zero.", "warning")
      return
    }
    if (adjust.reason.trim().length < 3) {
      pushToast("A reason of at least 3 characters is required.", "warning")
      return
    }
    void adjustAction.execute({
      loanId,
      amount,
      reason: adjust.reason.trim(),
      type: adjust.type,
    })
  }

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto">
      <Link
        to="/admin/loans"
        className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-300 text-sm mb-6 transition-colors"
      >
        <ArrowLeft size={14} />
        Back to Loans
      </Link>

      <div className="flex items-start justify-between mb-8">
        <div>
          <p className="text-xs text-slate-500 font-mono mb-1">
            {loan.loanNumber}
          </p>
          <h1 className="font-display text-3xl text-slate-100">
            {loan.client?.fullName ?? "Unnamed client"}
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            {loan.client?.email ?? "—"} · {loan.client?.phone ?? "—"} ·{" "}
            <Link
              to={`/admin/clients/${loan.clientId}`}
              className="text-emerald-400 hover:text-emerald-300"
            >
              Client profile
            </Link>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <LoanStatusBadge status={loan.status} />
          {loan.status === "APPROVED" && (
            <button
              onClick={() => void disburse.execute(undefined)}
              disabled={disburse.pending}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs rounded-lg hover:bg-emerald-500/20 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {disburse.pending ? (
                <div className="w-3.5 h-3.5 border-2 border-emerald-400/30 border-t-emerald-400 rounded-full animate-spin" />
              ) : (
                <CheckCircle size={13} />
              )}
              Disburse funds
            </button>
          )}
        </div>
      </div>

      {disburse.error && (
        <div className="bg-red-500/5 border border-red-500/30 rounded-2xl px-5 py-3 mb-6 text-sm text-red-400">
          {disburse.error}
        </div>
      )}
      {adjustAction.error && (
        <div className="bg-red-500/5 border border-red-500/30 rounded-2xl px-5 py-3 mb-6 text-sm text-red-400">
          {adjustAction.error}
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-5 mb-6">
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
          <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">
            Loan Terms
          </h2>
          {[
            {
              label: "Principal Amount",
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
              value: `${loan.repaymentPeriod} months · ${loan.paymentFrequency.toLowerCase()} · ${loan.schedules.length} installments`,
            },
            { label: "Penalty Rate", value: `${loan.penaltyRate}% per month` },
            { label: "Start Date", value: formatDate(loan.startDate) },
            { label: "End Date", value: formatDate(loan.endDate) },
            {
              label: "Application",
              value: loan.application?.reference ?? "—",
            },
          ].map(({ label, value }) => (
            <div
              key={label}
              className="flex justify-between py-2.5 border-b border-[#1e2d45] last:border-0"
            >
              <span className="text-sm text-slate-500">{label}</span>
              <span className="text-sm font-mono text-slate-200">{value}</span>
            </div>
          ))}
        </div>

        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
          <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">
            Balance — as held by the server
          </h2>
          {[
            {
              label: "Principal",
              value: formatRWF(loan.principalAmount),
              c: "text-slate-200",
            },
            {
              label: "Total Interest",
              value: formatRWF(loan.totalInterest),
              c: "text-amber-400",
            },
            {
              label: "Total Penalties",
              value: formatRWF(loan.totalPenalties),
              c: "text-red-400",
            },
            {
              label: "Total Paid",
              value: formatRWF(loan.totalPaid),
              c: "text-emerald-400",
            },
            {
              label: "Disbursed",
              value: loan.disbursedAt ? formatDate(loan.disbursedAt) : "Not yet",
              c: loan.disbursedAt ? "text-slate-200" : "text-amber-400",
            },
          ].map(({ label, value, c }) => (
            <div
              key={label}
              className="flex justify-between py-2.5 border-b border-[#1e2d45] last:border-0"
            >
              <span className="text-sm text-slate-500">{label}</span>
              <span className={`text-sm font-mono font-medium ${c}`}>
                {value}
              </span>
            </div>
          ))}
          <div className="mt-3 flex justify-between py-3 bg-emerald-500/10 rounded-xl px-4 border border-emerald-500/20">
            <span className="text-sm font-semibold text-emerald-300">
              Outstanding Balance
            </span>
            <span className="text-sm font-mono font-bold text-emerald-400">
              {formatRWF(loan.outstandingBalance)}
            </span>
          </div>
        </div>
      </div>

      {/* Ledger adjustments — the server owns the resulting balances. */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6 mb-5">
        <h2 className="text-slate-200 font-semibold mb-1">
          Ledger Adjustment / Reversal
        </h2>
        <p className="text-xs text-slate-500 mb-4">
          Records an ADJUSTMENT (reduces what is owed) or a REVERSAL (restores
          it) against this loan. The server updates the ledger and balances.
        </p>
        <form onSubmit={handleAdjust} className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">
                Amount (RWF)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={adjust.amount ? Number(adjust.amount).toLocaleString("en-RW") : ""}
                onChange={(e) =>
                  setAdjust((a) => ({ ...a, amount: e.target.value.replace(/\D/g, "") }))
                }
                placeholder="75000"
                className="w-full bg-[#0d1626] border border-[#1e2d45] focus:border-emerald-500/50 rounded-xl px-3 py-2 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors"
              />
            </div>
            <div>
              <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">
                Reason
              </label>
              <input
                type="text"
                value={adjust.reason}
                onChange={(e) =>
                  setAdjust((a) => ({ ...a, reason: e.target.value }))
                }
                placeholder="Cash count discrepancy…"
                className="w-full bg-[#0d1626] border border-[#1e2d45] focus:border-emerald-500/50 rounded-xl px-3 py-2 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors"
              />
            </div>
            <div>
              <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">
                Type
              </label>
              <select
                value={adjust.type}
                onChange={(e) =>
                  setAdjust((a) => ({
                    ...a,
                    type: e.target.value as "ADJUSTMENT" | "REVERSAL",
                  }))
                }
                className="w-full bg-[#0d1626] border border-[#1e2d45] focus:border-emerald-500/50 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none transition-colors"
              >
                <option value="ADJUSTMENT">Adjustment</option>
                <option value="REVERSAL">Reversal</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={adjustAction.pending}
              className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm rounded-xl transition-colors font-medium"
            >
              {adjustAction.pending ? "Recording…" : "Record entry"}
            </button>
          </div>
        </form>
      </div>

      {/* Schedule */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden mb-5">
        <div className="px-6 py-4 border-b border-[#1e2d45]">
          <h2 className="text-slate-200 font-semibold">Repayment Schedule</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Generated and maintained by the server
          </p>
        </div>
        {schedule.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            No schedule rows returned for this loan.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {[
                    "#",
                    "Due Date",
                    "Due",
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
                {schedule.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02]"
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
        )}
      </div>

      {/* Transactions ledger */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden mb-5">
        <div className="px-6 py-4 border-b border-[#1e2d45]">
          <h2 className="text-slate-200 font-semibold">Transaction Ledger</h2>
        </div>
        {transactions.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            No transactions on this loan yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {["Date", "Type", "Amount", "Reference", "Reason"].map((h) => (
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
                    className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02]"
                  >
                    <td className="px-4 py-3 text-slate-400 whitespace-nowrap">
                      {formatDate(t.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                      {t.type.replace(/_/g, " ")}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-200">
                      {formatRWF(t.amount)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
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

      {/* Payment submissions */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#1e2d45] flex items-center justify-between">
          <h2 className="text-slate-200 font-semibold">Payment Submissions</h2>
          <Link
            to="/admin/payment-evidence"
            className="text-xs text-emerald-400 hover:text-emerald-300 transition-colors whitespace-nowrap"
          >
            Review evidence →
          </Link>
        </div>
        {payments.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            The client has not submitted any payment evidence for this loan.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {[
                    "Payment Date",
                    "Amount",
                    "Method",
                    "Reference",
                    "Status",
                  ].map((h) => (
                    <th
                      key={h}
                      className="text-left px-4 py-3 text-xs text-slate-500 uppercase tracking-wider font-medium"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr
                    key={p.id}
                    className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02]"
                  >
                    <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                      {formatDate(p.paymentDate)}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-emerald-400">
                      {formatRWF(p.amount)}
                    </td>
                    <td className="px-4 py-3 text-slate-400">
                      {p.method.replace(/_/g, " ")}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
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
        )}
      </div>

      <ToastContainer toasts={toasts} removeToast={removeToast} />
    </div>
  )
}
