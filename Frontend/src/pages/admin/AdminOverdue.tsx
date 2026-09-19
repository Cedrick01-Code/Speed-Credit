import { MOCK_LOANS } from "../../data/mockData";
import { formatRWF, formatDate } from "../../utils/format";
import { LoanStatusBadge } from "../../components/ui/Badge";
import { AlertTriangle } from "lucide-react";
import { Link } from "react-router";

function overdueCategory(days: number): { label: string; color: string } {
  if (days <= 0) return { label: "Current", color: "text-emerald-400" };
  if (days < 30) return { label: "1–29 Days", color: "text-amber-400" };
  if (days < 60) return { label: "30–59 Days", color: "text-orange-400" };
  if (days < 90) return { label: "60–89 Days", color: "text-red-400" };
  return { label: "90+ Days", color: "text-red-600" };
}

export default function AdminOverdue() {
  const overdue = MOCK_LOANS.filter((l) => l.daysOverdue > 0 || l.status === "DEFAULTED").sort((a, b) => b.daysOverdue - a.daysOverdue);
  const totalOutstanding = overdue.reduce((s, l) => s + l.outstandingBalance, 0);

  return (
    <div className="p-6 md:p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="font-display text-3xl text-slate-100 mb-1">Overdue Loans</h1>
          <p className="text-slate-500 text-sm">{overdue.length} loans — <span className="text-red-400 font-mono">{formatRWF(totalOutstanding)}</span> outstanding</p>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        {[
          { label: "1–29 Days", loans: MOCK_LOANS.filter((l) => l.daysOverdue >= 1 && l.daysOverdue < 30), color: "amber" },
          { label: "30–59 Days", loans: MOCK_LOANS.filter((l) => l.daysOverdue >= 30 && l.daysOverdue < 60), color: "orange" },
          { label: "60–89 Days", loans: MOCK_LOANS.filter((l) => l.daysOverdue >= 60 && l.daysOverdue < 90), color: "red" },
          { label: "90+ Days", loans: MOCK_LOANS.filter((l) => l.daysOverdue >= 90), color: "red" },
        ].map(({ label, loans, color }) => (
          <div key={label} className={`bg-[#111827] border rounded-xl p-4 ${loans.length > 0 ? `border-${color}-500/20` : "border-[#1e2d45]"}`}>
            <p className="text-xs text-slate-500 mb-1">{label}</p>
            <p className={`text-2xl font-semibold font-mono ${loans.length > 0 ? `text-${color}-400` : "text-slate-600"}`}>{loans.length}</p>
            <p className="text-xs text-slate-600 mt-1 font-mono">{formatRWF(loans.reduce((s, l) => s + l.outstandingBalance, 0))}</p>
          </div>
        ))}
      </div>

      {overdue.length === 0 ? (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-12 text-center">
          <AlertTriangle size={24} className="text-slate-600 mx-auto mb-3" />
          <p className="text-slate-400">No overdue loans.</p>
        </div>
      ) : (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {["Client", "Loan #", "Principal", "Outstanding", "Overdue Days", "Category", "End Date", "Status", ""].map((h) => (
                    <th key={h} className="text-left px-4 py-3 text-xs text-slate-500 uppercase tracking-wider font-medium whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {overdue.map((l) => {
                  const cat = overdueCategory(l.daysOverdue);
                  return (
                    <tr key={l.id} className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02]">
                      <td className="px-4 py-3.5 text-slate-200 font-medium whitespace-nowrap">{l.clientName}</td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-500">{l.loanNumber}</td>
                      <td className="px-4 py-3.5 font-mono text-slate-300 whitespace-nowrap">{formatRWF(l.principalAmount)}</td>
                      <td className="px-4 py-3.5 font-mono font-semibold text-red-400 whitespace-nowrap">{formatRWF(l.outstandingBalance)}</td>
                      <td className="px-4 py-3.5 font-mono text-red-400 font-semibold">{l.daysOverdue}d</td>
                      <td className="px-4 py-3.5"><span className={`text-xs font-medium ${cat.color}`}>{cat.label}</span></td>
                      <td className="px-4 py-3.5 text-slate-400 whitespace-nowrap">{formatDate(l.endDate)}</td>
                      <td className="px-4 py-3.5"><LoanStatusBadge status={l.status} /></td>
                      <td className="px-4 py-3.5">
                        <Link to={`/admin/loans/${l.id}`} className="text-xs text-emerald-400 hover:text-emerald-300 transition-colors whitespace-nowrap">View →</Link>
                      </td>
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
