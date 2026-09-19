import { useAuth } from "../../contexts/AuthContext";
import { MOCK_LOANS, MOCK_SCHEDULES } from "../../data/mockData";
import { formatRWF, formatDate } from "../../utils/format";
import { RepaymentStatusBadge } from "../../components/ui/Badge";
import { CalendarDays } from "lucide-react";

export default function ClientSchedule() {
  const { user } = useAuth();
  const activeLoan = MOCK_LOANS.find((l) => l.clientId === user?.id && l.status === "ACTIVE");
  const schedule = MOCK_SCHEDULES[activeLoan?.id ?? ""] ?? [];

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto">
      <div className="mb-8">
        <h1 className="font-display text-3xl text-slate-100 mb-1">Repayment Schedule</h1>
        <p className="text-slate-500 text-sm">{activeLoan ? `${activeLoan.loanNumber} — ${activeLoan.repaymentPeriod}-month schedule` : "No active loan schedule found."}</p>
      </div>

      {schedule.length === 0 ? (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-12 text-center">
          <CalendarDays size={24} className="text-slate-600 mx-auto mb-3" />
          <p className="text-slate-400">No schedule available.</p>
        </div>
      ) : (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {["#", "Due Date", "Amount Due", "Principal", "Interest", "Penalty", "Paid", "Balance", "Status"].map((h) => (
                    <th key={h} className="text-left px-4 py-3 text-xs text-slate-500 uppercase tracking-wider font-medium whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {schedule.map((row) => (
                  <tr key={row.id} className={`border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02] transition-colors ${row.status === "OVERDUE" ? "bg-red-500/5" : row.status === "DUE" ? "bg-amber-500/5" : ""}`}>
                    <td className="px-4 py-3 text-slate-500 font-mono">{row.paymentNumber}</td>
                    <td className="px-4 py-3 text-slate-300 whitespace-nowrap">{formatDate(row.dueDate)}</td>
                    <td className="px-4 py-3 font-mono font-medium text-slate-200">{formatRWF(row.amountDue)}</td>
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
