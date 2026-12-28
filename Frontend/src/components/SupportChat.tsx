import { useState } from "react"
import { Bot, MessageCircle, Send, X } from "lucide-react"
import { api } from "../services/api"

type Turn = { role: "user" | "model"; text: string }

export default function SupportChat() {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState("")
  const [turns, setTurns] = useState<Turn[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const send = async (event: React.FormEvent) => {
    event.preventDefault()
    const message = draft.trim()
    if (!message || busy) return
    const next = [...turns, { role: "user" as const, text: message }]
    setTurns(next); setDraft(""); setBusy(true); setError("")
    try {
      const result = await api.post<{ reply: string }>("/api/v1/public/chat", { message, history: turns.slice(-6) })
      setTurns([...next, { role: "model", text: result.reply }])
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Chat support is unavailable.") }
    finally { setBusy(false) }
  }

  return <div className="fixed bottom-4 right-4 z-[60]">
    {open && <section aria-label="Speed Credit support chat" className="mb-3 flex h-[min(70vh,460px)] w-[min(92vw,360px)] flex-col overflow-hidden rounded-2xl border border-[#334155] bg-[#0d1626] shadow-2xl">
      <header className="flex items-center justify-between border-b border-[#1e2d45] px-4 py-3"><div className="flex items-center gap-2 text-slate-100"><Bot size={18} className="text-emerald-400"/><span className="font-medium">Speed Credit Assistant</span></div><button aria-label="Close chat" onClick={() => setOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-white/5"><X size={18}/></button></header>
      <div aria-live="polite" className="flex-1 space-y-3 overflow-y-auto p-3"><p className="rounded-xl bg-[#111827] p-3 text-sm text-slate-300">I am Speed Credit Assistant. How can I help you today?</p>{turns.map((turn, i) => <div key={i} className={`max-w-[90%] whitespace-pre-wrap rounded-xl p-3 text-sm ${turn.role === "user" ? "ml-auto bg-emerald-500/15 text-emerald-50" : "bg-[#111827] text-slate-300"}`}>{turn.text}</div>)}{busy && <p className="text-xs text-slate-500">Thinking…</p>}{error && <p role="alert" className="text-xs text-rose-400">{error}</p>}</div>
      <form onSubmit={send} className="flex gap-2 border-t border-[#1e2d45] p-3"><input value={draft} onChange={e => setDraft(e.target.value)} maxLength={1500} placeholder="Write a question…" className="min-w-0 flex-1 rounded-lg border border-[#1e2d45] bg-[#0b1120] px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-500"/><button aria-label="Send message" disabled={busy || !draft.trim()} className="rounded-lg bg-emerald-500 px-3 text-white disabled:opacity-50"><Send size={16}/></button></form>
    </section>}
    <button onClick={() => setOpen(value => !value)} aria-expanded={open} className="ml-auto flex items-center gap-2 rounded-full bg-emerald-500 px-4 py-3 font-medium text-white shadow-lg hover:bg-emerald-400"><MessageCircle size={19}/><span className="text-sm">Help</span></button>
  </div>
}
