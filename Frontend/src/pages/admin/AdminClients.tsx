import { useState } from "react";
import { Link } from "react-router";
import { MOCK_USERS, MOCK_LOANS } from "../../data/mockData";
import { formatRWF, formatDate } from "../../utils/format";
import { ClientStatusBadge } from "../../components/ui/Badge";
import { Search, UserPlus, Eye } from "lucide-react";

export default function AdminClients() {
  const [q, setQ] = useState("");
  const clients = MOCK_USERS.filter((u) => u.role === "CLIENT");
  const filtered = clients.filter((c) =>
    !q || c.fullName.toLowerCase().includes(q.toLowerCase()) || c.email.toLowerCase().includes(q.toLowerCase()) || c.phone.includes(q)
  );

  return (
    <div className="p-6 md:p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="font-display text-3xl text-slate-100 mb-1">Clients</h1>
          <p className="text-slate-500 text-sm">{clients.length} registered clients</p>
        </div>
        <button className="flex items-center gap-2 px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-white text-sm rounded-xl transition-colors font-medium">
          <UserPlus size={15} />Add Client
        </button>
      </div>

      <div className="mb-5">
        <div className="relative max-w-sm">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, email or phone…" className="w-full pl-9 pr-4 py-2.5 bg-[#111827] border border-[#1e2d45] focus:border-emerald-500/50 rounded-xl text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors" />
        </div>
      </div>

      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#1e2d45]">
                {["Name", "National ID", "Phone", "Email", "Active Loans", "Outstanding", "Status", "Joined", "Actions"].map((h) => (
                  <th key={h} className="text-left px-4 py-3 text-xs text-slate-500 uppercase tracking-wider font-medium whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => {
                const activeLoans = MOCK_LOANS.filter((l) => l.clientId === c.id && l.status === "ACTIVE");
                const outstanding = activeLoans.reduce((sum, l) => sum + l.outstandingBalance, 0);
                return (
                  <tr key={c.id} className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02] transition-colors">
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-xs font-semibold text-emerald-400">{c.fullName[0]}</div>
                        <span className="text-slate-200 font-medium whitespace-nowrap">{c.fullName}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-slate-500 font-mono text-xs">{c.nationalId ?? "—"}</td>
                    <td className="px-4 py-3.5 text-slate-400 whitespace-nowrap">{c.phone}</td>
                    <td className="px-4 py-3.5 text-slate-400">{c.email}</td>
                    <td className="px-4 py-3.5 text-center">
                      <span className="text-slate-200 font-mono">{activeLoans.length}</span>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-amber-400 whitespace-nowrap">{formatRWF(outstanding)}</td>
                    <td className="px-4 py-3.5"><ClientStatusBadge status={c.status} /></td>
                    <td className="px-4 py-3.5 text-slate-500 whitespace-nowrap">{formatDate(c.createdAt)}</td>
                    <td className="px-4 py-3.5">
                      <Link to={`/admin/clients/${c.id}`} className="flex items-center gap-1.5 text-xs text-emerald-400 hover:text-emerald-300 transition-colors whitespace-nowrap">
                        <Eye size={13} />View
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 && (
          <div className="text-center py-12 text-slate-500 text-sm">No clients match your search.</div>
        )}
      </div>
    </div>
  );
}
