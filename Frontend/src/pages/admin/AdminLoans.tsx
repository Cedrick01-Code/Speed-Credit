import { useState } from "react"
import { Link } from "react-router"
import { useApiData } from "../../hooks/useApi"
import type {
  ApiApplication,
  ApiLoan,
  LoanStatus,
  UserStatus,
} from "../../types"
import { formatRWF, formatDate, formatShortDate } from "../../utils/format"
import { LoanStatusBadge } from "../../components/ui/Badge"
import { Search, Eye, AlertTriangle, Inbox, ShieldAlert } from "lucide-react"

/** GET /admin/loans rows expose their client as an object, not a flat name. */
type AdminLoanRow = ApiLoan & {
  client?: {
    id: string
    fullName: string | null
    email: string | null
    phone: string | null
  }
}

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

const FILTERS: { label: string; value: LoanStatus | "ALL" }[] = [
  { label: "All", value: "ALL" },
  { label: "Approved", value: "APPROVED" },
  { label: "Active", value: "ACTIVE" },
  { label: "Overdue", value: "OVERDUE" },
  { label: "Completed", value: "COMPLETED" },
  { label: "Defaulted", value: "DEFAULTED" },
]

export default function AdminLoans() {
  const [filter, setFilter] = useState<LoanStatus | "ALL">("ALL")
  const [q, setQ] = useState("")

  const loans = useApiData<AdminLoanRow[]>("/api/v1/admin/loans")
  const applications = useApiData<AdminApplicationRow[]>(
    "/api/v1/admin/applications",
    undefined,
    [],
    15_000,
  )
  const rejectedApplications = useApiData<AdminApplicationRow[]>(
    "/api/v1/admin/applications/rejected",
    undefined,
    [],
    15_000,
  )

  const rows = (loans.data ?? []).filter((l) => {
    if (filter !== "ALL" && l.status !== filter) return false
    if (q) {
      const needle = q.toLowerCase()
      const name = (l.client?.fullName ?? "").toLowerCase()
      const number = l.loanNumber.toLowerCase()
      if (!name.includes(needle) && !number.includes(needle)) return false
    }
    return true
  })

  const pendingApplications = applications.data ?? []

  const errorBanner = (message: string, retry: () => Promise<void>) => (
    <div className="bg-[#111827] border border-red-500/30 rounded-2xl p-8 text-center">
      <AlertTriangle size={24} className="text-red-400 mx-auto mb-3" />
      <p className="text-slate-300 text-sm mb-1">Request failed</p>
      <p className="text-slate-500 text-xs mb-4">{message}</p>
      <button
        onClick={() => void retry()}
        className="px-4 py-2 text-xs bg-emerald-500 hover:bg-emerald-400 text-white rounded-lg transition-colors"
      >
        Retry
      </button>
    </div>
  )

  return (
    <div className="p-6 md:p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="font-display text-3xl text-slate-100 mb-1">Loans</h1>
          <p className="text-slate-500 text-sm">
            {loans.loading
              ? "Loading portfolio…"
              : loans.error
                ? "Could not load loans"
                : `${(loans.data ?? []).length} loans in portfolio`}
          </p>
        </div>
        <Link
          to="/admin/loans/create"
          className="px-4 py-2 text-xs bg-emerald-500 hover:bg-emerald-400 text-white rounded-lg transition-colors font-medium whitespace-nowrap"
        >
          Issue loan from application
        </Link>
      </div>

      {/* Applications awaiting review */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden mb-6">
        <div className="px-6 py-4 border-b border-[#1e2d45] flex items-center justify-between">
          <div>
            <h2 className="text-slate-200 font-semibold">
              Applications Awaiting Review
            </h2>
            <p className="text-xs text-slate-500">
              Loans are issued by approving an application under these terms
            </p>
          </div>
          {applications.data && applications.data.length > 0 && (
            <button
              onClick={() => void applications.reload()}
              className="text-xs text-slate-500 hover:text-slate-300 transition-colors whitespace-nowrap"
            >
              Refresh
            </button>
          )}
        </div>
        {applications.loading ? (
          <div className="p-8 flex items-center justify-center">
            <div className="w-6 h-6 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
          </div>
        ) : applications.error ? (
          <div className="p-6">
            {errorBanner(applications.error, applications.reload)}
          </div>
        ) : pendingApplications.length === 0 ? (
          <div className="py-10 text-center">
            <Inbox size={22} className="text-slate-600 mx-auto mb-3" />
            <p className="text-sm text-slate-500">
              No applications are waiting for a decision.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {[
                    "Reference",
                    "Client",
                    "Requested",
                    "Term",
                    "Frequency",
                    "KYC",
                    "Submitted",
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
                {pendingApplications.map((a) => (
                  <tr
                    key={a.id}
                    className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02]"
                  >
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {a.reference}
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="text-slate-200 font-medium whitespace-nowrap">
                        {a.client?.fullName ?? a.fullName ?? "—"}
                      </p>
                      <p className="text-xs text-slate-500">
                        {a.client?.email ?? a.email ?? ""}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-200 whitespace-nowrap">
                      {formatRWF(a.principalAmount)}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-400">
                      {a.repaymentPeriod} mo
                    </td>
                    <td className="px-4 py-3.5 text-slate-400 whitespace-nowrap">
                      {a.paymentFrequency}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium border rounded-full ${
                          a.kycStatus === "VERIFIED"
                            ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                            : a.kycStatus === "FAILED"
                              ? "bg-red-500/15 text-red-400 border-red-500/30"
                              : "bg-slate-500/15 text-slate-400 border-slate-500/30"
                        }`}
                      >
                        {a.kycStatus.replace(/_/g, " ")}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-slate-500 whitespace-nowrap">
                      {formatShortDate(a.createdAt)}
                    </td>
                    <td className="px-4 py-3.5">
                      <Link
                        to={`/admin/loans/create?applicationId=${a.id}`}
                        className="text-xs text-emerald-400 hover:text-emerald-300 transition-colors whitespace-nowrap"
                      >
                        Review &amp; approve →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="bg-[#111827] border border-amber-500/20 rounded-2xl overflow-hidden mb-6">
        <div className="px-6 py-4 border-b border-[#1e2d45] flex items-center justify-between">
          <div>
            <h2 className="text-slate-200 font-semibold flex items-center gap-2">
              <ShieldAlert size={16} className="text-amber-400" />
              Rejected applications
            </h2>
            <p className="text-xs text-slate-500 mt-1">Includes applications declined by the identity check.</p>
          </div>
          <button
            onClick={() => void rejectedApplications.reload()}
            className="text-xs text-slate-500 hover:text-slate-300 transition-colors"
          >
            Refresh
          </button>
        </div>
        {rejectedApplications.error ? (
          <div className="p-6">{errorBanner(rejectedApplications.error, rejectedApplications.reload)}</div>
        ) : rejectedApplications.loading && !rejectedApplications.data ? (
          <div className="p-6 text-sm text-slate-500">Loading rejected applications…</div>
        ) : rejectedApplications.data?.length ? (
          <div className="divide-y divide-[#1e2d45]">
            {rejectedApplications.data.map((application) => (
              <div key={application.id} className="px-6 py-4 flex flex-wrap justify-between gap-3">
                <div>
                  <p className="text-sm text-slate-200 font-medium">
                    {application.reference} · {application.client?.fullName ?? application.fullName}
                  </p>
                  <p className="text-xs text-red-300 mt-1">
                    {application.reviewNote ?? application.kycMessage ?? "Application rejected."}
                  </p>
                </div>
                <p className="text-xs text-slate-500">{formatShortDate(application.createdAt)}</p>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-6 text-sm text-slate-500">No rejected applications.</div>
        )}
      </div>

      {/* Loan portfolio */}
      <div className="flex flex-col sm:flex-row gap-4 mb-5">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map(({ label, value }) => (
            <button
              key={value}
              onClick={() => setFilter(value)}
              className={`px-3 py-1.5 text-xs rounded-lg border transition-colors ${
                filter === value
                  ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                  : "border-[#1e2d45] text-slate-500 hover:text-slate-300"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative sm:ml-auto">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
          />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search loans…"
            className="pl-8 pr-4 py-1.5 bg-[#111827] border border-[#1e2d45] focus:border-emerald-500/50 rounded-lg text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors w-52"
          />
        </div>
      </div>

      {loans.error ? (
        errorBanner(loans.error, loans.reload)
      ) : loans.loading ? (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-16 flex items-center justify-center">
          <div className="w-8 h-8 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
        </div>
      ) : (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {[
                    "Loan #",
                    "Client",
                    "Principal",
                    "Interest",
                    "Paid",
                    "Outstanding",
                    "Start",
                    "End",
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
                {rows.map((l) => (
                  <tr
                    key={l.id}
                    className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {l.loanNumber}
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="text-slate-200 font-medium whitespace-nowrap">
                        {l.client?.fullName ?? "—"}
                      </p>
                      <p className="text-xs text-slate-500 whitespace-nowrap">
                        {l.client?.phone ?? l.client?.email ?? ""}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-200 whitespace-nowrap">
                      {formatRWF(l.principalAmount)}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-amber-400/80 whitespace-nowrap">
                      {l.interestRate}% p.a.
                    </td>
                    <td className="px-4 py-3.5 font-mono text-emerald-400/80 whitespace-nowrap">
                      {formatRWF(l.totalPaid)}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-amber-400 whitespace-nowrap">
                      {formatRWF(l.outstandingBalance)}
                    </td>
                    <td className="px-4 py-3.5 text-slate-400 whitespace-nowrap">
                      {formatDate(l.startDate)}
                    </td>
                    <td className="px-4 py-3.5 text-slate-400 whitespace-nowrap">
                      {formatDate(l.endDate)}
                    </td>
                    <td className="px-4 py-3.5">
                      <LoanStatusBadge status={l.status} />
                    </td>
                    <td className="px-4 py-3.5">
                      <Link
                        to={`/admin/loans/${l.id}`}
                        className="flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300 transition-colors"
                      >
                        <Eye size={13} />
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length === 0 && (
            <div className="text-center py-12 text-sm text-slate-500">
              {loans.data && loans.data.length === 0
                ? "No loans have been issued yet."
                : "No loans match the selected filter."}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
