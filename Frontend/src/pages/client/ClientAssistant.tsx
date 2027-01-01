import { useState } from "react"
import { Bot, Send, Sparkles, UserRound } from "lucide-react"
import { api } from "../../services/api"

type Turn = { role: "user" | "model"; text: string }

const suggestions = [
  "How do I apply for a loan?",
  "How do partial repayments work?",
  "Where can I submit payment evidence?",
  "How do I check my repayment schedule?",
  "How many days do I have left to repay my loan?",
  "What should I pay next and when?",
]

export default function ClientAssistant() {
  const [draft, setDraft] = useState("")
  const [turns, setTurns] = useState<Turn[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const send = async (value = draft) => {
    const message = value.trim()
    if (!message || busy) return
    const next = [...turns, { role: "user" as const, text: message }]
    setTurns(next)
    setDraft("")
    setBusy(true)
    setError("")
    try {
      const result = await api.post<{ reply: string }>("/api/v1/public/chat", {
        message,
        history: turns.slice(-8),
      })
      setTurns([...next, { role: "model", text: result.reply }])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The assistant is temporarily unavailable. Please try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto flex min-h-[calc(100dvh-9rem)] max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#1e2d45] bg-[#111827]">
      <header className="flex items-center gap-3 border-b border-[#1e2d45] px-4 py-4 sm:px-6">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400"><Bot size={21} /></div>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-lg text-slate-100">Speed Credit Assistant</h1>
          <p className="text-xs text-slate-500">Your loan balance, remaining time and repayment plan</p>
        </div>
        <span className="flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-[10px] text-emerald-300"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Ready</span>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6" aria-live="polite">
        {turns.length === 0 ? (
          <div className="mx-auto flex max-w-xl flex-col items-center py-8 text-center sm:py-12">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-400"><Sparkles size={25} /></div>
            <h2 className="text-xl font-semibold text-slate-100">How can I help?</h2>
            <p className="mt-2 max-w-md text-sm leading-6 text-slate-400">I can check your own loan schedule, calculate days remaining, identify the next installment and help you plan payments.</p>
            <div className="mt-6 grid w-full gap-2 sm:grid-cols-2">
              {suggestions.map((suggestion) => (
                <button key={suggestion} type="button" onClick={() => void send(suggestion)} className="rounded-xl border border-[#26364e] bg-[#0d1626] px-3 py-3 text-left text-sm text-slate-300 transition hover:border-emerald-500/40 hover:text-white">{suggestion}</button>
              ))}
            </div>
          </div>
        ) : turns.map((turn, index) => (
          <div key={index} className={`flex items-start gap-2.5 ${turn.role === "user" ? "justify-end" : "justify-start"}`}>
            {turn.role === "model" && <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400"><Bot size={16} /></div>}
            <p className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-6 ${turn.role === "user" ? "bg-emerald-500/15 text-emerald-50" : "border border-[#26364e] bg-[#0d1626] text-slate-300"}`}>{turn.text}</p>
            {turn.role === "user" && <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-700 text-slate-200"><UserRound size={15} /></div>}
          </div>
        ))}
        {busy && <div className="flex items-center gap-2 text-xs text-slate-500"><span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" /> Assistant is thinking…</div>}
        {error && <p role="alert" className="rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-300">{error}</p>}
      </div>

      <form onSubmit={(event) => { event.preventDefault(); void send() }} className="flex gap-2 border-t border-[#1e2d45] bg-[#0d1626] p-3 sm:p-4">
        <input value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={1500} placeholder="Ask about your loan or repayment plan…" aria-label="Your message" className="min-w-0 flex-1 rounded-xl border border-[#26364e] bg-[#0b1120] px-4 py-3 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-emerald-500" />
        <button type="submit" disabled={busy || !draft.trim()} aria-label="Send message" className="flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-white transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"><Send size={16} /><span className="hidden sm:inline">Send</span></button>
      </form>
      <p className="px-4 pb-3 text-[10px] text-slate-600 sm:px-6">Do not share your password or one-time verification codes. The assistant cannot approve loans or change account records.</p>
    </section>
  )
}
