import { MOCK_AUDIT_LOGS } from "../../data/mockData";
import { formatDate } from "../../utils/format";
import { FileText } from "lucide-react";

const actionColors: Record<string, string> = {
  LOAN_APPROVED: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
  LOAN_REJECTED: "text-red-400 bg-red-500/10 border-red-500/20",
  LOAN_CREATED: "text-blue-400 bg-blue-500/10 border-blue-500/20",
  CLIENT_CREATED: "text-indigo-400 bg-indigo-500/10 border-indigo-500/20",
  CLIENT_SUSPENDED: "text-amber-400 bg-amber-500/10 border-amber-500/20",
  PAYMENT_RECORDED: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
  ADMIN_LOGIN: "text-slate-400 bg-slate-500/10 border-slate-500/20",
  PENALTY_CONFIG_CHANGED: "text-orange-400 bg-orange-500/10 border-orange-500/20",
};

export default function AdminAuditLogs() {
  const logs = [...MOCK_AUDIT_LOGS].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <div className="p-6 md:p-8">
      <div className="mb-8">
        <h1 className="font-display text-3xl text-slate-100 mb-1">Audit Logs</h1>
        <p className="text-slate-500 text-sm">{logs.length} administrative actions recorded.</p>
      </div>

      {logs.length === 0 ? (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-12 text-center">
          <FileText size={24} className="text-slate-600 mx-auto mb-3" />
          <p className="text-slate-400">No audit logs yet.</p>
        </div>
      ) : (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {["Timestamp", "User", "Action", "Entity Type", "Entity ID", "IP Address"].map((h) => (
                    <th key={h} className="text-left px-4 py-3 text-xs text-slate-500 uppercase tracking-wider font-medium whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => {
                  const colorClass = actionColors[log.action] ?? "text-slate-400 bg-slate-500/10 border-slate-500/20";
                  return (
                    <tr key={log.id} className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02] transition-colors">
                      <td className="px-4 py-3.5 text-slate-400 whitespace-nowrap font-mono text-xs">{formatDate(log.createdAt)}</td>
                      <td className="px-4 py-3.5 text-slate-300 whitespace-nowrap">{log.userEmail}</td>
                      <td className="px-4 py-3.5">
                        <span className={`inline-flex px-2 py-0.5 text-xs font-medium border rounded-full ${colorClass}`}>
                          {log.action.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-slate-400">{log.entityType}</td>
                      <td className="px-4 py-3.5 text-slate-500 font-mono text-xs">{log.entityId}</td>
                      <td className="px-4 py-3.5 text-slate-500 font-mono text-xs">{log.ipAddress}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
