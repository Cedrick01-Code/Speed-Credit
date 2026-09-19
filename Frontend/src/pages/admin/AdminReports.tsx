import { useState } from "react";
import { MOCK_LOANS, MOCK_PAYMENTS, MOCK_DASHBOARD_STATS } from "../../data/mockData";
import { formatRWF } from "../../utils/format";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line } from "recharts";
import { Download } from "lucide-react";

const PERIODS = ["Today", "This Week", "This Month", "Last Month", "Custom Range"];

const monthlyData = [
  { month: "Apr", loaned: 1500000, repaid: 127500, interest: 45000 },
  { month: "May", loaned: 0, repaid: 127500, interest: 38000 },
  { month: "Jun", loaned: 0, repaid: 127500, interest: 35000 },
  { month: "Jul", loaned: 0, repaid: 127500, interest: 32000 },
  { month: "Aug", loaned: 0, repaid: 52500, interest: 28000 },
  { month: "Sep", loaned: 200000, repaid: 52500, interest: 25000 },
];

export default function AdminReports() {
  const [period, setPeriod] = useState("This Month");
  const stats = MOCK_DASHBOARD_STATS;

  return (
    <div className="p-6 md:p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="font-display text-3xl text-slate-100 mb-1">Reports</h1>
          <p className="text-slate-500 text-sm">Portfolio analytics and financial performance</p>
        </div>
        <button className="flex items-center gap-2 px-4 py-2 border border-[#1e2d45] text-slate-400 hover:text-slate-200 text-sm rounded-xl transition-colors">
          <Download size={14} />Export CSV
        </button>
      </div>

      {/* Period selector */}
      <div className="flex flex-wrap gap-2 mb-6">
        {PERIODS.map((p) => (
          <button key={p} onClick={() => setPeriod(p)} className={`px-3 py-1.5 text-xs rounded-lg border transition-colors ${period === p ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400" : "border-[#1e2d45] text-slate-500 hover:text-slate-300"}`}>{p}</button>
        ))}
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {[
          { label: "Total Loaned", value: formatRWF(stats.totalLoaned), sub: "All time" },
          { label: "Total Collected", value: formatRWF(stats.totalRepaid), sub: "Payments received" },
          { label: "Outstanding", value: formatRWF(stats.totalOutstanding), sub: "Across all active loans" },
          { label: "Interest Earned", value: formatRWF(stats.totalInterest), sub: "Total accrued" },
        ].map(({ label, value, sub }) => (
          <div key={label} className="bg-[#111827] border border-[#1e2d45] rounded-xl p-5">
            <p className="text-xs text-slate-500 uppercase tracking-wider mb-2">{label}</p>
            <p className="text-xl font-semibold text-slate-100 font-mono">{value}</p>
            <p className="text-xs text-slate-600 mt-1">{sub}</p>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-2 gap-5 mb-6">
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
          <h3 className="text-slate-200 font-semibold mb-1">Monthly Performance</h3>
          <p className="text-xs text-slate-500 mb-5">Loans issued vs repayments collected</p>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={monthlyData}>
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v / 1000}k`} />
              <Tooltip contentStyle={{ background: "#111827", border: "1px solid #1e2d45", borderRadius: "8px", fontSize: 12 }} />
              <Bar dataKey="loaned" name="Loaned" fill="#6366f1" radius={[4, 4, 0, 0]} />
              <Bar dataKey="repaid" name="Repaid" fill="#10b981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
          <h3 className="text-slate-200 font-semibold mb-1">Interest Earned</h3>
          <p className="text-xs text-slate-500 mb-5">Monthly interest revenue trend</p>
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={monthlyData}>
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v / 1000}k`} />
              <Tooltip contentStyle={{ background: "#111827", border: "1px solid #1e2d45", borderRadius: "8px", fontSize: 12 }} />
              <Line type="monotone" dataKey="interest" name="Interest" stroke="#f59e0b" strokeWidth={2} dot={{ fill: "#f59e0b", r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Loan Portfolio Table */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#1e2d45]">
          <h3 className="text-slate-200 font-semibold">Loan Portfolio Summary</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#1e2d45]">
                {["Client", "Principal", "Interest Rate", "Paid", "Outstanding", "Penalties", "Status"].map((h) => (
                  <th key={h} className="text-left px-4 py-3 text-xs text-slate-500 uppercase tracking-wider font-medium whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MOCK_LOANS.map((l) => (
                <tr key={l.id} className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02]">
                  <td className="px-4 py-3 text-slate-200 font-medium whitespace-nowrap">{l.clientName}</td>
                  <td className="px-4 py-3 font-mono text-slate-300 whitespace-nowrap">{formatRWF(l.principalAmount)}</td>
                  <td className="px-4 py-3 font-mono text-amber-400/80">{l.interestRate}%</td>
                  <td className="px-4 py-3 font-mono text-emerald-400 whitespace-nowrap">{formatRWF(l.totalPaid)}</td>
                  <td className="px-4 py-3 font-mono text-amber-400 whitespace-nowrap">{formatRWF(l.outstandingBalance)}</td>
                  <td className="px-4 py-3 font-mono text-red-400/80 whitespace-nowrap">{formatRWF(l.totalPenalties)}</td>
                  <td className="px-4 py-3">
                    <span className={`text-xs font-medium ${l.status === "ACTIVE" ? "text-emerald-400" : l.status === "COMPLETED" ? "text-indigo-400" : l.status === "DEFAULTED" ? "text-red-400" : "text-amber-400"}`}>{l.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
