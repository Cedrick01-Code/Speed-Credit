import { useEffect, useRef, useState } from "react"
import { Link } from "react-router"
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  CheckCircle,
  Clock,
  Mail,
  MapPin,
  Menu,
  Phone,
  TrendingUp,
  Users,
  Wallet,
  X,
} from "lucide-react"
import SupportChat from "../../components/SupportChat"
import { API_BASE_URL, ApiError, publicApi } from "../../services/api"

const services = [
  {
    icon: Users,
    title: "Personal Loans",
    desc: "Flexible personal financing for individual needs and goals.",
  },
  {
    icon: TrendingUp,
    title: "Business Loans",
    desc: "Capital solutions designed to help businesses grow.",
  },
  {
    icon: Clock,
    title: "Short-Term Loans",
    desc: "Financing for immediate, time-sensitive requirements.",
  },
  {
    icon: BarChart3,
    title: "Flexible Repayment",
    desc: "Repayment schedules are agreed with you before a loan is issued.",
  },
]

type LandingPanel = "services" | "contact" | null

export default function HomePage() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [panel, setPanel] = useState<LandingPanel>(null)
  const [contact, setContact] = useState({ name: "", email: "", phone: "", message: "" })
  const [numberSaved, setNumberSaved] = useState(false)\n  const [numberSaved, setNumberSaved] = useState(false)
  const [sending, setSending] = useState(false)
  const [contactError, setContactError] = useState<string | null>(null)
  const [receivedId, setReceivedId] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (panel && !dialog.open) dialog.showModal()
    if (!panel && dialog.open) dialog.close()
  }, [panel])

  const openPanel = (next: Exclude<LandingPanel, null>) => {
    setMenuOpen(false)
    setPanel(next)
  }

  const setContactField =
    (key: keyof typeof contact) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setContact((current) => ({ ...current, [key]: event.target.value }))
      setReceivedId(null)
    }

  const saveWhatsAppNumber = () => {\n    const phone = contact.phone.trim()\n    if (!/^\\+?[0-9 ()-]{8,20}$/.test(phone)) { setContactError("Enter a valid WhatsApp number with country code, then save it."); return }\n    localStorage.setItem("speed-credit-whatsapp-number", phone)\n    setNumberSaved(true)\n    setContactError(null)\n  }\n\n  useEffect(() => {\n    const saved = localStorage.getItem("speed-credit-whatsapp-number")\n    if (saved) setContact((current) => ({ ...current, phone: saved }))\n  }, [])\n\n  const saveWhatsAppNumber = () => {
    const phone = contact.phone.trim()
    if (!/^\\+?[0-9 ()-]{8,20}$/.test(phone)) {
      setContactError("Enter a valid WhatsApp number with country code, then save it.")
      return
    }
    localStorage.setItem("speed-credit-whatsapp-number", phone)
    setNumberSaved(true)
    setContactError(null)
  }

  useEffect(() => {
    const saved = localStorage.getItem("speed-credit-whatsapp-number")
    if (saved) setContact((current) => ({ ...current, phone: saved }))
  }, [])

  const submitContact = async (event: React.FormEvent) => {
    event.preventDefault()
    setContactError(null)
    setReceivedId(null)

    const name = contact.name.trim()
    const email = contact.email.trim()
    const phone = contact.phone.trim()
    const message = contact.message.trim()

    if (name.length < 2) return setContactError("Enter your name (at least 2 characters).")
    if (!email.includes("@")) return setContactError("Enter a valid email address.")
    if (!/^\\+?[0-9 ()-]{8,20}$/.test(phone)) return setContactError("Enter your WhatsApp number with country code.")
    if (message.length < 5) return setContactError("Write a message of at least 5 characters.")

    const whatsappWindow = window.open("about:blank", "_blank")
    setSending(true)
    try {
      const result = await publicApi.post<{ received: boolean; id: string }>(
        "/api/v1/public/contact",
        { name, email, message, ...(phone ? { phone } : {}) },
      )
      setReceivedId(result.id)
      localStorage.setItem("speed-credit-whatsapp-number", phone)
      const text = encodeURIComponent(`Speed Credit feedback
Name: ${name}
Email: ${email}
WhatsApp: ${phone}
Message: ${message}
Reference: ${result.id}`)
      if (whatsappWindow) whatsappWindow.location.href = `https://wa.me/250780129985?text=${text}`
      setContact({ name: "", email: "", phone, message: "" })
      setNumberSaved(true)
    } catch (error) {
      whatsappWindow?.close()
      setContactError(
        error instanceof ApiError
          ? error.message
          : /failed to fetch|networkerror|load failed|err_/i.test(error instanceof Error ? error.message : "")
            ? `Cannot reach the Speed Credit API at ${API_BASE_URL}. Please try again once it is running.`
            : "Your message could not be sent.",
      )
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="landing-page min-h-screen overflow-x-hidden bg-[#0b1120] text-slate-200">
      <nav aria-label="Main navigation" className="sticky top-0 z-40 border-b border-[#1e2d45] bg-[#0b1120]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex min-h-11 items-center gap-2 rounded-lg" aria-label="SpeedCredit home">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500">
              <Wallet size={16} className="text-white" />
            </span>
            <span className="font-display text-xl text-slate-100">SpeedCredit</span>
          </Link>

          <div className="hidden items-center gap-5 text-sm md:flex">
            <a href="#home" aria-current="page" className="rounded px-2 py-2 text-slate-100 underline decoration-emerald-400 decoration-2 underline-offset-4">Home</a>
            <button type="button" onClick={() => openPanel("services")} className="min-h-11 rounded px-2 text-slate-300 hover:text-white">Loan Services</button>
            <button type="button" onClick={() => openPanel("contact")} className="min-h-11 rounded px-2 text-slate-300 hover:text-white">Contact</button>
            <Link to="/guide" className="min-h-11 rounded px-2 py-3 text-slate-300 hover:text-white">Docs</Link>
          </div>

          <div className="hidden items-center gap-3 md:flex">
            <Link to="/login" className="flex min-h-11 items-center rounded-lg px-4 text-sm text-slate-300 hover:text-white">Login</Link>
            <Link to="/signup" className="flex min-h-11 items-center rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-white hover:bg-emerald-400">Register</Link>
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10 md:hidden"
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        <div
          id="mobile-navigation"
          hidden={!menuOpen}
          className={`${menuOpen ? "mobile-nav-panel" : ""} space-y-2 border-t border-[#1e2d45] bg-[#0d1626] px-4 py-4 md:hidden`}
        >
          <a href="#home" aria-current="page" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center rounded px-2 text-base text-slate-100 underline decoration-emerald-400 decoration-2 underline-offset-4">Home</a>
          <button type="button" onClick={() => openPanel("services")} className="flex min-h-11 w-full items-center rounded px-2 text-left text-base text-slate-300 hover:bg-white/5 hover:text-white">Loan Services</button>
          <button type="button" onClick={() => openPanel("contact")} className="flex min-h-11 w-full items-center rounded px-2 text-left text-base text-slate-300 hover:bg-white/5 hover:text-white">Contact</button>
          <Link to="/guide" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center rounded px-2 text-base text-slate-300 hover:bg-white/5 hover:text-white">Docs</Link>
          <div className="flex gap-3 pt-2">
            <Link to="/login" onClick={() => setMenuOpen(false)} className="flex min-h-11 flex-1 items-center justify-center rounded-lg border border-[#1e2d45] px-4 text-sm text-slate-200 hover:border-slate-400">Login</Link>
            <Link to="/signup" onClick={() => setMenuOpen(false)} className="flex min-h-11 flex-1 items-center justify-center rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-white hover:bg-emerald-400">Register</Link>
          </div>
        </div>
      </nav>

      <main id="home" className="flex min-h-[calc(100svh-4rem)] items-center justify-center px-4 py-12 sm:px-6 sm:py-16">
        <section aria-labelledby="hero-title" className="mx-auto w-full max-w-4xl text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300 sm:mb-8 sm:text-sm">
            <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
            Transparent Loan Management
          </div>
          <h1 id="hero-title" className="mb-5 font-display text-4xl leading-tight text-slate-100 sm:mb-6 sm:text-5xl lg:text-6xl">
            Simple, Transparent<br />
            <span className="text-emerald-400">Loan Management</span>
          </h1>
          <p className="mx-auto mb-8 max-w-2xl text-base leading-relaxed text-slate-300 sm:mb-10 sm:text-lg">
            Manage your loans, repayments, interest and balances from one secure platform. Full visibility, no surprises.
          </p>
          <div className="mx-auto flex w-full max-w-lg flex-col justify-center gap-3 sm:flex-row">
            <Link to="/signup" className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 font-semibold text-white hover:bg-emerald-400 hover:shadow-lg hover:shadow-emerald-500/20">
              Apply for a Loan <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link to="/login" className="flex min-h-12 items-center justify-center rounded-xl border border-[#334155] px-6 py-3 font-semibold text-slate-100 hover:border-slate-300 hover:bg-white/5">
              Login to Portal
            </Link>
          </div>
          <p className="mt-5 text-sm text-slate-400">No guaranteed approval — all applications are assessed fairly.</p>
        </section>
      </main>

      <dialog
        ref={dialogRef}
        onClose={() => setPanel(null)}
        aria-labelledby="landing-dialog-title"
        className="landing-dialog fixed inset-0 m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-[#334155] bg-[#111827] p-0 text-slate-200 shadow-2xl backdrop:bg-black/75"
      >
        <div className="flex items-center justify-between gap-4 border-b border-[#1e2d45] px-5 py-4 sm:px-6">
          <h2 id="landing-dialog-title" className="font-display text-2xl text-white">
            {panel === "services" ? "Loan Services" : "Contact SpeedCredit"}
          </h2>
          <button type="button" onClick={() => dialogRef.current?.close()} aria-label="Close dialog" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10 hover:text-white">
            <X size={20} />
          </button>
        </div>

        {panel === "services" && (
          <div className="grid gap-3 p-5 sm:grid-cols-2 sm:p-6">
            {services.map(({ icon: Icon, title, desc }) => (
              <article key={title} className="rounded-xl border border-[#26364e] bg-[#0d1626] p-4 transition-transform hover:-translate-y-0.5">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-300">
                  <Icon size={18} aria-hidden="true" />
                </div>
                <h3 className="mb-1 font-semibold text-white">{title}</h3>
                <p className="text-sm leading-relaxed text-slate-300">{desc}</p>
                <p className="mt-3 text-xs text-slate-400">Rates and terms are confirmed by the loan team before you accept an offer.</p>
              </article>
            ))}
            <p className="text-sm text-slate-300 sm:col-span-2">Ready to get started? Create an account to submit an application.</p>
            <Link to="/signup" onClick={() => dialogRef.current?.close()} className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 font-semibold text-white hover:bg-emerald-400 sm:col-span-2">
              Apply for a Loan <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        )}

        {panel === "contact" && (
          <div className="grid gap-6 p-5 sm:p-6">
            <div className="grid gap-3 sm:grid-cols-3">
              <a href="tel:+250788000001" className="rounded-lg border border-[#26364e] bg-[#0d1626] p-3 text-sm hover:border-emerald-400">
                <span className="mb-2 flex items-center gap-2 text-white"><Phone size={15} aria-hidden="true" /> Call</span>
                <span className="text-slate-300">+250 788 000 001</span>
              </a>
              <a href="mailto:info@speedcredit.rw" className="rounded-lg border border-[#26364e] bg-[#0d1626] p-3 text-sm hover:border-emerald-400">
                <span className="mb-2 flex items-center gap-2 text-white"><Mail size={15} aria-hidden="true" /> Email</span>
                <span className="break-all text-slate-300">info@speedcredit.rw</span>
              </a>
              <a href="https://maps.google.com/?q=KG+10+Ave,+Kigali,+Rwanda" target="_blank" rel="noreferrer" className="rounded-lg border border-[#26364e] bg-[#0d1626] p-3 text-sm hover:border-emerald-400">
                <span className="mb-2 flex items-center gap-2 text-white"><MapPin size={15} aria-hidden="true" /> Visit</span>
                <span className="text-slate-300">KG 10 Ave, Kigali</span>
              </a>
            </div>

            <form onSubmit={submitContact} className="space-y-4">
              <h3 className="font-semibold text-white">Send a message</h3>
              {contactError && <div role="alert" aria-live="assertive" className="flex items-start gap-2.5 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200"><AlertCircle size={16} className="mt-0.5 shrink-0" />{contactError}</div>}
              {receivedId && <div role="status" aria-live="polite" className="flex items-start gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100"><CheckCircle size={16} className="mt-0.5 shrink-0" /><span>Message received. Reference <span className="font-mono">{receivedId.slice(-8).toUpperCase()}</span>.</span></div>}
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <label className="block text-xs font-medium uppercase tracking-wider text-slate-300" htmlFor="contact-name">Full Name
                  <input id="contact-name" required autoComplete="name" value={contact.name} onChange={setContactField("name")} placeholder="Enter your full name" className="mt-1.5 min-h-11 w-full min-w-0 rounded-lg border border-[#334155] bg-[#0d1626] px-3 py-2 text-base normal-case tracking-normal text-slate-100 placeholder-slate-400 sm:text-sm" />
                </label>
                <label className="block text-xs font-medium uppercase tracking-wider text-slate-300" htmlFor="contact-email">Email Address
                  <input id="contact-email" type="email" required autoComplete="email" value={contact.email} onChange={setContactField("email")} placeholder="you@example.rw" className="mt-1.5 min-h-11 w-full min-w-0 rounded-lg border border-[#334155] bg-[#0d1626] px-3 py-2 text-base normal-case tracking-normal text-slate-100 placeholder-slate-400 sm:text-sm" />
                </label>
              </div>
              <label className="block text-xs font-medium uppercase tracking-wider text-slate-300" htmlFor="contact-phone">Your WhatsApp Number
                <input id="contact-phone" type="tel" autoComplete="tel" value={contact.phone} onChange={setContactField("phone")} placeholder="+2507XXXXXXXX" className="mt-1.5 min-h-11 w-full min-w-0 rounded-lg border border-[#334155] bg-[#0d1626] px-3 py-2 text-base normal-case tracking-normal text-slate-100 placeholder-slate-400 sm:text-sm" />
              </label>
              <button type="button" onClick={saveWhatsAppNumber} className="min-h-10 rounded-lg border border-emerald-500/40 px-3 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/10">Save WhatsApp number</button>
              {numberSaved && <p className="text-xs text-emerald-400">Number saved on this device and will be reused until you change it.</p>}
              <label className="block text-xs font-medium uppercase tracking-wider text-slate-300" htmlFor="contact-message">Message
                <textarea id="contact-message" required minLength={5} rows={4} value={contact.message} onChange={setContactField("message")} placeholder="How can we help?" className="mt-1.5 w-full min-w-0 resize-y rounded-lg border border-[#334155] bg-[#0d1626] px-3 py-3 text-base normal-case tracking-normal text-slate-100 placeholder-slate-400 sm:text-sm" />
              </label>
              <button type="submit" disabled={sending} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 font-semibold text-white hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60">
                {sending ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />Sending…</> : "Send Message"}
              </button>
              <p className="text-xs text-slate-400">Your message is saved in Speed Credit and opened in WhatsApp with the support number pre-filled. Review and send it in WhatsApp.</p>
            </form>
          </div>
        )}
      </dialog>
      <SupportChat />
    </div>
  )
}
