import { Link } from "react-router";
import { useAuth } from "../../contexts/AuthContext";
import { MOCK_LOANS } from "../../data/mockData";
import { formatRWF, formatDate } from "../../utils/format";
import { LoanStatusBadge } from "../../components/ui/Badge";
import { ArrowRight, CreditCard } from "lucide-react";

export default function ClientLoans() {
  const { user } = useAuth();
  const loans = MOCK_LOANS.filter((l) => l.clientId === user?.id);

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto">
      <div className="mb-8">
        <h1 className="font-display text-3xl text-slate-100 mb-1">My Loans</h1>
        <p className="text-slate-500 text-sm">All your loan accounts in one place.</p>
      </div>

      {loans.length === 0 ? (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-12 text-center">
          <CreditCard size={24} className="text-slate-600 mx-auto mb-3" />
          <p className="text-slate-400">No loans found.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {loans.map((loan) => (
            <div key={loan.id} className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6 hover:border-slate-600 transition-colors">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <p className="text-xs text-slate-500 font-mono mb-1">{loan.loanNumber}</p>
                  <h3 className="text-slate-100 font-semibold">{formatRWF(loan.principalAmount)} Loan</h3>
                </div>
                <LoanStatusBadge status={loan.status} />
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                {[
                  { label: "Outstanding", value: formatRWF(loan.outstandingBalance), accent: loan.outstandingBalance > 0 ? "text-amber-400" : "text-emerald-400" },
                  { label: "Total Paid", value: formatRWF(loan.totalPaid), accent: "text-emerald-400" },
                  { label: "Interest Rate", value: `${loan.interestRate}% p.a.`, accent: "text-slate-200" },
                  { label: "End Date", value: formatDate(loan.endDate), accent: "text-slate-200" },
                ].map(({ label, value, accent }) => (
                  <div key={label}>
                    <p className="text-xs text-slate-600 uppercase tracking-wider mb-1">{label}</p>
                    <p className={`text-sm font-medium ${accent}`} style={{ fontFamily: "var(--font-data)" }}>{value}</p>
                  </div>
                ))}
              </div>

              {loan.status === "ACTIVE" && (
                <div className="mb-4">
                  <div className="h-1.5 bg-[#1e2d45] rounded-full overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 rounded-full" style={{ width: `${Math.min((loan.totalPaid / loan.principalAmount) * 100, 100)}%` }} />
                  </div>
                </div>
              )}

              <div className="flex justify-end">
                <Link to={`/client/loans/${loan.id}`} className="flex items-center gap-2 text-sm text-emerald-400 hover:text-emerald-300 transition-colors">
                  View Details <ArrowRight size={14} />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
