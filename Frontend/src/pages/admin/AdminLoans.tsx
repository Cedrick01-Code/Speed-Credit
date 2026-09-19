import { useState } from "react";
import { Link } from "react-router";
import { MOCK_LOANS } from "../../data/mockData";
import { formatRWF, formatDate } from "../../utils/format";
import { LoanStatusBadge } from "../../components/ui/Badge";
import { Plus, Search, Eye } from "lucide-react";
import type { LoanStatus } from "../../types";

const FILTERS: { label: string; value: LoanStatus | "ALL" }[] = [
  { label: "All", value: "ALL" },
  { label: "Pending", value: "PENDING_REVIEW" },
  { label: "Active", value: "ACTIVE" },
  { label: "Completed", value: "COMPLETED" },
  { label: "Rejected", value: "REJECTED" },
  { label: "Defaulted", value: "DEFAULTED" },
];

export default function AdminLoans() {
  const [filter, setFilter] = useState<LoanStatus | "ALL">("ALL");
  const [q, setQ] = useState("");

  const loans = MOCK_LOANS.filter((l) => {
    if (filter !== "ALL" && l.status !== filter) return false;
    if (q && !l.clientName.toLowerCase().includes(q.toLowerCase()) && !l.loanNumber.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="p-6 md:p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="font-display text-3xl text-slate-100 mb-1">Loans</h1>
          <p className="text-slate-500 text-sm">{MOCK_LOANS.length} total loans in portfolio</p>
        </div>
        <Link to="/admin/loans/create" className="flex items-center gap-2 px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-white text-sm rounded-xl transition-colors font-medium">
          <Plus size={15} />New Loan
        </Link>
      </div>

      <div className="flex flex-col sm:flex-row gap-4 mb-5">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map(({ label, value }) => (
            <button key={value} onClick={() => setFilter(value)} className={`px-3 py-1.5 text-xs rounded-lg border transition-colors ${filter === value ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400" : "border-[#1e2d45] text-slate-500 hover:text-slate-300"}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="relative sm:ml-auto">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search loans…" className="pl-8 pr-4 py-1.5 bg-[#111827] border border-[#1e2d45] focus:border-emerald-500/50 rounded-lg text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors w-52" />
        </div>
      </div>

      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#1e2d45]">
                {["Loan #", "Client", "Principal", "Interest", "Outstanding", "Start", "End", "Overdue", "Status", ""].map((h) => (
                  <th key={h} className="text-left px-4 py-3 text-xs text-slate-500 uppercase tracking-wider font-medium whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loans.map((l) => (
                <tr key={l.id} className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02] transition-colors">
                  <td className="px-4 py-3.5 font-mono text-xs text-slate-500 whitespace-nowrap">{l.loanNumber}</td>
                  <td className="px-4 py-3.5 text-slate-200 font-medium whitespace-nowrap">{l.clientName}</td>
                  <td className="px-4 py-3.5 font-mono text-slate-200 whitespace-nowrap">{formatRWF(l.principalAmount)}</td>
                  <td className="px-4 py-3.5 font-mono text-amber-400/80 whitespace-nowrap">{l.interestRate}% p.a.</td>
                  <td className="px-4 py-3.5 font-mono text-amber-400 whitespace-nowrap">{formatRWF(l.outstandingBalance)}</td>
                  <td className="px-4 py-3.5 text-slate-400 whitespace-nowrap">{formatDate(l.startDate)}</td>
                  <td className="px-4 py-3.5 text-slate-400 whitespace-nowrap">{formatDate(l.endDate)}</td>
                  <td className="px-4 py-3.5">
                    {l.daysOverdue > 0 ? <span className="font-mono text-red-400 text-xs">{l.daysOverdue}d</span> : <span className="text-slate-600">—</span>}
                  </td>
                  <td className="px-4 py-3.5"><LoanStatusBadge status={l.status} /></td>
                  <td className="px-4 py-3.5">
                    <Link to={`/admin/loans/${l.id}`} className="flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300 transition-colors">
                      <Eye size={13} />View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {loans.length === 0 && <div className="text-center py-12 text-sm text-slate-500">No loans match the selected filter.</div>}
      </div>
    </div>
  );
}
