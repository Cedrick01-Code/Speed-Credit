import { Link } from "react-router";
import { useAuth } from "../../contexts/AuthContext";
import { MOCK_LOANS, MOCK_NOTIFICATIONS } from "../../data/mockData";
import { formatRWF, formatDate } from "../../utils/format";
import { LoanStatusBadge } from "../../components/ui/Badge";
import { CreditCard, AlertTriangle, Bell, ArrowRight, TrendingUp } from "lucide-react";

export default function ClientDashboard() {
  const { user } = useAuth();
  const myLoans = MOCK_LOANS.filter((l) => l.clientId === user?.id && l.status === "ACTIVE");
  const activeLoan = myLoans[0];
  const notifications = MOCK_NOTIFICATIONS[user?.id ?? ""] ?? [];
  const unread = notifications.filter((n) => !n.read).length;

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto">
      <div className="mb-8">
        <h1 className="font-display text-3xl text-slate-100">Good morning,</h1>
        <p className="text-emerald-400 font-display text-2xl">{user?.fullName?.split(" ")[0]}</p>
        <p className="text-slate-500 text-sm mt-1">Here's a summary of your loan activity.</p>
      </div>

      {unread > 0 && (
        <Link to="/client/notifications" className="flex items-center gap-3 px-4 py-3 bg-amber-500/10 border border-amber-500/30 rounded-xl mb-6 hover:border-amber-500/50 transition-colors group">
          <Bell size={16} className="text-amber-400" />
          <span className="text-sm text-amber-300 flex-1">You have {unread} unread notification{unread !== 1 ? "s" : ""}.</span>
          <ArrowRight size={14} className="text-amber-400 group-hover:translate-x-0.5 transition-transform" />
        </Link>
      )}

      {activeLoan ? (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-6">
            {[
              { label: "Loan Amount", value: formatRWF(activeLoan.principalAmount), accent: "text-slate-100" },
              { label: "Outstanding Balance", value: formatRWF(activeLoan.outstandingBalance), accent: "text-red-400" },
              { label: "Total Paid", value: formatRWF(activeLoan.totalPaid), accent: "text-emerald-400" },
            ].map(({ label, value, accent }) => (
              <div key={label} className="bg-[#111827] border border-[#1e2d45] rounded-xl p-4">
                <p className="text-xs text-slate-500 uppercase tracking-wider mb-1.5">{label}</p>
                <p className={`text-xl font-semibold ${accent}`} style={{ fontFamily: "var(--font-data)" }}>{value}</p>
              </div>
            ))}
          </div>

          <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6 mb-6">
            <div className="flex items-center justify-between mb-5">
              <div>
                <p className="text-xs text-slate-500 uppercase tracking-wider font-mono mb-1">{activeLoan.loanNumber}</p>
                <h2 className="text-slate-100 font-semibold text-lg">Active Loan</h2>
              </div>
              <LoanStatusBadge status={activeLoan.status} />
            </div>

            {activeLoan.daysOverdue > 0 && (
              <div className="flex items-center gap-2 px-3 py-2.5 bg-red-500/10 border border-red-500/30 rounded-xl mb-4 text-sm text-red-400">
                <AlertTriangle size={14} />
                {activeLoan.daysOverdue} days overdue — please contact us immediately.
              </div>
            )}

            <div className="grid grid-cols-2 gap-4 mb-5">
              {[
                { label: "Interest Rate", value: `${activeLoan.interestRate}% p.a. (${activeLoan.interestMethod === "FLAT" ? "Flat" : "Reducing Balance"})` },
                { label: "Repayment Period", value: `${activeLoan.repaymentPeriod} months` },
                { label: "Start Date", value: formatDate(activeLoan.startDate) },
                { label: "End Date", value: formatDate(activeLoan.endDate) },
              ].map(({ label, value }) => (
                <div key={label}>
                  <p className="text-xs text-slate-600 uppercase tracking-wider mb-1">{label}</p>
                  <p className="text-sm text-slate-300">{value}</p>
                </div>
              ))}
            </div>

            <div className="mb-4">
              <div className="flex justify-between text-xs text-slate-500 mb-1.5">
                <span>Repayment progress</span>
                <span>{Math.round((activeLoan.totalPaid / activeLoan.principalAmount) * 100)}% repaid</span>
              </div>
              <div className="h-2 bg-[#1e2d45] rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 rounded-full transition-all" style={{ width: `${Math.min((activeLoan.totalPaid / activeLoan.principalAmount) * 100, 100)}%` }} />
              </div>
            </div>

            <div className="border-t border-[#1e2d45] pt-4">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-xs text-slate-500 mb-1">Outstanding Balance</p>
                  <p className="text-2xl font-bold text-slate-100" style={{ fontFamily: "var(--font-data)" }}>{formatRWF(activeLoan.outstandingBalance)}</p>
                </div>
                <Link to={`/client/loans/${activeLoan.id}`} className="flex items-center gap-2 px-4 py-2 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-sm rounded-xl hover:bg-emerald-500/20 transition-colors">
                  View Details <ArrowRight size={14} />
                </Link>
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-12 text-center mb-6">
          <div className="w-12 h-12 rounded-xl bg-slate-800 flex items-center justify-center mx-auto mb-4">
            <CreditCard size={20} className="text-slate-500" />
          </div>
          <h3 className="text-slate-300 font-semibold mb-2">No Active Loans</h3>
          <p className="text-sm text-slate-500 mb-5">You don't have any active loans at the moment.</p>
          <Link to="/" className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-500 text-white text-sm rounded-xl hover:bg-emerald-400 transition-colors">
            Apply for a Loan <ArrowRight size={14} />
          </Link>
        </div>
      )}

      {/* Balance breakdown */}
      {activeLoan && (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
          <div className="flex items-center gap-2 mb-5">
            <TrendingUp size={16} className="text-emerald-400" />
            <h3 className="text-slate-200 font-semibold">Balance Breakdown</h3>
          </div>
          {[
            { label: "Original Principal", value: formatRWF(activeLoan.principalAmount), color: "text-slate-200" },
            { label: "Principal Paid", value: `− ${formatRWF(activeLoan.principalAmount - activeLoan.outstandingPrincipal)}`, color: "text-emerald-400" },
            { label: "Remaining Principal", value: formatRWF(activeLoan.outstandingPrincipal), color: "text-slate-200" },
            { label: "Accrued Interest", value: formatRWF(activeLoan.totalInterest - (activeLoan.totalPaid > 0 ? Math.min(activeLoan.totalPaid * 0.1, activeLoan.totalInterest) : 0)), color: "text-amber-400" },
            { label: "Penalties", value: formatRWF(activeLoan.totalPenalties), color: "text-red-400" },
          ].map(({ label, value, color }) => (
            <div key={label} className="flex justify-between py-2.5 border-b border-[#1e2d45] last:border-0">
              <span className="text-sm text-slate-400">{label}</span>
              <span className={`text-sm font-mono font-medium ${color}`}>{value}</span>
            </div>
          ))}
          <div className="mt-4 flex justify-between py-3 bg-emerald-500/10 rounded-xl px-4 border border-emerald-500/20">
            <span className="text-sm font-semibold text-emerald-300">Outstanding Balance</span>
            <span className="text-sm font-mono font-bold text-emerald-400">{formatRWF(activeLoan.outstandingBalance)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
