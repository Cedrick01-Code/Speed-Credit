import { MOCK_DASHBOARD_STATS, MONTHLY_PERFORMANCE, LOAN_STATUS_DATA, OVERDUE_DISTRIBUTION } from "../../data/mockData";
import { formatRWF } from "../../utils/format";
import StatCard from "../../components/ui/StatCard";
import { Users, CreditCard, AlertTriangle, CheckCircle, Clock, TrendingUp, TrendingDown, Banknote } from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend
} from "recharts";

const stats = MOCK_DASHBOARD_STATS;

export default function AdminDashboard() {
  return (
    <div className="p-6 md:p-8">
      <div className="mb-8">
        <h1 className="font-display text-3xl text-slate-100 mb-1">Dashboard</h1>
        <p className="text-slate-500 text-sm">Portfolio overview — updated in real time.</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
        <StatCard label="Total Clients" value={stats.totalClients} icon={<Users size={16} />} accent="slate" />
        <StatCard label="Active Loans" value={stats.activeLoans} icon={<CreditCard size={16} />} accent="emerald" />
        <StatCard label="Pending" value={stats.pendingLoans} icon={<Clock size={16} />} accent="amber" />
        <StatCard label="Completed" value={stats.completedLoans} icon={<CheckCircle size={16} />} accent="indigo" />
        <StatCard label="Overdue" value={stats.overdueLoans} icon={<AlertTriangle size={16} />} accent="red" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard label="Total Loaned" value={formatRWF(stats.totalLoaned)} icon={<Banknote size={16} />} accent="emerald" />
        <StatCard label="Total Repaid" value={formatRWF(stats.totalRepaid)} icon={<TrendingUp size={16} />} accent="indigo" />
        <StatCard label="Outstanding" value={formatRWF(stats.totalOutstanding)} icon={<TrendingDown size={16} />} accent="amber" />
        <StatCard label="Interest Earned" value={formatRWF(stats.totalInterest)} icon={<TrendingUp size={16} />} accent="slate" />
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-3 gap-5 mb-6">
        {/* Repayment performance */}
        <div className="lg:col-span-2 bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
          <h3 className="text-slate-200 font-semibold mb-1">Repayment Performance</h3>
          <p className="text-xs text-slate-500 mb-5">Expected vs actual payments (RWF)</p>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={MONTHLY_PERFORMANCE} barGap={4}>
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v / 1000}k`} />
              <Tooltip contentStyle={{ background: "#111827", border: "1px solid #1e2d45", borderRadius: "12px", fontSize: 12 }} labelStyle={{ color: "#94a3b8" }} />
              <Bar dataKey="expected" name="Expected" fill="#1e2d45" radius={[4, 4, 0, 0]} />
              <Bar dataKey="actual" name="Actual" fill="#10b981" radius={[4, 4, 0, 0]} />
              <Bar dataKey="outstanding" name="Outstanding" fill="#ef4444" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Loan Status Pie */}
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
          <h3 className="text-slate-200 font-semibold mb-1">Loan Status</h3>
          <p className="text-xs text-slate-500 mb-4">Distribution by status</p>
          <ResponsiveContainer width="100%" height={180}>
            <PieChart>
              <Pie data={LOAN_STATUS_DATA} cx="50%" cy="50%" innerRadius={50} outerRadius={75} dataKey="value" paddingAngle={3}>
                {LOAN_STATUS_DATA.map((entry, i) => <Cell key={i} fill={entry.color} />)}
              </Pie>
              <Tooltip contentStyle={{ background: "#111827", border: "1px solid #1e2d45", borderRadius: "8px", fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
          <div className="space-y-2 mt-2">
            {LOAN_STATUS_DATA.map(({ name, value, color }) => (
              <div key={name} className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full" style={{ background: color }} />
                  <span className="text-xs text-slate-400">{name}</span>
                </div>
                <span className="text-xs font-mono text-slate-300">{value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Overdue Distribution */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
        <h3 className="text-slate-200 font-semibold mb-1">Overdue Distribution</h3>
        <p className="text-xs text-slate-500 mb-5">By aging category</p>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {OVERDUE_DISTRIBUTION.map(({ category, count, amount }) => (
            <div key={category} className={`rounded-xl p-4 border ${amount > 0 ? "bg-red-500/5 border-red-500/20" : "bg-[#0d1626] border-[#1e2d45]"}`}>
              <p className="text-xs text-slate-500 mb-2">{category}</p>
              <p className={`text-xl font-semibold font-mono ${amount > 0 ? "text-red-400" : "text-slate-500"}`}>{count}</p>
              <p className="text-xs text-slate-600 mt-1 font-mono">{formatRWF(amount)}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
