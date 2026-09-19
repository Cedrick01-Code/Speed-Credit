import { useParams, Link } from "react-router";
import { MOCK_LOANS, MOCK_SCHEDULES, MOCK_PAYMENTS } from "../../data/mockData";
import { formatRWF, formatDate } from "../../utils/format";
import { LoanStatusBadge, RepaymentStatusBadge } from "../../components/ui/Badge";
import { ArrowLeft, CheckCircle, XCircle } from "lucide-react";

export default function AdminLoanDetail() {
  const { loanId } = useParams<{ loanId: string }>();
  const loan = MOCK_LOANS.find((l) => l.id === loanId);
  if (!loan) return <div className="p-8 text-slate-400">Loan not found.</div>;

  const schedule = MOCK_SCHEDULES[loanId ?? ""] ?? [];
  const payments = MOCK_PAYMENTS.filter((p) => p.loanId === loanId);

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto">
      <Link to="/admin/loans" className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-300 text-sm mb-6 transition-colors">
        <ArrowLeft size={14} />Back to Loans
      </Link>

      <div className="flex items-start justify-between mb-8">
        <div>
          <p className="text-xs text-slate-500 font-mono mb-1">{loan.loanNumber}</p>
          <h1 className="font-display text-3xl text-slate-100">{loan.clientName}</h1>
        </div>
        <div className="flex items-center gap-2">
          <LoanStatusBadge status={loan.status} />
          {loan.status === "PENDING_REVIEW" && (
            <>
              <button className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs rounded-lg hover:bg-emerald-500/20 transition-colors">
                <CheckCircle size={13} />Approve
              </button>
              <button className="flex items-center gap-1.5 px-3 py-1.5 bg-red-500/10 border border-red-500/30 text-red-400 text-xs rounded-lg hover:bg-red-500/20 transition-colors">
                <XCircle size={13} />Reject
              </button>
            </>
          )}
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-5 mb-6">
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
          <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">Loan Terms</h2>
          {[
            { label: "Principal Amount", value: formatRWF(loan.principalAmount) },
            { label: "Interest Rate", value: `${loan.interestRate}% p.a.` },
            { label: "Interest Method", value: loan.interestMethod === "FLAT" ? "Flat Rate" : "Reducing Balance" },
            { label: "Repayment Period", value: `${loan.repaymentPeriod} months (${loan.paymentFrequency})` },
            { label: "Penalty Rate", value: `${loan.penaltyRate}% per month` },
            { label: "Start Date", value: formatDate(loan.startDate) },
            { label: "End Date", value: formatDate(loan.endDate) },
          ].map(({ label, value }) => (
            <div key={label} className="flex justify-between py-2.5 border-b border-[#1e2d45] last:border-0">
              <span className="text-sm text-slate-500">{label}</span>
              <span className="text-sm font-mono text-slate-200">{value}</span>
            </div>
          ))}
        </div>

        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
          <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">Balance</h2>
          {[
            { label: "Principal", value: formatRWF(loan.principalAmount), c: "text-slate-200" },
            { label: "Total Interest", value: formatRWF(loan.totalInterest), c: "text-amber-400" },
            { label: "Total Penalties", value: formatRWF(loan.totalPenalties), c: "text-red-400" },
            { label: "Total Paid", value: formatRWF(loan.totalPaid), c: "text-emerald-400" },
            { label: "Outstanding Principal", value: formatRWF(loan.outstandingPrincipal), c: "text-slate-200" },
            { label: "Days Overdue", value: loan.daysOverdue > 0 ? `${loan.daysOverdue} days` : "—", c: loan.daysOverdue > 0 ? "text-red-400" : "text-slate-500" },
          ].map(({ label, value, c }) => (
            <div key={label} className="flex justify-between py-2.5 border-b border-[#1e2d45] last:border-0">
              <span className="text-sm text-slate-500">{label}</span>
              <span className={`text-sm font-mono font-medium ${c}`}>{value}</span>
            </div>
          ))}
          <div className="mt-3 flex justify-between py-3 bg-emerald-500/10 rounded-xl px-4 border border-emerald-500/20">
            <span className="text-sm font-semibold text-emerald-300">Outstanding Balance</span>
            <span className="text-sm font-mono font-bold text-emerald-400">{formatRWF(loan.outstandingBalance)}</span>
          </div>
        </div>
      </div>

      {/* Record Payment */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6 mb-5">
        <h2 className="text-slate-200 font-semibold mb-4">Record Payment</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {["Payment Amount (RWF)", "Payment Date", "Reference Number", "Notes"].map((l) => (
            <div key={l}>
              <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">{l}</label>
              <input type={l.includes("Date") ? "date" : "text"} placeholder={l.includes("Amount") ? "75000" : l.includes("Ref") ? "TRF-001" : ""} className="w-full bg-[#0d1626] border border-[#1e2d45] focus:border-emerald-500/50 rounded-xl px-3 py-2 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors" />
            </div>
          ))}
        </div>
        <div className="flex gap-3 mt-4">
          <div className="flex-1">
            <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">Payment Method</label>
            <select className="w-full bg-[#0d1626] border border-[#1e2d45] focus:border-emerald-500/50 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none">
              {["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "OTHER"].map((m) => <option key={m}>{m.replace(/_/g, " ")}</option>)}
            </select>
          </div>
          <div className="flex items-end">
            <button className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-white text-sm rounded-xl transition-colors font-medium">Record Payment</button>
          </div>
        </div>
      </div>

      {/* Schedule */}
      {schedule.length > 0 && (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden mb-5">
          <div className="px-6 py-4 border-b border-[#1e2d45]">
            <h2 className="text-slate-200 font-semibold">Repayment Schedule</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {["#", "Due Date", "Due", "Principal", "Interest", "Penalty", "Paid", "Balance", "Status"].map((h) => (
                    <th key={h} className="text-left px-4 py-3 text-xs text-slate-500 uppercase tracking-wider font-medium whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {schedule.map((row) => (
                  <tr key={row.id} className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02]">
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

      {/* Payments */}
      {payments.length > 0 && (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#1e2d45]"><h2 className="text-slate-200 font-semibold">Payment History</h2></div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {["Date", "Amount", "Principal", "Interest", "Penalty", "Method", "Reference"].map((h) => (
                    <th key={h} className="text-left px-4 py-3 text-xs text-slate-500 uppercase tracking-wider font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02]">
                    <td className="px-4 py-3 text-slate-300 whitespace-nowrap">{formatDate(p.paymentDate)}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-emerald-400">{formatRWF(p.amount)}</td>
                    <td className="px-4 py-3 font-mono text-slate-300">{formatRWF(p.principalComponent)}</td>
                    <td className="px-4 py-3 font-mono text-amber-400/80">{formatRWF(p.interestComponent)}</td>
                    <td className="px-4 py-3 font-mono text-red-400/80">{formatRWF(p.penaltyComponent)}</td>
                    <td className="px-4 py-3 text-slate-400">{p.paymentMethod.replace(/_/g, " ")}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{p.reference}</td>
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
