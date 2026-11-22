import { useState } from "react"
import { Link } from "react-router"
import {
  Wallet,
  Menu,
  X,
  ChevronRight,
  Shield,
  Eye,
  Clock,
  Users,
  BarChart3,
  Phone,
  Mail,
  MapPin,
  CheckCircle,
  ArrowRight,
  Lock,
  TrendingUp,
  AlertCircle,
} from "lucide-react"
import { API_BASE_URL, ApiError, publicApi } from "../../services/api"

const steps = [
  {
    n: "01",
    title: "Create an Account",
    desc: "Register with your personal details and national ID to begin.",
  },
  {
    n: "02",
    title: "Submit Your Information",
    desc: "Complete your profile and provide required documentation.",
  },
  {
    n: "03",
    title: "Loan Review",
    desc: "Our team reviews your application carefully and thoroughly.",
  },
  {
    n: "04",
    title: "Loan Approval",
    desc: "Receive a decision based on your application and credit assessment.",
  },
  {
    n: "05",
    title: "Receive Loan",
    desc: "Approved funds are disbursed directly to your account.",
  },
  {
    n: "06",
    title: "Scheduled Repayments",
    desc: "Make repayments according to your agreed schedule.",
  },
]

const services = [
  {
    icon: Users,
    title: "Personal Loans",
    desc: "Flexible personal financing for your individual needs and goals.",
  },
  {
    icon: TrendingUp,
    title: "Business Loans",
    desc: "Capital solutions to help your business grow and expand.",
  },
  {
    icon: Clock,
    title: "Short-Term Loans",
    desc: "Quick access to funds for immediate, time-sensitive requirements.",
  },
  {
    icon: BarChart3,
    title: "Flexible Repayment",
    desc: "Choose repayment schedules that match your financial capacity.",
  },
]

const transparency = [
  "Exact loan amount and disbursement details",
  "Interest rate and calculation method",
  "Complete repayment schedule with due dates",
  "Payment history and receipt records",
  "Penalty rules and accrued penalties",
  "Outstanding balance breakdown",
  "Overdue status and days past due",
]

const security = [
  {
    icon: Lock,
    title: "Secure Authentication",
    desc: "JWT-based authentication with secure token management.",
  },
  {
    icon: Shield,
    title: "Protected Accounts",
    desc: "Role-based access ensures clients only see their own data.",
  },
  {
    icon: Eye,
    title: "Encrypted Credentials",
    desc: "Passwords are hashed using industry-standard algorithms.",
  },
  {
    icon: CheckCircle,
    title: "Audit Logging",
    desc: "All administrative actions are recorded for accountability.",
  },
]

export default function HomePage() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [contact, setContact] = useState({
    name: "",
    email: "",
    phone: "",
    message: "",
  })
  const [sending, setSending] = useState(false)
  const [contactError, setContactError] = useState<string | null>(null)
  const [receivedId, setReceivedId] = useState<string | null>(null)

  const setContactField =
    (key: keyof typeof contact) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setContact((c) => ({ ...c, [key]: e.target.value }))
      setReceivedId(null)
    }

  /** POST /api/v1/public/contact — the message only counts once the server answers. */
  const submitContact = async (e: React.FormEvent) => {
    e.preventDefault()
    setContactError(null)
    setReceivedId(null)

    const name = contact.name.trim()
    const email = contact.email.trim()
    const phone = contact.phone.trim()
    const message = contact.message.trim()

    if (name.length < 2) {
      setContactError("Name is required.")
      return
    }
    if (!email.includes("@")) {
      setContactError("A valid email is required.")
      return
    }
    if (message.length < 5) {
      setContactError("Please write a message.")
      return
    }

    setSending(true)
    try {
      const result = await publicApi.post<{ received: boolean; id: string }>(
        "/api/v1/public/contact",
        {
          name,
          email,
          message,
          ...(phone ? { phone } : {}),
        },
      )
      setReceivedId(result.id)
      setContact({ name: "", email: "", phone: "", message: "" })
    } catch (error) {
      setContactError(
        error instanceof ApiError
          ? error.message
          : /failed to fetch|networkerror|load failed|err_/i.test(
                error instanceof Error ? error.message : "",
              )
            ? `Cannot reach the Speed Credit API at ${API_BASE_URL}. Please try again once it is running.`
            : "Your message could not be sent.",
      )
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#0b1120] text-slate-200">
      {/* Navbar */}
      <nav className="sticky top-0 z-40 bg-[#0b1120]/90 backdrop-blur-md border-b border-[#1e2d45]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-500 flex items-center justify-center">
              <Wallet size={16} className="text-white" />
            </div>
            <span className="font-display text-xl text-slate-100">
              SpeedCredit
            </span>
          </Link>

          <div className="hidden md:flex items-center gap-6 text-sm">
            {[
              "Home",
              "Loan origination workflow",
              "Loan Services",
              "About",
              "Contact",
            ].map((item) => (
              <a
                key={item}
                href={`#${item.toLowerCase().replace(/\s+/g, "-")}`}
                className="text-slate-400 hover:text-slate-100 transition-colors"
              >
                {item}
              </a>
            ))}
          </div>

          <div className="hidden md:flex items-center gap-3">
            <Link
              to="/login"
              className="text-sm text-slate-400 hover:text-slate-100 transition-colors px-4 py-2"
            >
              Login
            </Link>
            <Link
              to="/signup"
              className="text-sm bg-emerald-500 hover:bg-emerald-400 text-white px-4 py-2 rounded-lg transition-colors font-medium"
            >
              Get Started
            </Link>
          </div>

          <button
            onClick={() => setMenuOpen(!menuOpen)}
            className="md:hidden p-2 text-slate-400"
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        {menuOpen && (
          <div className="md:hidden border-t border-[#1e2d45] bg-[#0d1626] px-6 py-4 space-y-3">
            {[
              "Home",
              "Loan origination workflow",
              "Loan Services",
              "About",
              "Contact",
            ].map((item) => (
              <a
                key={item}
                href={`#${item.toLowerCase().replace(/\s+/g, "-")}`}
                onClick={() => setMenuOpen(false)}
                className="block text-sm text-slate-400 hover:text-slate-100 py-1"
              >
                {item}
              </a>
            ))}
            <div className="flex gap-3 pt-2">
              <Link
                to="/login"
                className="flex-1 text-center text-sm border border-[#1e2d45] text-slate-300 px-4 py-2 rounded-lg"
              >
                Login
              </Link>
              <Link
                to="/signup"
                className="flex-1 text-center text-sm bg-emerald-500 text-white px-4 py-2 rounded-lg font-medium"
              >
                Get Started
              </Link>
            </div>
          </div>
        )}
      </nav>

      {/* Hero */}
      <section id="home" className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-emerald-950/30 via-transparent to-indigo-950/20 pointer-events-none" />
        <div className="absolute top-0 right-0 w-96 h-96 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none" />
        <div className="max-w-6xl mx-auto px-6 py-20 md:py-32">
          <div className="grid md:grid-cols-2 gap-12 items-center">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-emerald-400 text-xs font-medium mb-6">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Transparent Loan Management
              </div>
              <h1 className="font-display text-4xl md:text-5xl lg:text-6xl text-slate-100 leading-tight mb-6">
                Simple, Transparent
                <br />
                <span className="text-emerald-400">Loan Management</span>
              </h1>
              <p className="text-slate-400 text-lg leading-relaxed mb-8 max-w-lg">
                Manage your loans, repayments, interest and balances from one
                secure platform. Full visibility, no surprises.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link
                  to="/signup"
                  className="inline-flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-white px-6 py-3 rounded-xl font-medium transition-all hover:shadow-lg hover:shadow-emerald-500/20"
                >
                  Apply for a Loan <ArrowRight size={16} />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 border border-[#1e2d45] hover:border-slate-500 text-slate-300 px-6 py-3 rounded-xl font-medium transition-colors"
                >
                  Login to Portal
                </Link>
              </div>
              <p className="text-xs text-slate-600 mt-4">
                No guaranteed approval — all applications are assessed fairly.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* The loan origination process */}
      <section
        id="loan-origination-process"
        className="py-20 border-t border-[#1e2d45]"
      >
        <div className="max-w-6xl mx-auto px-6">
          <Link to="/loan-process">
            <div className="text-center mb-14">
              <h2 className="font-display text-3xl md:text-4xl text-slate-100 mb-3">
                The loan origination process
              </h2>
              <p className="text-slate-500 max-w-md mx-auto">
                A straightforward process from application to completion.
              </p>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {steps.map(({ n, title, desc }) => (
                <div
                  key={n}
                  className="bg-[#111827] border border-[#1e2d45] rounded-xl p-6 hover:border-emerald-500/30 transition-colors group"
                >
                  <div className="text-3xl font-bold text-emerald-500/30 font-display mb-4 group-hover:text-emerald-500/50 transition-colors">
                    {n}
                  </div>
                  <h3 className="text-slate-100 font-semibold mb-2">{title}</h3>
                  <p className="text-sm text-slate-500 leading-relaxed">
                    {desc}
                  </p>
                </div>
              ))}
            </div>
          </Link>
        </div>
      </section>

      {/* Loan Services */}
      <section
        id="loan-services"
        className="py-20 border-t border-[#1e2d45] bg-[#0d1626]"
      >
        <div className="max-w-6xl mx-auto px-6">
          <div className="text-center mb-14">
            <h2 className="font-display text-3xl md:text-4xl text-slate-100 mb-3">
              Loan Services
            </h2>
            <p className="text-slate-500 max-w-md mx-auto">
              Financing options designed for different needs. All terms are
              disclosed before signing.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 gap-5">
            {services.map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="bg-[#111827] border border-[#1e2d45] rounded-xl p-6 flex gap-5 hover:border-slate-600 transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center flex-shrink-0">
                  <Icon size={18} className="text-emerald-400" />
                </div>
                <div>
                  <h3 className="text-slate-100 font-semibold mb-1.5">
                    {title}
                  </h3>
                  <p className="text-sm text-slate-500 leading-relaxed">
                    {desc}
                  </p>
                  <p className="text-xs text-slate-600 mt-2 italic">
                    Rates and terms set by administrator — contact us for
                    current offerings.
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Transparency */}
      <section className="py-20 border-t border-[#1e2d45]">
        <div className="max-w-6xl mx-auto px-6">
          <div className="grid md:grid-cols-1 gap-12 items-center">
            <div>
              <h2 className="font-display text-3xl md:text-4xl text-slate-100 mb-4">
                Full Transparency,
                <br />
                No Hidden Surprises
              </h2>
              <p className="text-slate-400 mb-8">
                Every client has access to a complete, real-time view of their
                loan information.
              </p>
              <ul className="space-y-3">
                {transparency.map((item) => (
                  <li
                    key={item}
                    className="flex items-center gap-3 text-sm text-slate-300"
                  >
                    <CheckCircle
                      size={15}
                      className="text-emerald-400 flex-shrink-0"
                    />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Security */}
      <section className="py-20 border-t border-[#1e2d45] bg-[#0d1626]">
        <div className="max-w-6xl mx-auto px-6">
          <div className="text-center mb-14">
            <h2 className="font-display text-3xl md:text-4xl text-slate-100 mb-3">
              Security You Can Trust
            </h2>
            <p className="text-slate-500 max-w-md mx-auto">
              Your data is protected with multiple layers of security.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {security.map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="bg-[#111827] border border-[#1e2d45] rounded-xl p-5 text-center hover:border-indigo-500/30 transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center mx-auto mb-4">
                  <Icon size={18} className="text-indigo-400" />
                </div>
                <h3 className="text-slate-100 font-semibold text-sm mb-2">
                  {title}
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Contact */}
      <section id="contact" className="py-20 border-t border-[#1e2d45]">
        <div className="max-w-6xl mx-auto px-6">
          <div className="grid md:grid-cols-2 gap-12">
            <div>
              <h2 className="font-display text-3xl md:text-4xl text-slate-100 mb-4">
                Get in Touch
              </h2>
              <p className="text-slate-400 mb-8">
                Have questions about your loan or the application process? Reach
                out to us.
              </p>
              <div className="space-y-4">
                {[
                  {
                    icon: Phone,
                    label: "+250 788 000 001",
                    sub: "Mon–Fri, 8am–6pm",
                  },
                  {
                    icon: Mail,
                    label: "info@speedcredit.rw",
                    sub: "Response within 24 hours",
                  },
                  {
                    icon: MapPin,
                    label: "KG 10 Ave, Kigali, Rwanda",
                    sub: "Business hours: Mon–Sat 8am–5pm",
                  },
                ].map(({ icon: Icon, label, sub }) => (
                  <div key={label} className="flex items-start gap-4">
                    <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center flex-shrink-0 mt-0.5">
                      <Icon size={16} className="text-emerald-400" />
                    </div>
                    <div>
                      <p className="text-slate-200 text-sm font-medium">
                        {label}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">{sub}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
              <h3 className="text-slate-200 font-semibold mb-5">
                Send a Message
              </h3>
              <form onSubmit={submitContact} className="space-y-4">
                {contactError && (
                  <div className="flex items-start gap-2.5 px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-xl text-sm text-red-400">
                    <AlertCircle size={15} className="mt-0.5 flex-shrink-0" />
                    {contactError}
                  </div>
                )}
                {receivedId && (
                  <div className="flex items-start gap-2.5 px-4 py-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-sm text-emerald-300">
                    <CheckCircle size={15} className="mt-0.5 flex-shrink-0" />
                    <span>
                      Message received. Our loan team has it in their inbox —
                      reference{" "}
                      <span className="font-mono text-xs">
                        {receivedId.slice(-8).toUpperCase()}
                      </span>
                      .
                    </span>
                  </div>
                )}
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">
                      Full Name
                    </label>
                    <input
                      type="text"
                      value={contact.name}
                      onChange={setContactField("name")}
                      placeholder="Enter your full name"
                      autoComplete="name"
                      className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-lg px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-emerald-500/50 transition-colors"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={contact.email}
                      onChange={setContactField("email")}
                      placeholder="you@example.rw"
                      autoComplete="email"
                      className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-lg px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-emerald-500/50 transition-colors"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">
                    Phone Number (optional)
                  </label>
                  <input
                    type="tel"
                    value={contact.phone}
                    onChange={setContactField("phone")}
                    placeholder="+250788000000"
                    autoComplete="tel"
                    className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-lg px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-emerald-500/50 transition-colors"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">
                    Message
                  </label>
                  <textarea
                    rows={4}
                    value={contact.message}
                    onChange={setContactField("message")}
                    placeholder="How can we help?"
                    className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-lg px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-emerald-500/50 transition-colors resize-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={sending}
                  className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-white py-2.5 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2"
                >
                  {sending ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      Sending…
                    </>
                  ) : (
                    "Send Message"
                  )}
                </button>
                <p className="text-[11px] text-slate-600">
                  Messages are rate limited per address.
                </p>
              </form>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[#1e2d45] bg-[#0d1626]">
        <div className="max-w-6xl mx-auto px-6 py-12">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-8 mb-10">
            <div>
              <div className="flex items-center gap-2 mb-4">
                <div className="w-7 h-7 rounded-lg bg-emerald-500 flex items-center justify-center">
                  <Wallet size={13} className="text-white" />
                </div>
                <span className="font-display text-lg text-slate-100">
                  SpeedCredit
                </span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Simple, transparent loan management for individuals and
                businesses in Rwanda.
              </p>
            </div>
            {[
              {
                title: "Services",
                links: [
                  "Personal Loans",
                  "Business Loans",
                  "Short-Term Loans",
                  "Repayment Plans",
                ],
              },
              {
                title: "Help",
                links: ["How It Works", "FAQs", "Contact Us", "Privacy Policy"],
              },
              {
                title: "Account",
                links: ["Login", "Register", "Client Portal", "Admin Portal"],
              },
            ].map(({ title, links }) => (
              <div key={title}>
                <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-4">
                  {title}
                </h4>
                <ul className="space-y-2.5">
                  {links.map((l) => (
                    <li key={l}>
                      <Link
                        to={
                          l === "Login"
                            ? "/login"
                            : l === "Register"
                              ? "/signup"
                              : "#"
                        }
                        className="text-xs text-slate-500 hover:text-slate-300 transition-colors"
                      >
                        {l}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="border-t border-[#1e2d45] pt-6 flex flex-col sm:flex-row justify-between items-center gap-4">
            <p className="text-xs text-slate-600">
              © 2026 SpeedCredit. All rights reserved.
            </p>
            <div className="flex gap-6 text-xs text-slate-600">
              <a href="#" className="hover:text-slate-400">
                Privacy Policy
              </a>
              <a href="#" className="hover:text-slate-400">
                Terms of Service
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}
