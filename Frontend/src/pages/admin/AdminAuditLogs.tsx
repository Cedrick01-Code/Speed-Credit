import { useMemo, useState } from "react"
import { useAuth } from "../../contexts/AuthContext"
import { useApiData } from "../../hooks/useApi"
import { formatDate } from "../../utils/format"
import { FileText, Loader2, ShieldAlert, Search, X, RefreshCw } from "lucide-react"

/** GET /api/v1/security/audit-logs row (Prisma AuditLog + the affected user). */
interface AuditRow {
  id: string
  userId: string | null
  actorId: string | null
  action: string
  entityType: string | null
  entityId: string | null
  metadata?: unknown
  ipAddress: string | null
  userAgent: string | null
  createdAt: string
  user: { email: string | null; fullName: string | null } | null
}

const actionColors: Record<string, string> = {
  LOAN_APPROVED: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
  APPLICATION_REJECTED: "text-red-400 bg-red-500/10 border-red-500/20",
  LOAN_CREATED: "text-blue-400 bg-blue-500/10 border-blue-500/20",
  LOAN_DISBURSED: "text-blue-400 bg-blue-500/10 border-blue-500/20",
  CLIENT_CREATED: "text-indigo-400 bg-indigo-500/10 border-indigo-500/20",
  CLIENT_SUSPENDED: "text-amber-400 bg-amber-500/10 border-amber-500/20",
  ACCOUNT_SUSPENDED: "text-amber-400 bg-amber-500/10 border-amber-500/20",
  PAYMENT_RECORDED: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
  PAYMENT_EVIDENCE_APPROVED: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
  PAYMENT_EVIDENCE_REJECTED: "text-red-400 bg-red-500/10 border-red-500/20",
  LEDGER_ADJUSTMENT: "text-orange-400 bg-orange-500/10 border-orange-500/20",
  ADMIN_LOGIN: "text-slate-400 bg-slate-500/10 border-slate-500/20",
  REPORT_EXPORTED: "text-purple-400 bg-purple-500/10 border-purple-500/20",
  SESSION_REVOKED: "text-red-400 bg-red-500/10 border-red-500/20",
  JOB_RUN: "text-slate-400 bg-slate-500/10 border-slate-500/20",
}

function metadataText(value: unknown): string {
  if (value === null || value === undefined) return "—"
  const text = typeof value === "string" ? value : JSON.stringify(value)
  return text.length > 80 ? `${text.slice(0, 80)}…` : text
}

export default function AdminAuditLogs() {
  const { user } = useAuth()
  const isSecurityAdmin = user?.role === "SECURITY_ADMIN"

  const [actionInput, setActionInput] = useState("")
  const [actionFilter, setActionFilter] = useState("")

  // Paused until the route confirms a security admin: a loan admin only gets 403.
  const logs = useApiData<AuditRow[]>(
    isSecurityAdmin ? "/api/v1/security/audit-logs" : null,
    actionFilter ? { action: actionFilter } : undefined,
    [actionFilter, isSecurityAdmin],
  )

  const rows = useMemo(() => logs.data ?? [], [logs.data])
  const visibleRows = useMemo(() => {
    const term = actionInput.trim().toLowerCase()
    if (!term) return rows
    return rows.filter((row) =>
      [row.action, row.entityType, row.entityId, row.user?.email, row.user?.fullName, row.ipAddress]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term)),
    )
  }, [rows, actionInput])

  if (!isSecurityAdmin) {
    return (
      <div className="p-6 md:p-8">
        <div className="mb-8">
          <h1 className="font-display text-3xl text-slate-100 mb-1">Audit Logs</h1>
          <p className="text-slate-500 text-sm">Administrative actions recorded by the server.</p>
        </div>
        <div className="bg-[#111827] border border-amber-500/30 rounded-2xl p-8 md:p-12 text-center space-y-3">
          <ShieldAlert size={26} className="text-amber-400 mx-auto" />
          <p className="text-slate-200 font-semibold">Restricted to security administrators</p>
          <p className="text-slate-500 text-sm max-w-lg mx-auto">
            {user?.role === "LOAN_ADMIN"
              ? "You are signed in as a loan administrator. The audit log endpoint answers these requests with 403 Forbidden, so nothing is shown here."
              : "Only a security administrator can read the audit trail for this deployment."}
          </p>
          <p className="text-xs text-slate-600">
            Ask a security administrator to review the trail, or open it from the security console.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="p-6 md:p-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
        <div>
          <h1 className="font-display text-3xl text-slate-100 mb-1">Audit Logs</h1>
          <p className="text-slate-500 text-sm">
            {logs.loading && rows.length === 0
              ? "Loading the audit trail..."
              : `${rows.length} most recent administrative actions (server caps the list at 200).`}
          </p>
        </div>
        <button
          onClick={() => void logs.reload()}
          disabled={logs.loading}
          className="flex items-center gap-2 px-4 py-2.5 border border-[#1e2d45] text-slate-400 hover:text-slate-200 text-sm rounded-xl transition-colors disabled:opacity-50"
        >
          <RefreshCw size={14} className={logs.loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-4 mb-6 flex flex-col md:flex-row gap-3 md:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={18} />
          <input
            type="text"
            placeholder="Search this page: action, entity, user, IP..."
            value={actionInput}
            onChange={(e) => setActionInput(e.target.value)}
            className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-10 py-2.5 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-transparent transition-all text-sm"
          />
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            placeholder="Exact action, e.g. LOAN_APPROVED"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value.toUpperCase())}
            className="w-full md:w-64 bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 text-slate-100 placeholder-slate-600 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-transparent transition-all"
          />
          {actionFilter && (
            <button
              onClick={() => setActionFilter("")}
              aria-label="Clear server-side action filter"
              className="p-2.5 text-slate-500 hover:text-slate-300 rounded-lg border border-[#1e2d45]"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {logs.error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 mb-6 flex items-start gap-3">
          <ShieldAlert size={16} className="text-red-400 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-red-400 text-sm font-medium">{logs.error}</p>
            <p className="text-red-300/70 text-xs mt-1">
              {logs.error.toLowerCase().includes("permission") || logs.error.toLowerCase().includes("forbidden")
                ? "This account is not allowed to read the audit trail."
                : "The audit trail could not be loaded."}
            </p>
          </div>
          <button
            onClick={() => void logs.reload()}
            className="px-3 py-1.5 text-xs border border-red-500/30 rounded-lg text-red-300 hover:bg-red-500/10 transition-colors"
          >
            Retry
          </button>
        </div>
      )}

      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
        {logs.loading && rows.length === 0 ? (
          <div className="p-12 flex items-center justify-center gap-3 text-slate-400">
            <Loader2 size={18} className="animate-spin" />
            <span className="text-sm">Loading the audit trail...</span>
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-12 text-center">
            <FileText size={24} className="text-slate-600 mx-auto mb-3" />
            <p className="text-slate-400">
              {rows.length === 0 ? "No audit logs yet." : "No actions match your filters."}
            </p>
          </div>
        ) : (
          <div className={`overflow-x-auto ${logs.loading ? "opacity-60" : ""}`}>
            <table className="w-full text-sm min-w-[900px]">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {["Timestamp", "User", "Action", "Entity Type", "Entity ID", "Details", "IP Address"].map((h) => (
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
                {visibleRows.map((log) => {
                  const colorClass =
                    actionColors[log.action] ?? "text-slate-400 bg-slate-500/10 border-slate-500/20"
                  return (
                    <tr
                      key={log.id}
                      className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="px-4 py-3.5 text-slate-400 whitespace-nowrap font-mono text-xs">
                        {formatDate(log.createdAt)}
                      </td>
                      <td className="px-4 py-3.5 text-slate-300 whitespace-nowrap">
                        {log.user?.email ?? log.user?.fullName ?? "—"}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex px-2 py-0.5 text-xs font-medium border rounded-full ${colorClass}`}
                        >
                          {log.action.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-slate-400">{log.entityType ?? "—"}</td>
                      <td className="px-4 py-3.5 text-slate-500 font-mono text-xs">{log.entityId ?? "—"}</td>
                      <td className="px-4 py-3.5 text-slate-500 font-mono text-xs max-w-[260px] truncate">
                        {metadataText(log.metadata)}
                      </td>
                      <td className="px-4 py-3.5 text-slate-500 font-mono text-xs">{log.ipAddress ?? "—"}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
