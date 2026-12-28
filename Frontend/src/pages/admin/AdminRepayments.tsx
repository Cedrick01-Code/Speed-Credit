import { useMemo, useState } from "react"
import { formatRWF, formatDate } from "../../utils/format"
import { ToastContainer, type ToastType } from "../../components/ui/Toast"
import { useApiData, useAction } from "../../hooks/useApi"
import { api } from "../../services/api"
import type { ApiLoan, ApiTransaction, ApiUser } from "../../types"
import {
  Loader2,
  AlertCircle,
  Receipt,
  RefreshCw,
  Search,
  X,
  XCircle,
} from "lucide-react"

/** GET /api/v1/admin/repayments row: a ledger transaction with its loan edge. */
type RepaymentRow = ApiTransaction & { loan: { loanNumber: string; clientId: string } }
type LoanRow = ApiLoan & { client: Pick<ApiUser, "id" | "fullName" | "email" | "phone"> }

const typeColors: Record<string, string> = {
  REPAYMENT: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
  PENALTY: "text-orange-400 bg-orange-500/10 border-orange-500/20",
  ADJUSTMENT: "text-amber-400 bg-amber-500/10 border-amber-500/20",
  REVERSAL: "text-red-400 bg-red-500/10 border-red-500/20",
}

export default function AdminRepayments() {
  const [searchTerm, setSearchTerm] = useState("")
  const [typeFilter, setTypeFilter] = useState("all")
  const [showAdjust, setShowAdjust] = useState(false)
  const [loanId, setLoanId] = useState("")
  const [amount, setAmount] = useState("")
  const [reason, setReason] = useState("")
  const [adjustType, setAdjustType] = useState<"ADJUSTMENT" | "REVERSAL">("ADJUSTMENT")
  const [toasts, setToasts] = useState<Array<{ id: string; message: string; type: ToastType }>>([])

  const pushToast = (message: string, type: ToastType = "success") =>
    setToasts((prev) => [...prev, { id: crypto.randomUUID(), message, type }])
  const removeToast = (id: string) => setToasts((prev) => prev.filter((t) => t.id !== id))

  const ledger = useApiData<RepaymentRow[]>("/api/v1/admin/repayments")
  const loans = useApiData<LoanRow[]>("/api/v1/admin/loans")

  const rows = useMemo(() => ledger.data ?? [], [ledger.data])
  const visibleRows = useMemo(() => {
    const term = searchTerm.trim().toLowerCase()
    return rows.filter((row) => {
      const matchesType = typeFilter === "all" || row.type === typeFilter
      if (!matchesType) return false
      if (!term) return true
      return [row.loan?.loanNumber, row.reference, row.reason]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term))
    })
  }, [rows, searchTerm, typeFilter])

  const amountNumber = Number(amount)
  const amountValid = amount.trim() !== "" && Number.isFinite(amountNumber) && amountNumber !== 0
  const formValid = amountValid && reason.trim().length >= 3 && loanId !== ""

  const adjust = useAction<undefined, ApiTransaction>(
    () =>
      api.post<ApiTransaction>("/api/v1/admin/repayments/adjust", {
        loanId,
        amount: amountNumber,
        reason: reason.trim(),
        type: adjustType,
      }),
    (result) => {
      pushToast(
        `${result.type === "REVERSAL" ? "Reversal" : "Adjustment"} recorded: ${formatRWF(result.amount)} on ${
          result.reference ?? "ledger entry"
        }.`,
      )
      setShowAdjust(false)
      setAmount("")
      setReason("")
      void ledger.reload()
    },
  )

  return (
    <div className="p-6 md:p-8">
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="flex items-center justify-between mb-8 gap-3 flex-wrap">
        <div>
          <h1 className="font-display text-3xl text-slate-100 mb-1">Repayments</h1>
          <p className="text-slate-500 text-sm">
            {ledger.loading && rows.length === 0
              ? "Loading the ledger..."
              : `${rows.length} ledger entries (latest 200) - repayments, penalties, adjustments and reversals.`}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => void ledger.reload()}
            disabled={ledger.loading}
            className="flex items-center gap-2 px-4 py-2.5 border border-[#1e2d45] text-slate-400 hover:text-slate-200 text-sm rounded-xl transition-colors disabled:opacity-50"
          >
            <RefreshCw size={14} className={ledger.loading ? "animate-spin" : ""} />
            Refresh
          </button>
          <button
            onClick={() => setShowAdjust(true)}
            className="flex items-center gap-2 px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-white text-sm rounded-xl transition-colors font-medium"
          >
            <Receipt size={15} />
            Record Adjustment
          </button>
        </div>
      </div>

      {ledger.error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 mb-6 flex items-start gap-3">
          <AlertCircle size={16} className="text-red-400 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-red-400 text-sm font-medium">{ledger.error}</p>
            <p className="text-red-300/70 text-xs mt-1">The repayment ledger could not be loaded.</p>
          </div>
          <button
            onClick={() => void ledger.reload()}
            className="px-3 py-1.5 text-xs border border-red-500/30 rounded-lg text-red-300 hover:bg-red-500/10 transition-colors"
          >
            Retry
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-4 mb-6 flex flex-col md:flex-row gap-3 md:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={18} />
          <input
            type="text"
            placeholder="Search this page: loan, reference, reason..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-10 py-2.5 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-transparent transition-all text-sm"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 text-sm"
        >
          <option value="all">All Types</option>
          <option value="REPAYMENT">Repayments</option>
          <option value="PENALTY">Penalties</option>
          <option value="ADJUSTMENT">Adjustments</option>
          <option value="REVERSAL">Reversals</option>
        </select>
      </div>

      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
        {ledger.loading && rows.length === 0 ? (
          <div className="p-12 flex items-center justify-center gap-3 text-slate-400">
            <Loader2 size={18} className="animate-spin" />
            <span className="text-sm">Loading the ledger...</span>
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="p-12 text-center">
            <Receipt size={24} className="text-slate-600 mx-auto mb-3" />
            <p className="text-slate-400">
              {rows.length === 0 ? "No repayment activity recorded yet." : "No entries match your filters."}
            </p>
          </div>
        ) : (
          <div className={`overflow-x-auto ${ledger.loading ? "opacity-60" : ""}`}>
            <table className="w-full text-sm min-w-[800px]">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {["Date", "Loan #", "Type", "Amount", "Reference", "Reason"].map((h) => (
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
                {visibleRows.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="px-4 py-3.5 text-slate-300 whitespace-nowrap">{formatDate(row.createdAt)}</td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-400">{row.loan?.loanNumber ?? "—"}</td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex px-2 py-0.5 text-xs font-medium border rounded-full ${
                          typeColors[row.type] ?? "text-slate-400 bg-slate-500/10 border-slate-500/20"
                        }`}
                      >
                        {row.type.replace(/_/g, " ")}
                      </span>
                    </td>
                    <td
                      className={`px-4 py-3.5 font-mono font-semibold whitespace-nowrap ${
                        row.amount >= 0 ? "text-emerald-400" : "text-red-400"
                      }`}
                    >
                      {formatRWF(row.amount)}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-500">{row.reference ?? "—"}</td>
                    <td className="px-4 py-3.5 text-slate-400">{row.reason ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Adjustment form - the only write this screen supports */}
      {showAdjust && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
          onClick={() => setShowAdjust(false)}
        >
          <div
            className="bg-[#111827] border border-[#1e2d45] rounded-2xl w-full max-w-xl max-h-[95vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-[#1e2d45] flex items-center justify-between">
              <h2 className="font-display text-lg text-slate-100">Ledger adjustment</h2>
              <button
                onClick={() => setShowAdjust(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/5 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">Loan</label>
                <select
                  value={loanId}
                  onChange={(e) => setLoanId(e.target.value)}
                  className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-emerald-500/50 transition-colors"
                >
                  <option value="">
                    {loans.loading ? "Loading loans..." : "Select a loan"}
                  </option>
                  {(loans.data ?? []).map((loan) => (
                    <option key={loan.id} value={loan.id}>
                      {loan.loanNumber} — {loan.client?.fullName ?? "Client"} ({formatRWF(loan.outstandingBalance)}{" "}
                      outstanding)
                    </option>
                  ))}
                </select>
                {loans.error && <p className="text-xs text-red-400 mt-1.5">{loans.error}</p>}
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">
                    Amount (RWF)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={amount ? Number(amount).toLocaleString("en-RW") : ""}
                    onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))}
                    placeholder="e.g. 25000"
                    className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-emerald-500/50 transition-colors"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">Entry type</label>
                  <select
                    value={adjustType}
                    onChange={(e) => setAdjustType(e.target.value as "ADJUSTMENT" | "REVERSAL")}
                    className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-emerald-500/50 transition-colors"
                  >
                    <option value="ADJUSTMENT">Adjustment (reduces balance)</option>
                    <option value="REVERSAL">Reversal (restores balance)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">
                  Reason (required)
                </label>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={3}
                  placeholder="Why is the ledger being corrected?"
                  className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-emerald-500/50 transition-colors"
                />
              </div>

              <p className="text-xs text-slate-500 bg-[#0d1626] border border-[#1e2d45] rounded-xl p-3">
                The server writes the transaction and restates the loan balance; the amount and reference shown after
                saving come from the ledger, not from this form.
              </p>

              {adjust.error && (
                <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-sm text-red-400 flex items-start gap-2">
                  <XCircle size={15} className="mt-0.5 flex-shrink-0" />
                  <span>{adjust.error}</span>
                </div>
              )}

              <div className="flex gap-3">
                <button
                  onClick={() => void adjust.execute(undefined)}
                  disabled={!formValid || adjust.pending}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-white rounded-xl transition-colors font-medium text-sm disabled:opacity-50"
                >
                  {adjust.pending ? <Loader2 size={15} className="animate-spin" /> : <Receipt size={15} />}
                  Post {adjustType === "REVERSAL" ? "reversal" : "adjustment"}
                </button>
                <button
                  onClick={() => setShowAdjust(false)}
                  disabled={adjust.pending}
                  className="px-5 py-2.5 border border-[#1e2d45] text-slate-400 hover:text-slate-200 rounded-xl text-sm transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
