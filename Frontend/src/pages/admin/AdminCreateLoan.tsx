import { useMemo, useRef, useState } from "react"
import { Link, useSearchParams } from "react-router"
import { api } from "../../services/api"
import { useAction, useApiData } from "../../hooks/useApi"
import type {
  ApiApplication,
  ApiLoanWithSchedules,
  InterestMethod,
  PaymentFrequency,
  UserStatus,
} from "../../types"
import { formatDate, formatRWF } from "../../utils/format"
import { ToastContainer, type ToastType } from "../../components/ui/Toast"
import { ArrowLeft, CheckCircle, XCircle } from "lucide-react"

/** GET /admin/applications rows include the client and the KYC verdict. */
type AdminApplicationRow = ApiApplication & {
  client?: {
    id: string
    fullName: string | null
    email: string | null
    phone: string | null
    status?: UserStatus
  }
}

type ApproveBody = {
  interestRate: number
  interestMethod: InterestMethod
  penaltyRate: number
  paymentFrequency: PaymentFrequency
  startDate?: string
}

const fieldClass =
  "w-full bg-[#0d1626] border border-[#1e2d45] focus:border-emerald-500/50 rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors"
const labelClass =
  "text-xs text-slate-500 uppercase tracking-wider block mb-1.5"

function todayForDateInput(): string {
  const date = new Date()
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 10)
}

export default function AdminCreateLoan() {
  const applications = useApiData<AdminApplicationRow[]>(
    "/api/v1/admin/applications",
    undefined,
    [],
    15_000,
  )
  const [searchParams] = useSearchParams()
  const preselected = searchParams.get("applicationId") ?? ""

  const [applicationId, setApplicationId] = useState(preselected)
  const [terms, setTerms] = useState({
    interestRate: "",
    interestMethod: "REDUCING_BALANCE" as InterestMethod,
    penaltyRate: "0",
    paymentFrequency: "MONTHLY" as PaymentFrequency,
    startDate: todayForDateInput(),
  })
  const [rejectReason, setRejectReason] = useState("")
  const [issued, setIssued] = useState<ApiLoanWithSchedules | null>(null)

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

  const selected = useMemo(
    () => (applications.data ?? []).find((a) => a.id === applicationId) ?? null,
    [applications.data, applicationId],
  )

  const approve = useAction<ApproveBody, ApiLoanWithSchedules>(
    (body) =>
      // One key per submission attempt keeps a double click from creating two loans.
      api.post<ApiLoanWithSchedules>(
        `/api/v1/admin/applications/${applicationId}/approve`,
        body,
        { idempotencyKey: crypto.randomUUID() },
      ),
    (loan) => {
      setIssued(loan)
      pushToast(`Loan ${loan.loanNumber} created.`, "success")
      void applications.reload()
    },
  )

  const reject = useAction<{ reason: string }, ApiApplication>(
    (body) =>
      api.post<ApiApplication>(
        `/api/v1/admin/applications/${applicationId}/reject`,
        body,
      ),
    () => {
      pushToast("Application rejected.", "info")
      setApplicationId("")
      setRejectReason("")
      setTerms({
        interestRate: "",
        interestMethod: "REDUCING_BALANCE",
        penaltyRate: "0",
        paymentFrequency: "MONTHLY",
        startDate: todayForDateInput(),
      })
      void applications.reload()
    },
  )

  const set =
    (k: keyof typeof terms) =>
    (
      e: React.ChangeEvent<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >,
    ) =>
      setTerms((t) => ({ ...t, [k]: e.target.value }))

  const handleApprove = (e: React.FormEvent) => {
    e.preventDefault()
    const interestRate = Number(terms.interestRate)
    const penaltyRate = Number(terms.penaltyRate || "0")
    if (!applicationId) {
      pushToast("Choose an application first.", "warning")
      return
    }
    if (!Number.isFinite(interestRate) || interestRate < 0 || interestRate > 100) {
      pushToast("Interest rate must be between 0 and 100.", "warning")
      return
    }
    if (!Number.isFinite(penaltyRate) || penaltyRate < 0 || penaltyRate > 100) {
      pushToast("Penalty rate must be between 0 and 100.", "warning")
      return
    }
    if (!terms.startDate) {
      pushToast("Set the repayment start date before approving this loan.", "warning")
      return
    }
    void approve.execute({
      interestRate,
      interestMethod: terms.interestMethod,
      penaltyRate,
      paymentFrequency: terms.paymentFrequency,
      startDate: new Date(`${terms.startDate}T00:00:00.000Z`).toISOString(),
    })
  }

  const handleReject = (e: React.FormEvent) => {
    e.preventDefault()
    if (rejectReason.trim().length < 3) {
      pushToast("Give a reason (at least 3 characters).", "warning")
      return
    }
    void reject.execute({ reason: rejectReason.trim() })
  }

  if (applications.loading) {
    return (
      <div className="p-6 md:p-8 flex items-center justify-center min-h-[50vh]">
        <div className="w-8 h-8 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
      </div>
    )
  }

  if (applications.error) {
    return (
      <div className="p-6 md:p-8 max-w-3xl mx-auto">
        <Link
          to="/admin/loans"
          className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-300 text-sm mb-6 transition-colors"
        >
          <ArrowLeft size={14} />
          Back to Loans
        </Link>
        <div className="bg-[#111827] border border-red-500/30 rounded-2xl p-8 text-center">
          <p className="text-slate-300 text-sm mb-1">
            Could not load applications
          </p>
          <p className="text-slate-500 text-xs mb-4">{applications.error}</p>
          <button
            onClick={() => void applications.reload()}
            className="px-4 py-2 text-xs bg-emerald-500 hover:bg-emerald-400 text-white rounded-lg transition-colors"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  // Success view: render exactly what the server generated — the loan and
  // its schedule. Nothing here is recomputed in the browser.
  if (issued) {
    return (
      <div className="p-6 md:p-8 max-w-3xl mx-auto">
        <div className="text-center mb-8 pt-8">
          <div className="w-14 h-14 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mx-auto mb-4">
            <CheckCircle size={24} className="text-emerald-400" />
          </div>
          <h2 className="font-display text-2xl text-slate-100 mb-2">
            Loan {issued.loanNumber} issued
          </h2>
          <p className="text-slate-500 text-sm mb-6">
            Generated by the server from the approved application.
          </p>
          <div className="flex items-center justify-center gap-3">
            <Link
              to={`/admin/loans/${issued.id}`}
              className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-white rounded-xl text-sm font-medium transition-colors"
            >
              Open loan &amp; disburse
            </Link>
            <button
              onClick={() => {
                setIssued(null)
                setApplicationId("")
                setTerms((t) => ({ ...t, interestRate: "", startDate: todayForDateInput() }))
              }}
              className="px-5 py-2.5 border border-[#1e2d45] text-slate-400 hover:text-slate-200 rounded-xl text-sm transition-colors"
            >
              Issue another
            </button>
          </div>
        </div>

        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6 mb-5">
          <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">
            Terms (stored server-side)
          </h3>
          <div className="grid sm:grid-cols-2 gap-x-6">
            {[
              { label: "Principal", value: formatRWF(issued.principalAmount) },
              { label: "Interest rate", value: `${issued.interestRate}% p.a.` },
              {
                label: "Interest method",
                value:
                  issued.interestMethod === "FLAT"
                    ? "Flat Rate"
                    : "Reducing Balance",
              },
              { label: "Penalty rate", value: `${issued.penaltyRate}% / month` },
              {
                label: "Repayment period",
                value: `${issued.repaymentPeriod} month term · ${issued.paymentFrequency.toLowerCase()} · ${issued.schedules.length} installments`,
              },
              { label: "Total interest", value: formatRWF(issued.totalInterest) },
              { label: "Start date", value: formatDate(issued.startDate) },
              { label: "End date", value: formatDate(issued.endDate) },
            ].map(({ label, value }) => (
              <div
                key={label}
                className="flex justify-between py-2 border-b border-[#1e2d45] last:border-0"
              >
                <span className="text-sm text-slate-500">{label}</span>
                <span className="text-sm font-mono text-slate-200">{value}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#1e2d45]">
            <h3 className="text-slate-200 font-semibold">
              Repayment Schedule
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {["#", "Due Date", "Due", "Principal", "Interest", "Balance"].map(
                    (h) => (
                      <th
                        key={h}
                        className="text-left px-4 py-3 text-xs text-slate-500 uppercase tracking-wider font-medium whitespace-nowrap"
                      >
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {issued.schedules.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-[#1e2d45] last:border-0"
                  >
                    <td className="px-4 py-3 font-mono text-slate-500">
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
                    <td className="px-4 py-3 font-mono text-slate-300">
                      {formatRWF(row.remainingBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {issued.schedules.length === 0 && (
            <div className="py-8 text-center text-sm text-slate-500">
              The server returned no schedule rows.
            </div>
          )}
        </div>
        <ToastContainer toasts={toasts} removeToast={removeToast} />
      </div>
    )
  }

  const pending = (applications.data ?? []).filter(
    (a) => a.status === "SUBMITTED" || a.status === "UNDER_REVIEW",
  )

  return (
    <div className="p-6 md:p-8 max-w-3xl mx-auto">
      <Link
        to="/admin/loans"
        className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-300 text-sm mb-6 transition-colors"
      >
        <ArrowLeft size={14} />
        Back to Loans
      </Link>

      <div className="mb-8">
        <h1 className="font-display text-3xl text-slate-100 mb-1">
          Issue a Loan from an Application
        </h1>
        <p className="text-slate-500 text-sm">
          Loans are only created by approving a client application. The server
          verifies KYC and generates the repayment schedule — you set the
          terms.
        </p>
      </div>

      {pending.length === 0 ? (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-12 text-center">
          <p className="text-slate-400 mb-2">No applications await review.</p>
          <p className="text-slate-500 text-sm mb-6">
            A loan can be issued once a client submits an application and KYC
            passes.
          </p>
          <div className="flex items-center justify-center gap-3">
            <Link
              to="/admin/loans"
              className="px-4 py-2 text-xs border border-[#1e2d45] text-slate-400 hover:text-slate-200 rounded-lg transition-colors"
            >
              Back to Loans
            </Link>
            <button
              onClick={() => void applications.reload()}
              className="px-4 py-2 text-xs bg-emerald-500 hover:bg-emerald-400 text-white rounded-lg transition-colors"
            >
              Refresh applications
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-7 space-y-5">
          <div>
            <label className={labelClass}>Select Application</label>
            <select
              value={applicationId}
              onChange={(e) => {
                setApplicationId(e.target.value)
                approve.reset()
                reject.reset()
              }}
              className={fieldClass}
            >
              <option value="">— choose an application —</option>
              {pending.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.reference} · {a.client?.fullName ?? a.fullName ?? "—"} ·{" "}
                  {formatRWF(a.principalAmount)} / {a.repaymentPeriod} mo · KYC{" "}
                  {a.kycStatus}
                </option>
              ))}
            </select>
          </div>

          {selected && (
            <div className="bg-[#0d1626] border border-[#1e2d45] rounded-xl p-4">
              <p className="text-xs text-slate-500 uppercase tracking-wider mb-2">
                Application summary
              </p>
              <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1 text-sm">
                <span className="text-slate-500">Client</span>
                <span className="text-slate-200 text-right">
                  {selected.client?.fullName ?? selected.fullName ?? "—"}
                </span>
                <span className="text-slate-500">Requested amount</span>
                <span className="text-slate-200 font-mono text-right">
                  {formatRWF(selected.principalAmount)}
                </span>
                <span className="text-slate-500">Repayment period</span>
                <span className="text-slate-200 font-mono text-right">
                  {selected.repaymentPeriod} months
                </span>
                <span className="text-slate-500">Preferred frequency</span>
                <span className="text-slate-200 text-right">
                  {selected.paymentFrequency}
                </span>
                <span className="text-slate-500">KYC</span>
                <span
                  className={`text-right ${
                    selected.kycStatus === "VERIFIED"
                      ? "text-emerald-400"
                      : selected.kycStatus === "FAILED"
                        ? "text-red-400"
                        : "text-amber-400"
                  }`}
                >
                  {selected.kycStatus.replace(/_/g, " ")}
                  {selected.kycMessage ? ` — ${selected.kycMessage}` : ""}
                </span>
                {selected.purpose && (
                  <>
                    <span className="text-slate-500">Purpose</span>
                    <span className="text-slate-300 text-right">
                      {selected.purpose}
                    </span>
                  </>
                )}
              </div>
              {selected.kycStatus !== "VERIFIED" && (
                <p className="text-xs text-amber-400 mt-3">
                  Approval will fail until KYC is VERIFIED — the server rejects
                  it otherwise.
                </p>
              )}
            </div>
          )}

          {(approve.error || reject.error) && (
            <div className="bg-red-500/5 border border-red-500/30 rounded-xl px-4 py-3 text-sm text-red-400">
              {approve.error ?? reject.error}
            </div>
          )}

          <form onSubmit={handleApprove} className="space-y-5">
            <div className="grid sm:grid-cols-2 gap-5">
              <div>
                <label className={labelClass}>Interest Rate (% p.a., 0–100)</label>
                <input
                  type="number"
                  value={terms.interestRate}
                  onChange={set("interestRate")}
                  min={0}
                  max={100}
                  step="0.1"
                  required
                  placeholder="18"
                  className={fieldClass}
                />
              </div>
              <div>
                <label className={labelClass}>Interest Method</label>
                <select
                  value={terms.interestMethod}
                  onChange={set("interestMethod")}
                  className={fieldClass}
                >
                  <option value="REDUCING_BALANCE">Reducing Balance</option>
                  <option value="FLAT">Flat Rate</option>
                </select>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-5">
              <div>
                <label className={labelClass}>Payment Frequency</label>
                <select
                  value={terms.paymentFrequency}
                  onChange={set("paymentFrequency")}
                  className={fieldClass}
                >
                  <option value="WEEKLY">Weekly</option>
                  <option value="BIWEEKLY">Biweekly</option>
                  <option value="MONTHLY">Monthly</option>
                </select>
              </div>
              <div>
                <label className={labelClass}>Penalty Rate (% / month, 0–100)</label>
                <input
                  type="number"
                  value={terms.penaltyRate}
                  onChange={set("penaltyRate")}
                  min={0}
                  max={100}
                  step="0.1"
                  placeholder="2"
                  className={fieldClass}
                />
              </div>
            </div>

            <div>
              <label className={labelClass}>Repayment Start Date</label>
              <input
                type="date"
                required
                value={terms.startDate}
                onChange={set("startDate")}
                className={fieldClass}
              />
              <p className="text-xs text-slate-600 mt-1.5">
                The selected payment frequency determines the installment count and countdown dates. The schedule is generated server-side.
              </p>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="submit"
                disabled={!applicationId || approve.pending}
                className="flex-1 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 disabled:cursor-not-allowed text-white py-2.5 rounded-xl text-sm font-medium transition-colors flex items-center justify-center gap-2"
              >
                {approve.pending ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Approving…
                  </>
                ) : (
                  "Approve & issue loan"
                )}
              </button>
              <Link
                to="/admin/loans"
                className="px-5 py-2.5 border border-[#1e2d45] text-slate-400 hover:text-slate-200 rounded-xl text-sm transition-colors"
              >
                Cancel
              </Link>
            </div>
          </form>

          <form
            onSubmit={handleReject}
            className="pt-5 border-t border-[#1e2d45] space-y-3"
          >
            <label className={labelClass}>Reject this application</label>
            <div className="flex gap-3">
              <input
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Reason shown to the client…"
                className={`${fieldClass} flex-1`}
              />
              <button
                type="submit"
                disabled={!applicationId || reject.pending}
                className="flex items-center gap-1.5 px-4 py-2 bg-red-500/10 border border-red-500/30 text-red-400 hover:bg-red-500/20 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl text-sm transition-colors whitespace-nowrap"
              >
                {reject.pending ? (
                  <div className="w-4 h-4 border-2 border-red-400/30 border-t-red-400 rounded-full animate-spin" />
                ) : (
                  <XCircle size={14} />
                )}
                Reject
              </button>
            </div>
          </form>
        </div>
      )}
      <ToastContainer toasts={toasts} removeToast={removeToast} />
    </div>
  )
}
