import { useParams, Link } from "react-router";
import { useAuth } from "../../contexts/AuthContext";
import { MOCK_LOANS, MOCK_SCHEDULES } from "../../data/mockData";
import { formatRWF, formatDate } from "../../utils/format";
import { LoanStatusBadge, RepaymentStatusBadge } from "../../components/ui/Badge";
import { ArrowLeft } from "lucide-react";

export default function ClientLoanDetail() {
  const { loanId } = useParams<{ loanId: string }>();
  const { user } = useAuth();
  const loan = MOCK_LOANS.find((l) => l.id === loanId && l.clientId === user?.id);
  const schedule = MOCK_SCHEDULES[loanId ?? ""] ?? [];

  if (!loan) return (
    <div className="p-8 text-center">
      <p className="text-slate-400">Loan not found or access denied.</p>
      <Link to="/client/loans" className="text-emerald-400 text-sm mt-2 inline-flex items-center gap-1"><ArrowLeft size={13} />Back to Loans</Link>
    </div>
  );

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto">
      <Link to="/client/loans" className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-300 text-sm mb-6 transition-colors">
        <ArrowLeft size={14} />Back to My Loans
      </Link>

      <div className="flex items-start justify-between mb-8">
        <div>
          <p className="text-xs text-slate-500 font-mono mb-1">{loan.loanNumber}</p>
          <h1 className="font-display text-3xl text-slate-100">Loan Details</h1>
        </div>
        <LoanStatusBadge status={loan.status} />
      </div>

      <div className="grid md:grid-cols-2 gap-5 mb-6">
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
          <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">Loan Terms</h2>
          {[
            { label: "Loan ID", value: loan.loanNumber },
            { label: "Original Amount", value: formatRWF(loan.principalAmount) },
            { label: "Interest Rate", value: `${loan.interestRate}% p.a.` },
            { label: "Interest Method", value: loan.interestMethod === "FLAT" ? "Flat Rate" : "Reducing Balance" },
            { label: "Repayment Period", value: `${loan.repaymentPeriod} months` },
            { label: "Payment Frequency", value: loan.paymentFrequency },
            { label: "Start Date", value: formatDate(loan.startDate) },
            { label: "End Date", value: formatDate(loan.endDate) },
          ].map(({ label, value }) => (
            <div key={label} className="flex justify-between py-2.5 border-b border-[#1e2d45] last:border-0">
              <span className="text-sm text-slate-500">{label}</span>
              <span className="text-sm text-slate-200 font-mono">{value}</span>
            </div>
          ))}
        </div>

        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
          <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">Balance Summary</h2>
          {[
            { label: "Principal Amount", value: formatRWF(loan.principalAmount), color: "text-slate-200" },
            { label: "Total Interest", value: formatRWF(loan.totalInterest), color: "text-amber-400" },
            { label: "Penalties", value: formatRWF(loan.totalPenalties), color: loan.totalPenalties > 0 ? "text-red-400" : "text-slate-500" },
            { label: "Total Paid", value: formatRWF(loan.totalPaid), color: "text-emerald-400" },
            { label: "Outstanding Principal", value: formatRWF(loan.outstandingPrincipal), color: "text-slate-200" },
          ].map(({ label, value, color }) => (
            <div key={label} className="flex justify-between py-2.5 border-b border-[#1e2d45] last:border-0">
              <span className="text-sm text-slate-500">{label}</span>
              <span className={`text-sm font-mono font-medium ${color}`}>{value}</span>
            </div>
          ))}
          <div className="mt-4 flex justify-between py-3 bg-emerald-500/10 rounded-xl px-4 border border-emerald-500/20">
            <span className="text-sm font-semibold text-emerald-300">Outstanding Balance</span>
            <span className="text-sm font-mono font-bold text-emerald-400">{formatRWF(loan.outstandingBalance)}</span>
          </div>
        </div>
      </div>

      {/* Repayment Schedule */}
      {schedule.length > 0 && (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#1e2d45]">
            <h2 className="text-slate-200 font-semibold">Repayment Schedule</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {["#", "Due Date", "Amount Due", "Principal", "Interest", "Penalty", "Amount Paid", "Balance", "Status"].map((h) => (
                    <th key={h} className="text-left px-4 py-3 text-xs text-slate-500 uppercase tracking-wider font-medium whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {schedule.map((row) => (
                  <tr key={row.id} className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02] transition-colors">
                    <td className="px-4 py-3 text-slate-500 font-mono">{row.paymentNumber}</td>
                    <td className="px-4 py-3 text-slate-300 whitespace-nowrap">{formatDate(row.dueDate)}</td>
                    <td className="px-4 py-3 font-mono text-slate-200">{formatRWF(row.amountDue)}</td>
                    <td className="px-4 py-3 font-mono text-slate-400">{formatRWF(row.principalAmount)}</td>
                    <td className="px-4 py-3 font-mono text-amber-400/80">{formatRWF(row.interestAmount)}</td>
                    <td className="px-4 py-3 font-mono text-red-400/80">{formatRWF(row.penaltyAmount)}</td>
                    <td className="px-4 py-3 font-mono text-emerald-400">{formatRWF(row.amountPaid)}</td>
                    <td className="px-4 py-3 font-mono text-slate-300">{formatRWF(row.remainingBalance)}</td>
                    <td className="px-4 py-3"><RepaymentStatusBadge status={row.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
