import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { Wallet, Eye, EyeOff, AlertCircle, CheckCircle, ArrowLeft } from "lucide-react";

export default function SignupPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: "", nationalId: "", phone: "", email: "", address: "", password: "", confirmPassword: "", terms: false });
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!form.fullName || !form.email || !form.phone || !form.nationalId || !form.password) { setError("Please fill in all required fields."); return; }
    if (form.password.length < 8) { setError("Password must be at least 8 characters."); return; }
    if (form.password !== form.confirmPassword) { setError("Passwords do not match."); return; }
    if (!form.terms) { setError("You must accept the Terms of Service."); return; }
    setLoading(true);
    await new Promise((r) => setTimeout(r, 1200));
    setLoading(false);
    setSuccess(true);
    setTimeout(() => navigate("/login"), 2500);
  };

  if (success) {
    return (
      <div className="min-h-screen bg-[#0b1120] flex items-center justify-center p-6">
        <div className="text-center">
          <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mx-auto mb-5">
            <CheckCircle size={28} className="text-emerald-400" />
          </div>
          <h2 className="font-display text-3xl text-slate-100 mb-2">Account Created</h2>
          <p className="text-slate-400 mb-4">Your application has been submitted. Redirecting to login…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b1120] flex flex-col">
      <div className="px-6 py-5">
        <Link to="/" className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-300 text-sm transition-colors">
          <ArrowLeft size={14} />Back to Home
        </Link>
      </div>
      <div className="flex-1 flex items-center justify-center px-6 py-8">
        <div className="w-full max-w-md">
          <div className="text-center mb-7">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500 flex items-center justify-center mx-auto mb-3">
              <Wallet size={20} className="text-white" />
            </div>
            <h1 className="font-display text-3xl text-slate-100 mb-1">Create Account</h1>
            <p className="text-sm text-slate-500">Join SpeedCredit to manage your loans</p>
          </div>

          <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-7">
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="flex items-center gap-2.5 px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-xl text-sm text-red-400">
                  <AlertCircle size={15} />{error}
                </div>
              )}

              {[
                { key: "fullName", label: "Full Name", type: "text", placeholder: "Jean Claude Habimana" },
                { key: "nationalId", label: "National ID", type: "text", placeholder: "1199080012345678" },
                { key: "phone", label: "Phone Number", type: "tel", placeholder: "+250 788 000 000" },
                { key: "email", label: "Email Address", type: "email", placeholder: "you@example.rw" },
                { key: "address", label: "Address", type: "text", placeholder: "KG 10 Ave, Kigali" },
              ].map(({ key, label, type, placeholder }) => (
                <div key={key}>
                  <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">{label}</label>
                  <input type={type} value={(form as Record<string, unknown>)[key] as string} onChange={set(key)} placeholder={placeholder} className="w-full bg-[#0d1626] border border-[#1e2d45] focus:border-emerald-500/50 rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors" />
                </div>
              ))}

              <div>
                <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">Password</label>
                <div className="relative">
                  <input type={showPw ? "text" : "password"} value={form.password} onChange={set("password")} placeholder="Min 8 characters" className="w-full bg-[#0d1626] border border-[#1e2d45] focus:border-emerald-500/50 rounded-xl px-4 py-2.5 pr-10 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors" />
                  <button type="button" onClick={() => setShowPw(!showPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300">
                    {showPw ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">Confirm Password</label>
                <input type="password" value={form.confirmPassword} onChange={set("confirmPassword")} placeholder="Repeat password" className="w-full bg-[#0d1626] border border-[#1e2d45] focus:border-emerald-500/50 rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors" />
              </div>

              <label className="flex items-start gap-3 cursor-pointer group">
                <input type="checkbox" checked={form.terms} onChange={set("terms")} className="mt-0.5 w-4 h-4 rounded accent-emerald-500" />
                <span className="text-xs text-slate-500 leading-relaxed">I agree to the <a href="#" className="text-emerald-400 hover:text-emerald-300">Terms of Service</a> and <a href="#" className="text-emerald-400 hover:text-emerald-300">Privacy Policy</a>.</span>
              </label>

              <button type="submit" disabled={loading} className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-white py-2.5 rounded-xl text-sm font-medium transition-all mt-2 flex items-center justify-center gap-2">
                {loading ? <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Creating account…</> : "Create Account"}
              </button>
            </form>
          </div>

          <p className="text-center text-sm text-slate-500 mt-5">
            Already have an account?{" "}
            <Link to="/login" className="text-emerald-400 hover:text-emerald-300 transition-colors font-medium">Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
