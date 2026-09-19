import { useAuth } from "../../contexts/AuthContext";
import { MOCK_LOANS, MOCK_PAYMENTS } from "../../data/mockData";
import { formatRWF, formatDate } from "../../utils/format";
import { History } from "lucide-react";

const methodLabel: Record<string, string> = { CASH: "Cash", BANK_TRANSFER: "Bank Transfer", MOBILE_MONEY: "Mobile Money", OTHER: "Other" };

export default function ClientPayments() {
  const { user } = useAuth();
  const myLoanIds = MOCK_LOANS.filter((l) => l.clientId === user?.id).map((l) => l.id);
  const payments = MOCK_PAYMENTS.filter((p) => myLoanIds.includes(p.loanId));

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto">
      <div className="mb-8">
        <h1 className="font-display text-3xl text-slate-100 mb-1">Payment History</h1>
        <p className="text-slate-500 text-sm">{payments.length} payment{payments.length !== 1 ? "s" : ""} recorded.</p>
      </div>

      {payments.length === 0 ? (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-12 text-center">
          <History size={24} className="text-slate-600 mx-auto mb-3" />
          <p className="text-slate-400">No payments recorded yet.</p>
        </div>
      ) : (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {["Date", "Loan", "Total Paid", "Principal", "Interest", "Penalty", "Method", "Reference"].map((h) => (
                    <th key={h} className="text-left px-4 py-3 text-xs text-slate-500 uppercase tracking-wider font-medium whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {payments.sort((a, b) => b.paymentDate.localeCompare(a.paymentDate)).map((p) => (
                  <tr key={p.id} className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02] transition-colors">
                    <td className="px-4 py-3 text-slate-300 whitespace-nowrap">{formatDate(p.paymentDate)}</td>
                    <td className="px-4 py-3 text-slate-500 font-mono text-xs">{p.loanNumber}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-emerald-400">{formatRWF(p.amount)}</td>
                    <td className="px-4 py-3 font-mono text-slate-300">{formatRWF(p.principalComponent)}</td>
                    <td className="px-4 py-3 font-mono text-amber-400/80">{formatRWF(p.interestComponent)}</td>
                    <td className="px-4 py-3 font-mono text-red-400/80">{formatRWF(p.penaltyComponent)}</td>
                    <td className="px-4 py-3 text-slate-400">{methodLabel[p.paymentMethod]}</td>
                    <td className="px-4 py-3 text-slate-500 font-mono text-xs">{p.reference}</td>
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
