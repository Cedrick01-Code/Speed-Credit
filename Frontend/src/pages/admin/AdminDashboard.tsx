import { useApiData } from "../../hooks/useApi"
import type { ApiApplication, ApiDashboardStats, UserStatus } from "../../types"
import { formatRWF, formatShortDate } from "../../utils/format"
import StatCard from "../../components/ui/StatCard"
import { Link } from "react-router"
import {
  Users,
  CreditCard,
  AlertTriangle,
  CheckCircle,
  Clock,
  TrendingUp,
  TrendingDown,
  Banknote,
  Coins,
  ShieldAlert,
} from "lucide-react"

/** GET /admin/applications also exposes the client object next to the row. */
type AdminApplicationRow = ApiApplication & {
  client?: {
    id: string
    fullName: string | null
    email: string | null
    phone: string | null
    status?: UserStatus
  }
}

const KycBadge = ({ status }: { status: AdminApplicationRow["kycStatus"] }) => {
  const cfg =
    status === "VERIFIED"
      ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
      : status === "FAILED"
        ? "bg-red-500/15 text-red-400 border-red-500/30"
        : "bg-slate-500/15 text-slate-400 border-slate-500/30"
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium border rounded-full ${cfg}`}
    >
      {status.replace(/_/g, " ")}
    </span>
  )
}

export default function AdminDashboard() {
  const stats = useApiData<ApiDashboardStats>("/api/v1/admin/dashboard")
  const applications = useApiData<AdminApplicationRow[]>(
    "/api/v1/admin/applications",
    undefined,
    [],
    15_000,
  )

  if (stats.loading) {
    return (
      <div className="p-6 md:p-8 flex items-center justify-center min-h-[50vh]">
        <div className="w-8 h-8 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
      </div>
    )
  }

  if (stats.error) {
    return (
      <div className="p-6 md:p-8">
        <div className="bg-[#111827] border border-red-500/30 rounded-2xl p-8 text-center max-w-md mx-auto mt-12">
          <AlertTriangle size={24} className="text-red-400 mx-auto mb-3" />
          <p className="text-slate-300 text-sm mb-1">Could not load dashboard</p>
          <p className="text-slate-500 text-xs mb-4">{stats.error}</p>
          <button
            onClick={() => void stats.reload()}
            className="px-4 py-2 text-xs bg-emerald-500 hover:bg-emerald-400 text-white rounded-lg transition-colors"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  const s = stats.data

  const statusDistribution = s
    ? [
        { name: "Active", value: s.activeLoans, color: "#10b981" },
        { name: "Pending", value: s.pendingLoans, color: "#f59e0b" },
        { name: "Overdue", value: s.overdueLoans, color: "#ef4444" },
        { name: "Completed", value: s.completedLoans, color: "#6366f1" },
      ]
    : []
  const distributionTotal = statusDistribution.reduce(
    (sum, row) => sum + row.value,
    0,
  )

  const pendingRows = applications.data ?? []

  return (
    <div className="p-6 md:p-8">
      <div className="mb-8">
        <h1 className="font-display text-3xl text-slate-100 mb-1">Dashboard</h1>
        <p className="text-slate-500 text-sm">
          Portfolio overview — loaded live from the server.{" "}
          <button
            onClick={() => {
              void stats.reload()
              void applications.reload()
            }}
            className="text-emerald-400 hover:text-emerald-300 underline underline-offset-2"
          >
            Refresh
          </button>
        </p>
      </div>

      {/* Counts */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
        <StatCard
          label="Total Clients"
          value={s?.totalClients ?? 0}
          icon={<Users size={16} />}
          accent="slate"
        />
        <StatCard
          label="Active Loans"
          value={s?.activeLoans ?? 0}
          icon={<CreditCard size={16} />}
          accent="emerald"
        />
        <StatCard
          label="Pending"
          value={s?.pendingLoans ?? 0}
          icon={<Clock size={16} />}
          accent="amber"
        />
        <StatCard
          label="Completed"
          value={s?.completedLoans ?? 0}
          icon={<CheckCircle size={16} />}
          accent="indigo"
        />
        <StatCard
          label="Overdue"
          value={s?.overdueLoans ?? 0}
          icon={<AlertTriangle size={16} />}
          accent="red"
        />
      </div>

      {/* Money */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard
          label="Total Loaned"
          value={formatRWF(s?.totalLoaned ?? 0)}
          icon={<Banknote size={16} />}
          accent="emerald"
        />
        <StatCard
          label="Total Repaid"
          value={formatRWF(s?.totalRepaid ?? 0)}
          icon={<TrendingUp size={16} />}
          accent="indigo"
        />
        <StatCard
          label="Outstanding"
          value={formatRWF(s?.totalOutstanding ?? 0)}
          icon={<TrendingDown size={16} />}
          accent="amber"
        />
        <StatCard
          label="Interest Earned"
          value={formatRWF(s?.totalInterest ?? 0)}
          icon={<TrendingUp size={16} />}
          accent="slate"
        />
      </div>

      <div className="grid grid-cols-2 gap-4 mb-8">
        <StatCard
          label="Total Penalties"
          value={formatRWF(s?.totalPenalties ?? 0)}
          icon={<ShieldAlert size={16} />}
          accent="red"
        />
        <StatCard
          label="Total Disbursed"
          value={formatRWF(s?.disbursements ?? 0)}
          icon={<Coins size={16} />}
          accent="emerald"
        />
      </div>

      <div className="grid lg:grid-cols-3 gap-5 mb-6">
        {/* Pending work: applications awaiting review */}
        <div className="lg:col-span-2 bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#1e2d45] flex items-center justify-between">
            <div>
              <h3 className="text-slate-200 font-semibold">Pending Work</h3>
              <p className="text-xs text-slate-500">
                Applications awaiting review
              </p>
            </div>
            <Link
              to="/admin/loans/create"
              className="text-xs text-emerald-400 hover:text-emerald-300 transition-colors whitespace-nowrap"
            >
              Issue a loan →
            </Link>
          </div>
          {applications.loading ? (
            <div className="p-10 flex items-center justify-center">
              <div className="w-6 h-6 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
            </div>
          ) : applications.error ? (
            <div className="p-8 text-center">
              <p className="text-sm text-red-400 mb-3">{applications.error}</p>
              <button
                onClick={() => void applications.reload()}
                className="px-3 py-1.5 text-xs border border-[#1e2d45] text-slate-400 hover:text-slate-200 rounded-lg transition-colors"
              >
                Retry
              </button>
            </div>
          ) : pendingRows.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Nothing to review — all applications are processed.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#1e2d45]">
                    {[
                      "Reference",
                      "Client",
                      "Amount",
                      "Term",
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
                  {pendingRows.map((a) => (
                    <tr
                      key={a.id}
                      className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02]"
                    >
                      <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                        {a.reference}
                      </td>
                      <td className="px-4 py-3 text-slate-200 font-medium whitespace-nowrap">
                        {a.client?.fullName ?? a.fullName ?? "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-200 whitespace-nowrap">
                        {formatRWF(a.principalAmount)}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-400 whitespace-nowrap">
                        {a.repaymentPeriod} mo · {a.paymentFrequency}
                      </td>
                      <td className="px-4 py-3">
                        <KycBadge status={a.kycStatus} />
                      </td>
                      <td className="px-4 py-3 text-slate-400 whitespace-nowrap">
                        {formatShortDate(a.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          to={`/admin/loans/create?applicationId=${a.id}`}
                          className="text-xs text-emerald-400 hover:text-emerald-300 transition-colors whitespace-nowrap"
                        >
                          Review →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Loan status distribution, built from the dashboard counts */}
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
          <h3 className="text-slate-200 font-semibold mb-1">Loan Status</h3>
          <p className="text-xs text-slate-500 mb-4">Distribution by status</p>
          {distributionTotal === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              No loans yet.
            </div>
          ) : (
            <div className="space-y-3 mt-2">
              {statusDistribution.map(({ name, value, color }) => (
                <div key={name}>
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ background: color }}
                      />
                      <span className="text-xs text-slate-400">{name}</span>
                    </div>
                    <span className="text-xs font-mono text-slate-300">
                      {value}
                    </span>
                  </div>
                  <div className="h-1.5 bg-[#0d1626] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        background: color,
                        width: `${(value / distributionTotal) * 100}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
          <Link
            to="/admin/overdue"
            className="block mt-5 text-xs text-red-400 hover:text-red-300 transition-colors"
          >
            View overdue loans →
          </Link>
        </div>
      </div>
    </div>
  )
}
