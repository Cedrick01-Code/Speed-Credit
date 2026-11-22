import { useParams, Link } from "react-router"
import { useApiData } from "../../hooks/useApi"
import type { ApiClientDetail } from "../../types"
import { formatRWF, formatDate, formatShortDate } from "../../utils/format"
import {
  ClientStatusBadge,
  LoanStatusBadge,
  PaymentSubmissionStatusBadge,
} from "../../components/ui/Badge"
import {
  ArrowLeft,
  User,
  Phone,
  Mail,
  MapPin,
  CreditCard,
  Calendar,
  AlertTriangle,
} from "lucide-react"

export default function AdminClientDetail() {
  const { clientId } = useParams<{ clientId: string }>()
  const { data: client, error, loading, reload } = useApiData<ApiClientDetail>(
    clientId ? `/api/v1/admin/clients/${clientId}` : null,
  )

  if (loading) {
    return (
      <div className="p-6 md:p-8 flex items-center justify-center min-h-[50vh]">
        <div className="w-8 h-8 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
      </div>
    )
  }

  if (error || !client) {
    return (
      <div className="p-6 md:p-8 max-w-5xl mx-auto">
        <Link
          to="/admin/clients"
          className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-300 text-sm mb-6 transition-colors"
        >
          <ArrowLeft size={14} />
          Back to Clients
        </Link>
        <div className="bg-[#111827] border border-red-500/30 rounded-2xl p-8 text-center max-w-md mx-auto mt-12">
          <AlertTriangle size={24} className="text-red-400 mx-auto mb-3" />
          <p className="text-slate-300 text-sm mb-1">Could not load client</p>
          <p className="text-slate-500 text-xs mb-4">
            {error ?? "Client not found."}
          </p>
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

  const loans = client.loans ?? []
  const payments = client.paymentSubmissions ?? []
  const applications = client.applications ?? []

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto">
      <Link
        to="/admin/clients"
        className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-300 text-sm mb-6 transition-colors"
      >
        <ArrowLeft size={14} />
        Back to Clients
      </Link>

      <div className="flex items-start justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-2xl font-display text-emerald-400">
            {client.fullName?.[0] ?? "?"}
          </div>
          <div>
            <h1 className="font-display text-3xl text-slate-100">
              {client.fullName ?? "Unnamed client"}
            </h1>
            <p className="text-slate-500 text-sm">{client.email ?? "—"}</p>
          </div>
        </div>
        <ClientStatusBadge status={client.status} />
      </div>

      {client.status === "SUSPENDED" && client.suspensionReason && (
        <div className="bg-red-500/5 border border-red-500/20 rounded-2xl px-5 py-4 mb-6 flex items-start gap-3">
          <AlertTriangle size={15} className="text-red-400 mt-0.5 flex-shrink-0" />
          <div>
            <p className="text-sm text-red-400">Account suspended</p>
            <p className="text-xs text-slate-400 mt-0.5">
              {client.suspensionReason}
              {client.suspendedAt
                ? ` — ${formatDate(client.suspendedAt)}`
                : ""}
            </p>
          </div>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-5 mb-6">
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
          <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">
            Personal Information
          </h2>
          {[
            { icon: User, label: "Full Name", value: client.fullName ?? "—" },
            {
              icon: CreditCard,
              label: "National ID",
              value: client.nationalId ?? "—",
            },
            { icon: Phone, label: "Phone", value: client.phone ?? "—" },
            { icon: Mail, label: "Email", value: client.email ?? "—" },
            { icon: MapPin, label: "Address", value: client.address ?? "—" },
            {
              icon: Calendar,
              label: "Joined",
              value: formatDate(client.createdAt),
            },
          ].map(({ icon: Icon, label, value }) => (
            <div
              key={label}
              className="flex items-center gap-4 py-2.5 border-b border-[#1e2d45] last:border-0"
            >
              <Icon size={14} className="text-slate-600 flex-shrink-0" />
              <div className="flex-1 flex justify-between">
                <span className="text-sm text-slate-500">{label}</span>
                <span className="text-sm text-slate-200">{value}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
          <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">
            Loan Summary
          </h2>
          {[
            { label: "Total Loans", value: loans.length },
            {
              label: "Active Loans",
              value: loans.filter((l) => l.status === "ACTIVE").length,
            },
            {
              label: "Completed Loans",
              value: loans.filter((l) => l.status === "COMPLETED").length,
            },
            {
              label: "Applications",
              value: applications.length,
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
          <p className="text-xs text-slate-600 mt-3">
            Per-loan amounts — including outstanding balances — are shown on
            each loan below and are owned by the server ledger.
          </p>
        </div>
      </div>

      {/* Loans */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden mb-5">
        <div className="px-6 py-4 border-b border-[#1e2d45] flex items-center justify-between">
          <h2 className="text-slate-200 font-semibold">Loans</h2>
          <Link
            to="/admin/loans/create"
            className="text-xs text-emerald-400 hover:text-emerald-300 transition-colors"
          >
            + Issue from application
          </Link>
        </div>
        {loans.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            No loans for this client yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {[
                    "Loan #",
                    "Principal",
                    "Paid",
                    "Outstanding",
                    "Start",
                    "End",
                    "Status",
                    "",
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
                {loans.map((l) => (
                  <tr
                    key={l.id}
                    className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02]"
                  >
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
                      {l.loanNumber}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-200">
                      {formatRWF(l.principalAmount)}
                    </td>
                    <td className="px-4 py-3 font-mono text-emerald-400">
                      {formatRWF(l.totalPaid)}
                    </td>
                    <td className="px-4 py-3 font-mono text-amber-400">
                      {formatRWF(l.outstandingBalance)}
                    </td>
                    <td className="px-4 py-3 text-slate-400 whitespace-nowrap">
                      {formatDate(l.startDate)}
                    </td>
                    <td className="px-4 py-3 text-slate-400 whitespace-nowrap">
                      {formatDate(l.endDate)}
                    </td>
                    <td className="px-4 py-3">
                      <LoanStatusBadge status={l.status} />
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        to={`/admin/loans/${l.id}`}
                        className="text-xs text-emerald-400 hover:text-emerald-300 transition-colors whitespace-nowrap"
                      >
                        View →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent payment submissions */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden mb-5">
        <div className="px-6 py-4 border-b border-[#1e2d45]">
          <h2 className="text-slate-200 font-semibold">
            Recent Payment Submissions
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Last {payments.length} submitted by this client
          </p>
        </div>
        {payments.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            No payments recorded.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {[
                    "Date",
                    "Amount",
                    "Method",
                    "Reference",
                    "Submitted",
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
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                      {formatShortDate(p.createdAt)}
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

      {/* Applications */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#1e2d45]">
          <h2 className="text-slate-200 font-semibold">Applications</h2>
        </div>
        {applications.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            No loan applications yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {[
                    "Reference",
                    "Amount",
                    "Term",
                    "Frequency",
                    "Status",
                    "KYC",
                    "Submitted",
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
                {applications.map((a) => (
                  <tr
                    key={a.id}
                    className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02]"
                  >
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
                      {a.reference}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-200">
                      {formatRWF(a.principalAmount)}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-400">
                      {a.repaymentPeriod} mo
                    </td>
                    <td className="px-4 py-3 text-slate-400">
                      {a.paymentFrequency}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium border rounded-full bg-slate-500/15 text-slate-300 border-slate-500/30">
                        {a.status.replace(/_/g, " ")}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs text-slate-400">
                        {a.kycStatus.replace(/_/g, " ")}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                      {formatShortDate(a.createdAt)}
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
