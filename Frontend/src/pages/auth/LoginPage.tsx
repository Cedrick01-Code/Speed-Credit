import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { Wallet, Eye, EyeOff, AlertCircle, ArrowLeft } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!email || !password) { setError("Please enter your email and password."); return; }
    setLoading(true);
    const result = await login(email, password);
    setLoading(false);
    if (result.success) {
      navigate(result.role === "ADMIN" ? "/admin/dashboard" : "/client/dashboard", { replace: true });
    } else {
      setError(result.error ?? "Login failed.");
    }
  };

  return (
    <div className="min-h-screen bg-[#0b1120] flex flex-col">
      <div className="px-6 py-5">
        <Link to="/" className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-300 text-sm transition-colors">
          <ArrowLeft size={14} />Back to Home
        </Link>
      </div>

      <div className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="text-center mb-8">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500 flex items-center justify-center mx-auto mb-4">
              <Wallet size={22} className="text-white" />
            </div>
            <h1 className="font-display text-3xl text-slate-100 mb-1">Welcome back</h1>
            <p className="text-sm text-slate-500">Sign in to your SpeedCredit account</p>
          </div>

          <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-7">
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="flex items-center gap-2.5 px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-xl text-sm text-red-400">
                  <AlertCircle size={15} />{error}
                </div>
              )}

              <div>
                <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">Email Address</label>
                <input
                  type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.rw" autoComplete="email"
                  className="w-full bg-[#0d1626] border border-[#1e2d45] focus:border-emerald-500/50 rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors"
                />
              </div>

              <div>
                <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">Password</label>
                <div className="relative">
                  <input
                    type={showPw ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••" autoComplete="current-password"
                    className="w-full bg-[#0d1626] border border-[#1e2d45] focus:border-emerald-500/50 rounded-xl px-4 py-2.5 pr-10 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors"
                  />
                  <button type="button" onClick={() => setShowPw(!showPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300">
                    {showPw ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
                <div className="flex justify-end mt-1.5">
                  <Link to="/forgot-password" className="text-xs text-emerald-500 hover:text-emerald-400 transition-colors">Forgot password?</Link>
                </div>
              </div>

              <button type="submit" disabled={loading} className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-white py-2.5 rounded-xl text-sm font-medium transition-all mt-2 flex items-center justify-center gap-2">
                {loading ? <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Signing in…</> : "Sign In"}
              </button>
            </form>
          </div>

          <p className="text-center text-sm text-slate-500 mt-5">
            Don&apos;t have an account?{" "}
            <Link to="/signup" className="text-emerald-400 hover:text-emerald-300 transition-colors font-medium">Create one</Link>
          </p>

          <div className="mt-6 p-4 bg-[#111827] border border-[#1e2d45] rounded-xl">
            <p className="text-xs text-slate-600 font-mono mb-2 uppercase tracking-wide">Demo credentials</p>
            <div className="space-y-1">
              <p className="text-xs text-slate-500"><span className="text-slate-400">Admin:</span> admin@speedcredit.rw / any password</p>
              <p className="text-xs text-slate-500"><span className="text-slate-400">Client:</span> jean.claude@example.rw / any password</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
