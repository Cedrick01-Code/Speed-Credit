import { useEffect, useRef, useState } from "react"
import { useApiData, useAction } from "../../hooks/useApi"
import { fetchBlob, mutate } from "../../services/api"
import { formatRWF, formatDate } from "../../utils/format"
import type {
  ApiEligibleInstallment,
  ApiLoanWithSchedules,
  ApiPaymentSubmission,
  PaymentMethod,
  RepaymentStatus,
} from "../../types"
import {
  RepaymentStatusBadge,
  PaymentSubmissionStatusBadge,
} from "../../components/ui/Badge"
import RepaymentCountdown from "../../components/ui/RepaymentCountdown"
import {
  Upload,
  File,
  FileText,
  AlertCircle,
  CheckCircle,
  XCircle,
  Save,
  Loader2,
  ChevronDown,
  Eye,
  RotateCcw,
} from "lucide-react"

const methodLabel: Record<PaymentMethod, string> = {
  CASH: "Cash",
  BANK_TRANSFER: "Bank Transfer",
  MOBILE_MONEY: "Mobile Money",
  OTHER: "Other",
}

const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp", "application/pdf"]
const MAX_FILE_SIZE = 5 * 1024 * 1024 // matches the server's default MAX_UPLOAD_BYTES

/** GET /client/payment-evidence joins the loan number and the installment row. */
type EvidenceRow = ApiPaymentSubmission & {
  method: PaymentMethod
  loan: { loanNumber: string }
  schedule: {
    installmentNumber: number
    dueDate: string
    amountDue: number
    status: RepaymentStatus
  }
}

type EvidenceInput = {
  loanId: string
  scheduleId: string
  amount: string
  paymentDate: string
  method: PaymentMethod
  reference: string
  carrier: string
  notes: string
  file: File
}

/**
 * Evidence files are auth-gated, so they are streamed with fetchBlob and shown
 * through an object URL - a plain <img src> would just get a 401.
 */
type EvidenceViewer = {
  id: string
  url: string
  mimeType: string
  fileName: string
}

export default function ClientPaymentEvidence() {
  const loans = useApiData<ApiLoanWithSchedules[]>("/api/v1/client/loans")
  const submissions = useApiData<EvidenceRow[]>(
    "/api/v1/client/payment-evidence",
  )

  const [selectedLoanId, setSelectedLoanId] = useState<string>("")
  const [selectedScheduleId, setSelectedScheduleId] = useState<string>("")
  const [amount, setAmount] = useState<string>("")
  const [paymentDate, setPaymentDate] = useState<string>("")
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("BANK_TRANSFER")
  const [reference, setReference] = useState<string>("")
  const [carrier, setCarrier] = useState("")
  const [paymentMode, setPaymentMode] = useState<"FULL" | "AMOUNT">("FULL")
  const [notes, setNotes] = useState<string>("")
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null)
  const [evidencePreview, setEvidencePreview] = useState<string | null>(null)
  const [fileError, setFileError] = useState<string>("")
  const [submitDone, setSubmitDone] = useState(false)
  const [queuedOffline, setQueuedOffline] = useState(false)

  const installments = useApiData<ApiEligibleInstallment[]>(
    selectedLoanId
      ? `/api/v1/client/loans/${selectedLoanId}/eligible-installments`
      : null,
    undefined,
    [selectedLoanId],
  )

  // One idempotency key per submission attempt: a retry of the same payload is
  // replayed by the server instead of posting the payment twice.
  const attemptRef = useRef<{ key: string; signature: string } | null>(null)
  const blobUrlsRef = useRef<string[]>([])
  const formRef = useRef<HTMLDivElement | null>(null)

  const [viewer, setViewer] = useState<EvidenceViewer | null>(null)
  const [viewerLoading, setViewerLoading] = useState(false)
  const [viewerError, setViewerError] = useState<string | null>(null)

  useEffect(
    () => () => {
      blobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url))
      blobUrlsRef.current = []
    },
    [],
  )

  const submit = useAction<EvidenceInput, { queued: boolean; submission: ApiPaymentSubmission | null }>(
    async (input) => {
      const paymentDate = new Date(`${input.paymentDate}T00:00:00.000`).toISOString()
      const normalizedAmount = String(Math.round(Number(input.amount)))
      const reference = input.reference.trim()
      const carrier = input.carrier.trim()
      const notes = input.notes.trim()
      const fileName = input.file.name || "evidence"
      const fileBytes = await input.file.arrayBuffer()
      const fileDigest = Array.from(
        new Uint8Array(await crypto.subtle.digest("SHA-256", fileBytes)),
        (byte) => byte.toString(16).padStart(2, "0"),
      ).join("")
      const signature = JSON.stringify({
        loanId: input.loanId,
        scheduleId: input.scheduleId,
        amount: normalizedAmount,
        paymentDate,
        method: input.method,
        carrier: carrier || null,
        reference: reference || null,
        notes: notes || null,
        fileName,
        mimeType: input.file.type,
        fileSize: input.file.size,
        fileDigest,
      })
      if (!attemptRef.current || attemptRef.current.signature !== signature) {
        attemptRef.current = { key: crypto.randomUUID(), signature }
      }

      const formData = new FormData()
      formData.append("loanId", input.loanId)
      formData.append("scheduleId", input.scheduleId)
      formData.append("amount", normalizedAmount)
      formData.append("paymentDate", paymentDate)
      formData.append("method", input.method)
      if (reference) formData.append("reference", reference)
      if (carrier) formData.append("carrier", carrier)
      if (notes) formData.append("notes", notes)
      formData.append("evidence", input.file, fileName)

      // Offline, this write (file included) is parked in IndexedDB with the same
      // idempotency key, so reconnecting sends it exactly once.
      const result = await mutate<ApiPaymentSubmission>(
        "/api/v1/client/payment-evidence",
        {
          method: "POST",
          form: formData,
          idempotencyKey: attemptRef.current.key,
          scope: "payment-evidence",
        },
      )

      return result.status === "queued"
        ? { queued: true, submission: null }
        : { queued: false, submission: result.data }
    },
  )

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    setFileError("")
    if (evidencePreview) {
      URL.revokeObjectURL(evidencePreview)
      blobUrlsRef.current = blobUrlsRef.current.filter(
        (url) => url !== evidencePreview,
      )
    }
    setEvidenceFile(null)
    setEvidencePreview(null)

    if (!file) return

    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setFileError("Only JPG, PNG, GIF, WebP, and PDF files are allowed.")
      return
    }

    if (file.size > MAX_FILE_SIZE) {
      setFileError("File size must be less than 5MB.")
      return
    }

    setEvidenceFile(file)
    if (file.type.startsWith("image/")) {
      const url = URL.createObjectURL(file)
      blobUrlsRef.current.push(url)
      setEvidencePreview(url)
    } else {
      setEvidencePreview("pdf")
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitDone(false)
    setFileError("")

    if (!selectedLoanId || !selectedScheduleId) { setFileError("Choose a loan and installment."); return }
    if (!paymentDate || Number.isNaN(Date.parse(paymentDate))) { setFileError("Choose a valid payment date."); return }
    if (!evidenceFile) { setFileError("Upload payment evidence before submitting."); return }
    if (!Number.isFinite(Number(amount)) || Number(amount) <= 0 || Number(amount) > Number(selectedSchedule?.availableAmount ?? 0)) { setFileError("Enter an amount above zero and no greater than the remaining installment balance."); return }

    const result = await submit.execute({
      loanId: selectedLoanId,
      scheduleId: selectedScheduleId,
      amount,
      paymentDate,
      method: paymentMethod,
      reference: reference.trim(),
      carrier: carrier.trim(),
      notes,
      file: evidenceFile,
    })

    if (!result) return

    attemptRef.current = null
    setQueuedOffline(result.queued)
    setSubmitDone(true)
    setAmount("")
    setPaymentDate("")
    setReference("")
    setCarrier("")
    setNotes("")
    setEvidenceFile(null)
    if (evidencePreview && evidencePreview !== "pdf") {
      URL.revokeObjectURL(evidencePreview)
      blobUrlsRef.current = blobUrlsRef.current.filter(
        (url) => url !== evidencePreview,
      )
    }
    setEvidencePreview(null)
    setSelectedScheduleId("")
    void installments.reload()
    void submissions.reload()
    void loans.reload()
  }

  const openEvidence = async (row: EvidenceRow) => {
    if (!row.evidenceUrl) return
    setViewerLoading(true)
    setViewerError(null)
    try {
      const blob = await fetchBlob(row.evidenceUrl)
      const url = URL.createObjectURL(blob)
      blobUrlsRef.current.push(url)
      setViewer({
        id: row.id,
        url,
        mimeType: row.evidenceMimeType ?? blob.type,
        fileName: row.evidenceFileName ?? "payment-evidence",
      })
    } catch (cause) {
      setViewerError(
        cause instanceof Error ? cause.message : "Could not open this file.",
      )
    } finally {
      setViewerLoading(false)
    }
  }

  const closeEvidence = () => {
    if (viewer) {
      URL.revokeObjectURL(viewer.url)
      blobUrlsRef.current = blobUrlsRef.current.filter((u) => u !== viewer.url)
    }
    setViewer(null)
    setViewerError(null)
  }

  const resubmit = (row: EvidenceRow) => {
    // The backend has no previousSubmissionId field, so a resubmission is simply
    // a fresh submission for the same installment once the old one was rejected.
    setSelectedLoanId(row.loanId)
    setSelectedScheduleId(row.scheduleId)
    setSubmitDone(false)
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  const payableLoans = (loans.data ?? []).filter((l) =>
    ["ACTIVE", "OVERDUE", "DEFAULTED"].includes(l.status),
  )
  const approvedAwaitingDisbursement = (loans.data ?? []).filter(
    (loan) => loan.status === "APPROVED" && !loan.disbursedAt,
  )
  const rows = installments.data ?? []
  const selectedSchedule = rows.find((s) => s.id === selectedScheduleId) ?? null
  useEffect(() => {
    if (paymentMode === "FULL" && selectedSchedule) setAmount(String(selectedSchedule.availableAmount))
  }, [paymentMode, selectedSchedule?.id, selectedSchedule?.availableAmount])
  const allSubmissions = submissions.data ?? []
  const loanSubmissions = selectedLoanId
    ? allSubmissions.filter((s) => s.loanId === selectedLoanId)
    : allSubmissions

  const amountInvalid =
    selectedSchedule !== null &&
    amount !== "" &&
    Number(amount) > selectedSchedule.availableAmount

  return (
    <div className="space-y-4 md:space-y-6 pb-8 md:pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div>
          <h1 className="font-display text-xl md:text-2xl text-slate-100 mb-1">
            Payment Evidence
          </h1>
          <p className="text-slate-500 text-xs md:text-sm">
            Submit payment evidence for administrator verification
          </p>
        </div>
      </div>

      {loans.error && (
        <div className="bg-[#111827] border border-red-500/30 rounded-2xl p-4 flex items-start gap-3">
          <AlertCircle size={18} className="text-red-400 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm text-slate-200 font-medium">
              Could not load your loans
            </p>
            <p className="text-sm text-slate-500 mt-0.5">{loans.error}</p>
          </div>
          <button
            onClick={() => void loans.reload()}
            className="text-xs text-emerald-400 hover:text-emerald-300 whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {/* Submission Form */}
      <div ref={formRef} className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-4 md:p-5">
        <h2 className="text-slate-200 font-semibold mb-4 flex items-center gap-2 text-sm md:text-base">
          <FileText size={16} className="text-emerald-400" />
          Submit New Payment Evidence
        </h2>

        {submitDone && (
          <div className="mb-4 p-3 md:p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex items-start gap-3 text-emerald-400">
            <CheckCircle size={18} className="flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-sm">
                {queuedOffline ? "Evidence saved on this device" : "Evidence submitted successfully!"}
              </p>
              <p className="text-xs md:text-sm text-emerald-300 mt-0.5">
                {queuedOffline
                  ? "You are offline. It will be sent automatically - with the same idempotency key - as soon as the connection returns."
                  : "Your submission is now pending administrator review."}
              </p>
            </div>
          </div>
        )}

        {submit.error && (
          <div className="mb-4 p-3 md:p-4 bg-red-500/10 border border-red-500/30 rounded-xl flex items-start gap-3 text-red-400">
            <AlertCircle size={18} className="flex-shrink-0 mt-0.5" />
            <p className="text-sm">{submit.error}</p>
          </div>
        )}

        {payableLoans.length === 0 && !loans.loading ? (
          approvedAwaitingDisbursement.length > 0 ? (
            <div className="space-y-4 py-2">
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
                <p className="font-semibold text-amber-200">Your loan is approved and awaiting disbursement.</p>
                <p className="mt-1 text-sm leading-relaxed text-slate-300">
                  Payment evidence opens after the loan team records the funds as released. Your schedule and first payment date are already set below.
                </p>
              </div>
              {approvedAwaitingDisbursement.map((loan) => (
                <div key={loan.id} className="flex flex-col gap-3 rounded-xl border border-[#1e2d45] bg-[#0d1626] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-mono text-sm font-semibold text-slate-100">{loan.loanNumber}</p>
                    <p className="mt-1 text-xs text-slate-400">Approved · start date {formatDate(loan.startDate)} · {loan.paymentFrequency.toLowerCase()} schedule</p>
                  </div>
                  <RepaymentCountdown schedules={loan.schedules} disbursed={false} />
                </div>
              ))}
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-slate-400">
              You have no loan open for payments right now.
            </p>
          )
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Loan & Installment Selectors */}
            <div className="space-y-3 md:grid md:grid-cols-2 md:gap-4">
              <div>
                <label className="block text-xs md:text-sm text-slate-400 mb-1">
                  Loan <span className="text-red-400">*</span>
                </label>
                <div className="relative">
                  <select
                    value={selectedLoanId}
                    onChange={(e) => {
                      setSelectedLoanId(e.target.value)
                      setSelectedScheduleId("")
                      setSubmitDone(false)
                    }}
                    className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 md:py-3 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-transparent transition-all appearance-none pr-10"
                    required
                  >
                    <option value="">Select a loan</option>
                    {payableLoans.map((loan) => (
                      <option key={loan.id} value={loan.id}>
                        {loan.loanNumber} — {formatRWF(loan.outstandingBalance)} outstanding
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" size={16} />
                </div>
              </div>

              <div>
                <label className="block text-xs md:text-sm text-slate-400 mb-1">
                  Installment <span className="text-red-400">*</span>
                </label>
                <div className="relative">
                  <select
                    value={selectedScheduleId}
                    onChange={(e) => setSelectedScheduleId(e.target.value)}
                    disabled={!selectedLoanId || installments.loading}
                    className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 md:py-3 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-transparent transition-all appearance-none pr-10 disabled:opacity-50 disabled:cursor-not-allowed"
                    required
                  >
                    <option value="">
                      {installments.loading
                        ? "Loading installments…"
                        : "Select an installment"}
                    </option>
                    {rows.map((s) => (
                      <option
                        key={s.id}
                        value={s.id}
                      >
                        #{s.paymentNumber} — Due {formatDate(s.dueDate)} —{" "}
                        {formatRWF(s.amountDue)} — {s.status}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" size={16} />
                </div>
                {selectedLoanId &&
                  installments.data !== null &&
                  rows.length === 0 && (
                    <p className="mt-1.5 text-xs text-slate-500">
                      No installment is open for evidence on this loan.
                    </p>
                  )}
                {selectedScheduleId &&
                  installments.data !== null &&
                  !selectedSchedule && (
                    <p className="mt-1.5 text-xs text-amber-300 flex items-center gap-1">
                      <AlertCircle size={10} /> That installment is no longer
                      open for evidence — select another one.
                    </p>
                  )}
                {installments.error && (
                  <p className="mt-1.5 text-xs text-red-400 flex items-center gap-1">
                    <AlertCircle size={10} /> {installments.error}
                  </p>
                )}
              </div>
            </div>

            {/* Installment Details Card */}
            {selectedSchedule && (
              <div className="bg-[#0d1626] border border-[#1e2d45] rounded-xl p-3 md:p-4">
                <h3 className="text-xs md:text-sm font-semibold text-slate-300 mb-3 flex items-center gap-1.5">
                  <File size={12} /> Installment Details
                </h3>
                <div className="grid grid-cols-2 gap-3 md:gap-4 text-xs md:text-sm">
                  <div className="p-2 bg-[#0b1120] rounded-lg">
                    <p className="text-slate-500 text-xs">Amount Due</p>
                    <p className="font-mono font-medium text-slate-200 truncate">{formatRWF(selectedSchedule.amountDue)}</p>
                  </div>
                  <div className="p-2 bg-[#0b1120] rounded-lg">
                    <p className="text-slate-500 text-xs">Due Date</p>
                    <p className="font-mono font-medium text-slate-200 truncate">{formatDate(selectedSchedule.dueDate)}</p>
                  </div>
                  <div className="p-2 bg-[#0b1120] rounded-lg">
                    <p className="text-slate-500 text-xs">Still Owed</p>
                    <p className="font-mono font-medium text-slate-200 truncate">{formatRWF(selectedSchedule.availableAmount)}</p>
                  </div>
                  <div className="p-2 bg-[#0b1120] rounded-lg">
                    <p className="text-slate-500 text-xs">Status</p>
                    <div className="inline-block">
                      <RepaymentStatusBadge status={selectedSchedule.status} />
                    </div>
                  </div>
                </div>
                {selectedSchedule.hasPendingSubmission && (
                  <p className="mt-3 text-xs text-amber-300 flex items-center gap-1.5">
                    <AlertCircle size={11} /> {formatRWF(selectedSchedule.pendingAmount)} is reserved in other evidence awaiting review. You can submit another payment for the remaining available balance.
                  </p>
                )}
              </div>
            )}

            {/* Amount & Payment Date */}
            <div className="space-y-3 md:grid md:grid-cols-2 md:gap-4">
              <div className="md:col-span-2">
                <span className="mb-2 block text-xs md:text-sm text-slate-400">How much are you paying?</span>
                <div className="grid gap-2 sm:grid-cols-2">
                  <button type="button" onClick={() => { setPaymentMode("FULL"); if (selectedSchedule) setAmount(String(selectedSchedule.availableAmount)) }} className={`rounded-xl border p-3 text-left ${paymentMode === "FULL" ? "border-emerald-500/50 bg-emerald-500/10" : "border-[#1e2d45] bg-[#0d1626]"}`}>
                    <span className="block text-sm font-medium text-slate-100">Pay full available balance</span>
                    <span className="mt-1 block text-xs text-slate-400">{selectedSchedule ? formatRWF(selectedSchedule.availableAmount) : "Choose an installment first"}</span>
                  </button>
                  <button type="button" onClick={() => setPaymentMode("AMOUNT")} className={`rounded-xl border p-3 text-left ${paymentMode === "AMOUNT" ? "border-emerald-500/50 bg-emerald-500/10" : "border-[#1e2d45] bg-[#0d1626]"}`}>
                    <span className="block text-sm font-medium text-slate-100">Pay an amount</span>
                    <span className="mt-1 block text-xs text-slate-400">Enter the amount you paid</span>
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs md:text-sm text-slate-400 mb-1">
                  Amount Paid (RWF) <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={amount ? Number(amount).toLocaleString("en-RW") : ""}
                  readOnly={paymentMode === "FULL"}
                  onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))}
                  inputMode="numeric"
                  className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 md:py-3 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-transparent transition-all text-base"
                  placeholder="Enter amount paid"
                  required
                />
                {amountInvalid && (
                  <p className="mt-1.5 text-xs text-red-400 flex items-center gap-1">
                    <AlertCircle size={10} /> More than the{" "}
                    {formatRWF(selectedSchedule?.availableAmount ?? 0)} currently available
                    on this installment.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs md:text-sm text-slate-400 mb-1">
                  Payment Date <span className="text-red-400">*</span>
                </label>
                <input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  max={new Date().toISOString().split("T")[0]}
                  className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 md:py-3 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-transparent transition-all text-base"
                  required
                />
              </div>
            </div>

            {/* Payment Method & Reference */}
            <div className="space-y-3 md:grid md:grid-cols-2 md:gap-4">
              <div>
                <label className="block text-xs md:text-sm text-slate-400 mb-1">
                  Payment Method <span className="text-red-400">*</span>
                </label>
                <div className="relative">
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 md:py-3 text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-transparent transition-all appearance-none pr-10 text-base"
                    required
                  >
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="MOBILE_MONEY">Mobile Money</option>
                    <option value="CASH">Cash</option>
                    <option value="OTHER">Other</option>
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" size={16} />
                </div>
              </div>

              <div>
                <label className="block text-xs md:text-sm text-slate-400 mb-1">
                  Transaction/Reference ID (Optional)
                </label>
                <input
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 md:py-3 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-transparent transition-all text-base"
                  placeholder="e.g., TRF-12345, MM-67890"
                />
              </div>
            </div>

            {(paymentMethod === "MOBILE_MONEY" || paymentMethod === "BANK_TRANSFER") && (
              <div>
                <label className="block text-xs md:text-sm text-slate-400 mb-1">Carrier or bank (Optional)</label>
                <input type="text" value={carrier} onChange={(e) => setCarrier(e.target.value)} maxLength={100} className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 md:py-3 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50" placeholder={paymentMethod === "MOBILE_MONEY" ? "MTN, Airtel Money…" : "Bank name"} />
              </div>
            )}

            {/* File Upload */}
            <div>
              <label className="block text-xs md:text-sm text-slate-400 mb-1">
                Payment Evidence <span className="text-red-400">*</span>
              </label>
              <div className="relative">
                <input
                  type="file"
                  id="evidence-file"
                  accept=".jpg,.jpeg,.png,.gif,.webp,.pdf"
                  onChange={handleFileChange}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  required
                />
                <label
                  htmlFor="evidence-file"
                  className={`flex flex-col items-center justify-center gap-2 md:gap-3 p-4 md:p-6 border-2 border-dashed rounded-xl transition-all cursor-pointer ${
                    evidenceFile
                      ? "border-emerald-500/50 bg-emerald-500/5"
                      : "border-[#1e2d45] hover:border-emerald-500/50 hover:bg-white/5"
                  }`}
                >
                  {evidencePreview ? (
                    evidencePreview === "pdf" ? (
                      <div className="flex flex-col items-center gap-2 text-emerald-400 text-center">
                        <File size={28} />
                        <span className="font-medium text-sm md:text-base">PDF Document</span>
                        <span className="text-xs text-slate-400 truncate max-w-[250px]">{evidenceFile?.name}</span>
                        <span className="text-xs text-slate-500">{evidenceFile && formatFileSize(evidenceFile.size)}</span>
                      </div>
                    ) : (
                      <div className="relative max-w-full">
                        <img
                          src={evidencePreview}
                          alt="Evidence preview"
                          className="max-h-[150px] md:max-h-[200px] max-w-full rounded-lg mx-auto"
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault()
                            setEvidenceFile(null)
                            if (evidencePreview !== "pdf") {
                              URL.revokeObjectURL(evidencePreview)
                              blobUrlsRef.current = blobUrlsRef.current.filter(
                                (url) => url !== evidencePreview,
                              )
                            }
                            setEvidencePreview(null)
                          }}
                          className="absolute top-1 right-1 p-1.5 bg-red-500/90 text-white rounded-full hover:bg-red-500 transition-colors shadow-lg"
                          aria-label="Remove file"
                        >
                          <XCircle size={12} />
                        </button>
                      </div>
                    )
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-slate-500 text-center">
                      <Upload size={28} />
                      <span className="text-sm md:text-base">Click or drag to upload evidence</span>
                      <span className="text-xs">JPG, PNG, or PDF (max 5MB)</span>
                    </div>
                  )}
                </label>
              </div>
              {fileError && (
                <p className="mt-1.5 text-xs text-red-400 flex items-center gap-1">
                  <AlertCircle size={10} />
                  {fileError}
                </p>
              )}
            </div>

            {/* Notes */}
            <div>
              <label className="block text-xs md:text-sm text-slate-400 mb-1">
                Notes (Optional)
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 md:py-3 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-transparent transition-all resize-none text-base"
                placeholder="Any additional notes about this payment..."
              />
            </div>

            {/* Submit Button */}
            <div className="pt-2 md:pt-4 border-t border-[#1e2d45]">
              <button
                type="submit"
                disabled={submit.pending || amountInvalid || !evidenceFile}
                className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 md:px-6 py-3 bg-emerald-500 hover:bg-emerald-400 text-white text-sm md:text-base rounded-xl transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {submit.pending ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                {submit.pending ? "Submitting..." : "Submit Evidence"}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Submission History */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
        <div className="px-4 py-3 md:px-6 md:py-4 border-b border-[#1e2d45] flex items-center justify-between gap-3">
          <h2 className="text-slate-200 font-semibold text-sm md:text-base">
            Submission History
          </h2>
          <button
            onClick={() => void submissions.reload()}
            className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
          >
            <RotateCcw size={11} /> Refresh
          </button>
        </div>

        {submissions.loading && !submissions.data ? (
          <div className="flex items-center justify-center gap-2 py-10 text-slate-400 text-sm">
            <Loader2 size={14} className="animate-spin" /> Loading submissions…
          </div>
        ) : submissions.error ? (
          <div className="p-4 md:p-6 flex items-start gap-3">
            <AlertCircle size={16} className="text-red-400 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-red-400">{submissions.error}</p>
          </div>
        ) : loanSubmissions.length === 0 ? (
          <div className="p-6 md:p-12 text-center">
            <FileText size={20} className="text-slate-600 mx-auto mb-2" />
            <p className="text-slate-400 text-sm">
              {selectedLoanId
                ? "No payment evidence submitted for this loan yet."
                : "No payment evidence submissions yet."}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card View */}
            <div className="block md:hidden p-3 space-y-3">
              {loanSubmissions.map((sub) => (
                <div
                  key={sub.id}
                  className="bg-[#0d1626] border border-[#1e2d45] rounded-xl p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-mono text-xs text-slate-400">{sub.loan.loanNumber}</span>
                    <PaymentSubmissionStatusBadge status={sub.status} />
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <p className="text-slate-500">Payment Date</p>
                      <p className="text-slate-300 font-mono">{formatDate(sub.paymentDate)}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Installment</p>
                      <p className="text-slate-300 font-mono">
                        #{sub.schedule.installmentNumber} —{" "}
                        {formatDate(sub.schedule.dueDate)}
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
                  {sub.evidenceUrl && (
                    <button
                      onClick={() => void openEvidence(sub)}
                      className="flex items-center gap-1 text-emerald-400 hover:text-emerald-300 text-xs underline"
                    >
                      <Eye size={12} /> View Evidence
                    </button>
                  )}
                  {sub.status === "REJECTED" && (
                    <div className="p-2 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-300 space-y-1.5">
                      <p className="font-medium flex items-center gap-1">
                        <AlertCircle size={10} /> Rejection Reason
                      </p>
                      <p>{sub.rejectionReason ?? "No reason recorded."}</p>
                      <button
                        onClick={() => resubmit(sub)}
                        className="text-emerald-400 hover:text-emerald-300 underline"
                      >
                        Resubmit this installment
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm min-w-[800px]">
                <thead>
                  <tr className="border-b border-[#1e2d45]">
                    {["Payment Date", "Loan", "Installment", "Amount", "Method", "Reference", "Status", "Evidence", "Rejection"].map((h) => (
                      <th key={h} className="text-left px-4 py-3 text-xs text-slate-500 uppercase tracking-wider font-medium whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {loanSubmissions.map((sub) => (
                    <tr key={sub.id} className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02] transition-colors">
                      <td className="px-4 py-3 text-slate-300 whitespace-nowrap">{formatDate(sub.paymentDate)}</td>
                      <td className="px-4 py-3 text-slate-500 font-mono text-xs">{sub.loan.loanNumber}</td>
                      <td className="px-4 py-3 text-slate-300">
                        #{sub.schedule.installmentNumber} —{" "}
                        {formatDate(sub.schedule.dueDate)}
                      </td>
                      <td className="px-4 py-3 font-mono font-medium text-emerald-400">{formatRWF(sub.amount)}</td>
                      <td className="px-4 py-3 text-slate-400">{methodLabel[sub.method] ?? sub.method}{sub.carrier ? ` · ${sub.carrier}` : ""}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-400">{sub.reference ?? "—"}</td>
                      <td className="px-4 py-3"><PaymentSubmissionStatusBadge status={sub.status} /></td>
                      <td className="px-4 py-3">
                        {sub.evidenceUrl ? (
                          <button
                            onClick={() => void openEvidence(sub)}
                            className="text-emerald-400 hover:text-emerald-300 text-sm underline"
                          >
                            View Evidence
                          </button>
                        ) : (
                          <span className="text-slate-600 text-xs">No file</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {sub.status === "REJECTED" ? (
                          <div className="flex flex-col gap-1">
                            <span
                              className="text-red-400/90 text-xs flex items-start gap-1"
                              title={sub.rejectionReason ?? "No reason recorded"}
                            >
                              <AlertCircle size={12} className="flex-shrink-0 mt-0.5" />
                              {(sub.rejectionReason ?? "Rejected").slice(0, 40)}
                              {(sub.rejectionReason ?? "Rejected").length > 40 ? "…" : ""}
                            </span>
                            <button
                              onClick={() => resubmit(sub)}
                              className="text-emerald-400 hover:text-emerald-300 text-xs underline flex items-center gap-1 w-fit"
                            >
                              <RotateCcw size={11} /> Resubmit
                            </button>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {viewerError && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-xl text-sm text-red-400">
          <AlertCircle size={15} /> {viewerError}
        </div>
      )}

      {viewer && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-[#1e2d45] flex items-center justify-between gap-3">
              <p className="text-sm text-slate-200 truncate">{viewer.fileName}</p>
              <div className="flex items-center gap-3 flex-shrink-0">
                <a
                  href={viewer.url}
                  download={viewer.fileName}
                  className="text-xs text-emerald-400 hover:text-emerald-300"
                >
                  Download
                </a>
                <button
                  onClick={closeEvidence}
                  className="text-slate-400 hover:text-slate-200"
                  aria-label="Close evidence"
                >
                  <XCircle size={16} />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-auto bg-[#0b1120]">
              {viewer.mimeType.startsWith("image/") ? (
                <img
                  src={viewer.url}
                  alt={viewer.fileName}
                  className="max-w-full mx-auto rounded-lg"
                />
              ) : (
                <p className="text-sm text-slate-400 text-center py-8">
                  This evidence is a {viewer.mimeType} file. Use Download to open
                  it — the browser will not preview it inline.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {viewerLoading && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 px-4 py-3 bg-[#111827] border border-[#1e2d45] rounded-xl text-sm text-slate-300">
          <Loader2 size={14} className="animate-spin" /> Opening evidence…
        </div>
      )}
    </div>
  )
}
