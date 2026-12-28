import { useEffect, useMemo, useState } from "react"
import { formatRWF, formatDate } from "../../utils/format"
import { PaymentSubmissionStatusBadge, RepaymentStatusBadge } from "../../components/ui/Badge"
import { ToastContainer, type ToastType } from "../../components/ui/Toast"
import { useApiData, useAction } from "../../hooks/useApi"
import { ApiError, api, fetchBlob } from "../../services/api"
import type {
  ApiLoan,
  ApiPaymentAllocation,
  ApiPaymentSubmission,
  ApiUser,
  RepaymentStatus,
} from "../../types"
import {
  Search,
  Eye,
  CheckCircle2,
  XCircle,
  Loader2,
  AlertCircle,
  FileText,
  Download,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  ExternalLink,
} from "lucide-react"

/** GET /api/v1/admin/payment-evidence row: submission + loan/client/schedule edges. */
type EvidenceRow = ApiPaymentSubmission & {
  loan: { loanNumber: string }
  client: { fullName: string | null; email: string | null; phone: string | null }
  schedule: {
    installmentNumber: number
    dueDate: string
    amountDue: number
    remainingBalance: number
    status: RepaymentStatus
  }
}

type LoanRow = ApiLoan & { client: Pick<ApiUser, "id" | "fullName" | "email" | "phone"> }

const methodLabel: Record<string, string> = {
  CASH: "Cash",
  BANK_TRANSFER: "Bank Transfer",
  MOBILE_MONEY: "Mobile Money",
  OTHER: "Other",
}

const PAGE_SIZES = [10, 20, 50, 100]

function adminEvidenceUrl(url: string): string {
  const key = url.split("/").filter(Boolean).at(-1)
  return key ? `/api/v1/admin/payment-evidence/file/${encodeURIComponent(key)}` : url
}

/**
 * Evidence files live behind an authenticated route, so they are pulled as a
 * blob and shown through an object URL that is revoked on unmount.
 */
function EvidenceFile({
  url,
  fileName,
  mimeType,
}: {
  url: string
  fileName?: string | null
  mimeType?: string | null
}) {
  const [state, setState] = useState<{
    status: "loading" | "ready" | "error"
    blobUrl?: string
    type?: string
    error?: string
    blocked?: boolean
  }>({ status: "loading" })

  useEffect(() => {
    let cancelled = false
    let objectUrl: string | null = null
    setState({ status: "loading" })

    fetchBlob(url)
      .then((blob) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setState({ status: "ready", blobUrl: objectUrl, type: blob.type || mimeType || "" })
      })
      .catch((error: unknown) => {
        if (cancelled) return
        const blocked = error instanceof ApiError && (error.status === 403 || error.status === 404)
        setState({
          status: "error",
          blocked,
          error: error instanceof ApiError ? error.message : "The evidence file could not be loaded.",
        })
      })

    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [url, mimeType])

  if (state.status === "loading") {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Loader2 size={15} className="animate-spin" />
        Loading evidence...
      </div>
    )
  }

  if (state.status === "error") {
    return (
      <div className="p-3 md:p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-sm text-red-400 space-y-1">
        <p className="flex items-center gap-2 font-medium">
          <AlertCircle size={15} /> {state.error}
        </p>
        {state.blocked && (
          <p className="text-xs text-red-300/80">
            Evidence files are only served to the borrower who uploaded them, so this receipt cannot be
            opened from an admin session yet.
          </p>
        )}
      </div>
    )
  }

  const isImage = (state.type ?? "").startsWith("image/")
  const isPdf = (state.type ?? "").includes("pdf") || /\.pdf$/i.test(fileName ?? "")
  const name = fileName ?? "payment-evidence"

  return (
    <div className="space-y-3">
      {isImage && state.blobUrl && (
        <a
          href={state.blobUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="block rounded-xl border border-[#1e2d45] overflow-hidden bg-[#0d1626]"
        >
          <img src={state.blobUrl} alt={`Payment evidence: ${name}`} className="w-full max-h-96 object-contain" />
        </a>
      )}
      {isPdf && state.blobUrl && (
        <iframe
          title={`Payment evidence: ${name}`}
          src={state.blobUrl}
          className="w-full h-80 rounded-xl border border-[#1e2d45] bg-white"
        />
      )}
      {!isImage && !isPdf && state.blobUrl && (
        <p className="text-sm text-slate-400">
          This evidence file is not a previewable image or PDF. Download it to review it.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {state.blobUrl && (
          <a
            href={state.blobUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 px-3 md:px-4 py-2 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-emerald-400 hover:bg-emerald-500/20 transition-colors text-sm"
          >
            <ExternalLink size={14} /> Open
          </a>
        )}
        {state.blobUrl && (
          <a
            href={state.blobUrl}
            download={name}
            className="flex items-center justify-center gap-2 px-3 md:px-4 py-2 bg-blue-500/10 border border-blue-500/30 rounded-lg text-blue-400 hover:bg-blue-500/20 transition-colors text-sm"
          >
            <Download size={14} /> Download
          </a>
        )}
        <span className="text-xs md:text-sm text-slate-400 self-center truncate max-w-[240px]">
          {name}
          {mimeType ? ` (${mimeType})` : ""}
        </span>
      </div>
    </div>
  )
}

export default function AdminPaymentEvidence() {
  const [searchTerm, setSearchTerm] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [clientFilter, setClientFilter] = useState("all")
  const [loanFilter, setLoanFilter] = useState("all")
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [selected, setSelected] = useState<EvidenceRow | null>(null)
  const [rejectReason, setRejectReason] = useState("")
  const [approvalResult, setApprovalResult] = useState<ApiPaymentAllocation | null>(null)
  const [toasts, setToasts] = useState<Array<{ id: string; message: string; type: ToastType }>>([])

  const pushToast = (message: string, type: ToastType = "success") =>
    setToasts((prev) => [...prev, { id: crypto.randomUUID(), message, type }])
  const removeToast = (id: string) => setToasts((prev) => prev.filter((t) => t.id !== id))

  const query = {
    status: statusFilter === "all" ? undefined : statusFilter,
    clientId: clientFilter === "all" ? undefined : clientFilter,
    loanId: loanFilter === "all" ? undefined : loanFilter,
    page,
    limit,
  }

  const queue = useApiData<EvidenceRow[]>("/api/v1/admin/payment-evidence", query, [
    statusFilter,
    clientFilter,
    loanFilter,
    page,
    limit,
  ])
  const clients = useApiData<Array<{ id: string; fullName: string | null }>>("/api/v1/admin/clients")
  const loans = useApiData<LoanRow[]>("/api/v1/admin/loans")

  const rows = useMemo(() => queue.data ?? [], [queue.data])
  const visibleRows = useMemo(() => {
    const term = searchTerm.trim().toLowerCase()
    if (!term) return rows
    return rows.filter((row) =>
      [row.loan?.loanNumber, row.client?.fullName, row.client?.email, row.reference]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term)),
    )
  }, [rows, searchTerm])

  /** The endpoint's pagination block is dropped by the envelope unwrap, so paging is inferred from row count. */
  const hasNext = rows.length === limit
  const isPending = (row: EvidenceRow) => row.status === "PENDING_REVIEW" || row.status === "RESUBMITTED"

  const approve = useAction<EvidenceRow, ApiPaymentAllocation>(
    (row) =>
      api.post<ApiPaymentAllocation>(`/api/v1/admin/payment-evidence/${row.id}/approve`, undefined, {
        idempotencyKey: crypto.randomUUID(),
      }),
    (result) => {
      setApprovalResult(result)
      setSelected(null)
      pushToast(`Payment approved - ${formatRWF(result.appliedTotal)} applied to the ledger.`)
      void queue.reload()
    },
  )

  const reject = useAction<{ id: string; reason: string }, { rejected: boolean }>(
    ({ id, reason }) => api.post<{ rejected: boolean }>(`/api/v1/admin/payment-evidence/${id}/reject`, { reason }),
    () => {
      setSelected(null)
      setRejectReason("")
      pushToast("Submission rejected.", "info")
      void queue.reload()
    },
  )

  const openDetails = (row: EvidenceRow) => {
    setSelected(row)
    setRejectReason("")
  }

  const changeFilter = (setter: (value: string) => void) => (value: string) => {
    setter(value)
    setPage(1)
  }

  const busy = approve.pending || reject.pending
  const actionError = approve.error ?? reject.error

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-4 md:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4 md:mb-8">
        <div>
          <h1 className="font-display text-2xl md:text-3xl text-slate-100 mb-1">
            Payment Evidence Review
          </h1>
          <p className="text-slate-500 text-sm">Review and verify client payment submissions</p>
        </div>
        <button
          onClick={() => void queue.reload()}
          disabled={queue.loading}
          className="flex items-center gap-2 px-4 py-2.5 border border-[#1e2d45] text-slate-400 hover:text-slate-200 text-sm rounded-xl transition-colors disabled:opacity-50"
        >
          <RefreshCw size={14} className={queue.loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Last approval result, straight from the ledger response */}
      {approvalResult && (
        <div className="bg-[#111827] border border-emerald-500/30 rounded-2xl p-4 md:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2">
              <p className="flex items-center gap-2 text-emerald-400 font-semibold text-sm">
                <CheckCircle2 size={16} /> Approval recorded by the server
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                <div>
                  <p className="text-slate-500 text-xs">Submitted</p>
                  <p className="font-mono text-slate-200">{formatRWF(approvalResult.amount)}</p>
                </div>
                <div>
                  <p className="text-slate-500 text-xs">Applied to installments</p>
                  <p className="font-mono text-emerald-400">{formatRWF(approvalResult.appliedTotal)}</p>
                </div>
                <div>
                  <p className="text-slate-500 text-xs">Surplus carried forward</p>
                  <p className="font-mono text-amber-400">{formatRWF(approvalResult.surplus)}</p>
                </div>
              </div>
              {approvalResult.touched.length > 0 && (
                <p className="text-xs text-slate-400">
                  Installments touched:{" "}
                  {approvalResult.touched
                    .map((t) => `#${t.number} ${formatRWF(t.applied)}`)
                    .join(", ")}
                </p>
              )}
            </div>
            <button
              onClick={() => setApprovalResult(null)}
              aria-label="Dismiss approval result"
              className="p-1.5 text-slate-500 hover:text-slate-300 rounded-lg"
            >
              <XCircle size={16} />
            </button>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-4 md:p-5">
        <div className="space-y-3 md:flex md:items-center md:justify-between md:gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={18} />
            <input
              type="text"
              placeholder="Search this page: loan, client, reference..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-10 py-2.5 md:py-3 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-transparent transition-all text-base"
            />
          </div>
          <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
            <div className="relative flex-1">
              <select
                value={statusFilter}
                onChange={(e) => changeFilter(setStatusFilter)(e.target.value)}
                className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 md:py-3 pr-10 text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-transparent transition-all appearance-none text-base"
              >
                <option value="all">All Statuses</option>
                <option value="PENDING_REVIEW">Pending Review</option>
                <option value="RESUBMITTED">Resubmitted</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" size={16} />
            </div>
            <div className="relative flex-1">
              <select
                value={clientFilter}
                onChange={(e) => changeFilter(setClientFilter)(e.target.value)}
                className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 md:py-3 pr-10 text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-transparent transition-all appearance-none text-base"
              >
                <option value="all">All Clients</option>
                {(clients.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName ?? c.id}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" size={16} />
            </div>
            <div className="relative flex-1">
              <select
                value={loanFilter}
                onChange={(e) => changeFilter(setLoanFilter)(e.target.value)}
                className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 md:py-3 pr-10 text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-transparent transition-all appearance-none text-base"
              >
                <option value="all">All Loans</option>
                {(loans.data ?? []).map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.loanNumber}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" size={16} />
            </div>
          </div>
        </div>
      </div>

      {queue.error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 flex items-start gap-3">
          <AlertCircle size={16} className="text-red-400 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-red-400 text-sm font-medium">{queue.error}</p>
            <p className="text-red-300/70 text-xs mt-1">The review queue could not be loaded.</p>
          </div>
          <button
            onClick={() => void queue.reload()}
            className="px-3 py-1.5 text-xs border border-red-500/30 rounded-lg text-red-300 hover:bg-red-500/10 transition-colors"
          >
            Retry
          </button>
        </div>
      )}

      {actionError && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 flex items-start gap-3">
          <AlertCircle size={16} className="text-red-400 flex-shrink-0 mt-0.5" />
          <p className="text-red-400 text-sm font-medium flex-1">{actionError}</p>
        </div>
      )}

      {/* Submissions List */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
        {queue.loading && rows.length === 0 ? (
          <div className="p-8 md:p-12 flex items-center justify-center gap-3 text-slate-400">
            <Loader2 size={18} className="animate-spin" />
            <span className="text-sm">Loading the review queue...</span>
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="p-8 md:p-12 text-center">
            <p className="text-slate-400 text-base md:text-lg">No submissions found</p>
            <p className="text-slate-500 mt-1 text-sm">
              {queue.loading ? "Refreshing..." : "Try adjusting your filters"}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card View */}
            <div className={`block md:hidden p-3 space-y-3 ${queue.loading ? "opacity-60" : ""}`}>
              {visibleRows.map((sub) => (
                <div key={sub.id} className="bg-[#0d1626] border border-[#1e2d45] rounded-xl p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-slate-200 truncate">{sub.client?.fullName ?? "Client"}</p>
                      <p className="text-xs text-slate-500 font-mono">{sub.loan?.loanNumber}</p>
                    </div>
                    <PaymentSubmissionStatusBadge status={sub.status} />
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <p className="text-slate-500">Submitted</p>
                      <p className="text-slate-300 font-mono">{formatDate(sub.createdAt)}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Installment</p>
                      <p className="text-slate-300 font-mono">
                        #{sub.schedule?.installmentNumber}{" "}
                        {sub.schedule && <RepaymentStatusBadge status={sub.schedule.status} />}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Amount</p>
                      <p className="text-emerald-400 font-mono font-medium">{formatRWF(sub.amount)}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Method</p>
                      <p className="text-slate-300 truncate">{methodLabel[sub.method] ?? sub.method}{sub.carrier ? ` · ${sub.carrier}` : ""}</p>
                    </div>
                    <div className="col-span-2">
                      <p className="text-slate-500">Reference</p>
                      <p className="text-slate-300 font-mono truncate">{sub.reference ?? "—"}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-2 border-t border-[#1e2d45]">
                    <button
                      onClick={() => openDetails(sub)}
                      className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 bg-[#0d1626] border border-[#1e2d45] rounded-lg text-slate-400 hover:text-emerald-400 hover:border-emerald-500/50 transition-colors text-xs"
                    >
                      <Eye size={13} /> View
                    </button>
                    {isPending(sub) && (
                      <>
                        <button
                          onClick={() => void approve.execute(sub)}
                          disabled={busy}
                          className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-500/20 border border-emerald-500/30 rounded-lg text-emerald-400 hover:bg-emerald-500/30 transition-colors text-xs disabled:opacity-50"
                        >
                          {approve.pending ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                          Approve
                        </button>
                        <button
                          onClick={() => openDetails(sub)}
                          disabled={busy}
                          className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 bg-red-500/20 border border-red-500/30 rounded-lg text-red-400 hover:bg-red-500/30 transition-colors text-xs disabled:opacity-50"
                        >
                          <XCircle size={13} /> Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table View */}
            <div className={`hidden md:block overflow-x-auto ${queue.loading ? "opacity-60" : ""}`}>
              <table className="w-full text-sm min-w-[1000px]">
                <thead>
                  <tr className="border-b border-[#1e2d45]">
                    {["Submitted", "Client", "Loan", "Installment", "Amount", "Method", "Reference", "Status", "Actions"].map((h) => (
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
                  {visibleRows.map((sub) => (
                    <tr
                      key={sub.id}
                      className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="px-4 py-3.5 text-slate-300 whitespace-nowrap">{formatDate(sub.createdAt)}</td>
                      <td className="px-4 py-3.5 text-slate-200 font-medium whitespace-nowrap">
                        {sub.client?.fullName ?? "—"}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-400">{sub.loan?.loanNumber}</td>
                      <td className="px-4 py-3.5">
                        <span className="flex items-center gap-1">
                          #{sub.schedule?.installmentNumber}
                          {sub.schedule && <RepaymentStatusBadge status={sub.schedule.status} />}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono font-semibold text-emerald-400 whitespace-nowrap">
                        {formatRWF(sub.amount)}
                      </td>
                      <td className="px-4 py-3.5 text-slate-400 whitespace-nowrap">{methodLabel[sub.method] ?? sub.method}{sub.carrier ? ` · ${sub.carrier}` : ""}</td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-400">{sub.reference ?? "—"}</td>
                      <td className="px-4 py-3.5">
                        <PaymentSubmissionStatusBadge status={sub.status} />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => openDetails(sub)}
                            className="p-2 rounded-lg text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors"
                            title="View details"
                          >
                            <Eye size={16} />
                          </button>
                          {isPending(sub) && (
                            <>
                              <button
                                onClick={() => void approve.execute(sub)}
                                disabled={busy}
                                className="p-2 rounded-lg text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors disabled:opacity-50"
                                title="Approve"
                              >
                                {approve.pending ? (
                                  <Loader2 size={16} className="animate-spin" />
                                ) : (
                                  <CheckCircle2 size={16} />
                                )}
                              </button>
                              <button
                                onClick={() => openDetails(sub)}
                                disabled={busy}
                                className="p-2 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-50"
                                title="Reject (reason required)"
                              >
                                <XCircle size={16} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Paging - driven off the returned row count, see the note above */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[#1e2d45]">
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-500">Page {page}</span>
                <div className="relative">
                  <select
                    value={limit}
                    onChange={(e) => {
                      setLimit(Number(e.target.value))
                      setPage(1)
                    }}
                    className="bg-[#0d1626] border border-[#1e2d45] rounded-lg px-3 py-1.5 pr-8 text-xs text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 appearance-none"
                  >
                    {PAGE_SIZES.map((size) => (
                      <option key={size} value={size}>
                        {size} per page
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" size={12} />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1 || queue.loading}
                  className="flex items-center gap-1 px-3 py-1.5 border border-[#1e2d45] rounded-lg text-xs text-slate-400 hover:text-slate-200 disabled:opacity-40 transition-colors"
                >
                  <ChevronLeft size={13} /> Previous
                </button>
                <button
                  onClick={() => setPage((p) => p + 1)}
                  disabled={!hasNext || queue.loading}
                  className="flex items-center gap-1 px-3 py-1.5 border border-[#1e2d45] rounded-lg text-xs text-slate-400 hover:text-slate-200 disabled:opacity-40 transition-colors"
                >
                  Next <ChevronRight size={13} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Detail Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 md:p-4 bg-black/60"
          onClick={() => setSelected(null)}
        >
          <div
            className="bg-[#111827] border border-[#1e2d45] rounded-2xl w-full max-w-4xl max-h-[95vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-3 md:p-5 border-b border-[#1e2d45] flex items-center justify-between sticky top-0 bg-[#111827]">
              <h2 className="font-display text-lg md:text-xl text-slate-100">Submission Details</h2>
              <button
                onClick={() => setSelected(null)}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/5 transition-colors"
              >
                <XCircle size={20} />
              </button>
            </div>

            <div className="p-3 md:p-5 space-y-4 md:space-y-6">
              {/* Header Info */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-4">
                <div className="bg-[#0d1626] border border-[#1e2d45] rounded-xl p-3 md:p-4">
                  <p className="text-slate-500 text-xs md:text-sm">Loan</p>
                  <p className="font-mono font-medium text-slate-200 truncate">{selected.loan?.loanNumber}</p>
                </div>
                <div className="bg-[#0d1626] border border-[#1e2d45] rounded-xl p-3 md:p-4">
                  <p className="text-slate-500 text-xs md:text-sm">Client</p>
                  <p className="font-medium text-slate-200 truncate">
                    {selected.client?.fullName ?? "—"}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {[selected.client?.email, selected.client?.phone].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <div className="bg-[#0d1626] border border-[#1e2d45] rounded-xl p-3 md:p-4">
                  <p className="text-slate-500 text-xs md:text-sm">Status</p>
                  <PaymentSubmissionStatusBadge status={selected.status} />
                </div>
              </div>

              {/* Payment Details */}
              <div className="bg-[#0d1626] border border-[#1e2d45] rounded-xl p-3 md:p-4">
                <h3 className="text-slate-200 font-semibold mb-3 flex items-center gap-2 text-sm md:text-base">
                  <FileText size={15} className="text-emerald-400" /> Payment submitted
                </h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
                  <div>
                    <p className="text-slate-500 text-xs md:text-sm">Amount Submitted</p>
                    <p className="font-mono font-semibold text-emerald-400 truncate">{formatRWF(selected.amount)}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 text-xs md:text-sm">Payment Date</p>
                    <p className="font-mono text-slate-200 truncate">{formatDate(selected.paymentDate)}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 text-xs md:text-sm">Method</p>
                    <p className="text-slate-200 truncate">{methodLabel[selected.method] ?? selected.method}{selected.carrier ? ` · ${selected.carrier}` : ""}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 text-xs md:text-sm">Reference</p>
                    <p className="font-mono text-xs text-slate-300 truncate">{selected.reference ?? "—"}</p>
                  </div>
                </div>
                {selected.notes && (
                  <div className="mt-3 md:mt-4 p-2 md:p-3 bg-slate-800/50 rounded-lg border border-[#1e2d45]">
                    <p className="text-slate-500 text-xs md:text-sm">Notes</p>
                    <p className="text-slate-200 mt-1 text-sm">{selected.notes}</p>
                  </div>
                )}
              </div>

              {/* Installment Details */}
              {selected.schedule && (
                <div className="bg-[#0d1626] border border-[#1e2d45] rounded-xl p-3 md:p-4">
                  <h3 className="text-slate-200 font-semibold mb-3 flex items-center gap-2 text-sm md:text-base">
                    <FileText size={15} className="text-indigo-400" /> Installment being paid
                  </h3>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
                    <div>
                      <p className="text-slate-500 text-xs md:text-sm">Installment</p>
                      <p className="font-mono font-medium text-slate-200">#{selected.schedule.installmentNumber}</p>
                    </div>
                    <div>
                      <p className="text-slate-500 text-xs md:text-sm">Due Date</p>
                      <p className="font-mono text-slate-200">{formatDate(selected.schedule.dueDate)}</p>
                    </div>
                    <div>
                      <p className="text-slate-500 text-xs md:text-sm">Amount Due</p>
                      <p className="font-mono font-medium text-slate-200">{formatRWF(selected.schedule.amountDue)}</p>
                    </div>
                    <div>
                      <p className="text-slate-500 text-xs md:text-sm">Outstanding</p>
                      <p className="font-mono font-medium text-slate-200">
                        {formatRWF(selected.schedule.remainingBalance)}
                      </p>
                    </div>
                    <div className="md:col-span-2">
                      <p className="text-slate-500 text-xs md:text-sm">Status</p>
                      <RepaymentStatusBadge status={selected.schedule.status} />
                    </div>
                  </div>
                </div>
              )}

              {/* Evidence */}
              <div className="bg-[#0d1626] border border-[#1e2d45] rounded-xl p-3 md:p-4 space-y-3">
                <h3 className="text-slate-200 font-semibold flex items-center gap-2 text-sm md:text-base">
                  <FileText size={15} className="text-blue-400" /> Evidence file
                </h3>
                {selected.evidenceUrl ? (
                  <EvidenceFile
                    url={adminEvidenceUrl(selected.evidenceUrl)}
                    fileName={selected.evidenceFileName}
                    mimeType={selected.evidenceMimeType}
                  />
                ) : (
                  <p className="text-sm text-slate-500">No evidence file was attached to this submission.</p>
                )}
              </div>

              {/* Rejection Reason */}
              {selected.rejectionReason && (
                <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3 md:p-4">
                  <h3 className="text-red-400 font-semibold mb-2 flex items-center gap-2 text-sm">
                    <XCircle size={15} /> Rejection reason
                  </h3>
                  <p className="text-red-300 text-sm">{selected.rejectionReason}</p>
                  {selected.reviewedAt && (
                    <p className="text-xs text-slate-500 mt-2">Rejected on {formatDate(selected.reviewedAt)}</p>
                  )}
                </div>
              )}

              {/* Approval Info */}
              {selected.status === "APPROVED" && selected.reviewedAt && (
                <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3 md:p-4">
                  <h3 className="text-emerald-400 font-semibold mb-2 flex items-center gap-2 text-sm">
                    <CheckCircle2 size={15} /> Approved
                  </h3>
                  <p className="text-emerald-300 text-sm">Approved on {formatDate(selected.reviewedAt)}</p>
                </div>
              )}

              {/* Actions for pending/resubmitted */}
              {isPending(selected) && (
                <div className="space-y-3 pt-3 md:pt-4 border-t border-[#1e2d45]">
                  <div className="flex flex-col sm:flex-row gap-3">
                    <button
                      onClick={() => void approve.execute(selected)}
                      disabled={busy}
                      className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 md:py-3 bg-emerald-500 hover:bg-emerald-400 text-white rounded-xl transition-colors font-medium text-sm disabled:opacity-50"
                    >
                      {approve.pending ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                      Approve Payment
                    </button>
                    <button
                      onClick={() => void reject.execute({ id: selected.id, reason: rejectReason.trim() })}
                      disabled={busy || rejectReason.trim().length < 3}
                      className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 md:py-3 bg-red-500 hover:bg-red-400 text-white rounded-xl transition-colors font-medium text-sm disabled:opacity-50"
                    >
                      {reject.pending ? <Loader2 size={16} className="animate-spin" /> : <XCircle size={16} />}
                      Reject Submission
                    </button>
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">
                      Rejection reason (required, min 3 characters)
                    </label>
                    <textarea
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      rows={2}
                      placeholder="Why is this evidence not acceptable?"
                      className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-emerald-500/50 transition-colors"
                    />
                    {rejectReason.trim().length > 0 && rejectReason.trim().length < 3 && (
                      <p className="text-xs text-amber-400 mt-1.5">A rejection reason is required.</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
