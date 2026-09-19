import { MOCK_PAYMENTS } from "../../data/mockData";
import { formatRWF, formatDate } from "../../utils/format";
import { Receipt } from "lucide-react";

const methodLabel: Record<string, string> = { CASH: "Cash", BANK_TRANSFER: "Bank Transfer", MOBILE_MONEY: "Mobile Money", OTHER: "Other" };

export default function AdminRepayments() {
  const payments = [...MOCK_PAYMENTS].sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
  const totalCollected = payments.reduce((s, p) => s + p.amount, 0);

  return (
    <div className="p-6 md:p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="font-display text-3xl text-slate-100 mb-1">Repayments</h1>
          <p className="text-slate-500 text-sm">{payments.length} transactions — <span className="text-emerald-400 font-mono">{formatRWF(totalCollected)}</span> collected</p>
        </div>
        <button className="flex items-center gap-2 px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-white text-sm rounded-xl transition-colors font-medium">
          <Receipt size={15} />Record Payment
        </button>
      </div>

      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#1e2d45]">
                {["Date", "Client", "Loan #", "Total", "Principal", "Interest", "Penalty", "Method", "Reference"].map((h) => (
                  <th key={h} className="text-left px-4 py-3 text-xs text-slate-500 uppercase tracking-wider font-medium whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id} className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02] transition-colors">
                  <td className="px-4 py-3.5 text-slate-300 whitespace-nowrap">{formatDate(p.paymentDate)}</td>
                  <td className="px-4 py-3.5 text-slate-200 font-medium whitespace-nowrap">{p.clientName}</td>
                  <td className="px-4 py-3.5 font-mono text-xs text-slate-500">{p.loanNumber}</td>
                  <td className="px-4 py-3.5 font-mono font-semibold text-emerald-400 whitespace-nowrap">{formatRWF(p.amount)}</td>
                  <td className="px-4 py-3.5 font-mono text-slate-300 whitespace-nowrap">{formatRWF(p.principalComponent)}</td>
                  <td className="px-4 py-3.5 font-mono text-amber-400/80 whitespace-nowrap">{formatRWF(p.interestComponent)}</td>
                  <td className="px-4 py-3.5 font-mono text-red-400/80 whitespace-nowrap">{formatRWF(p.penaltyComponent)}</td>
                  <td className="px-4 py-3.5 text-slate-400 whitespace-nowrap">{methodLabel[p.paymentMethod]}</td>
                  <td className="px-4 py-3.5 font-mono text-xs text-slate-500">{p.reference}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
