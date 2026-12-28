import { useEffect, useMemo, useState } from "react"
import { useAction, useApiData } from "../../hooks/useApi"
import { api } from "../../services/api"
import { ToastContainer, type ToastType } from "../../components/ui/Toast"
import { Mail, MessageCircle, RefreshCw, Send, UserRound, Trash2, Search } from "lucide-react"

type Reply = {
  id: string
  actorId: string
  channel: "EMAIL" | "WHATSAPP"
  body: string
  status: "QUEUED" | "SENT" | "DELIVERED" | "READ" | "FAILED" | "SKIPPED"
  provider?: string | null
  deliveryError?: string | null
  sentAt?: string | null
  accepted?: boolean
  createdAt: string
}

type ClientMessage = {
  id: string
  name: string
  email: string | null
  phone: string | null
  subject: string | null
  message: string
  read: boolean
  createdAt: string
  replies: Reply[]
}

function stamp(value: string) {
  return new Date(value).toLocaleString("en-RW", { dateStyle: "medium", timeStyle: "short" })
}

export default function AdminMessages() {
  const feed = useApiData<ClientMessage[]>("/api/v1/admin/messages")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [channel, setChannel] = useState<"EMAIL" | "WHATSAPP">("EMAIL")
  const [draft, setDraft] = useState("")
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState("")
  const [toasts, setToasts] = useState<Array<{ id: string; message: string; type: ToastType }>>([])
  const messages = useMemo(() => feed.data ?? [], [feed.data])
  const filteredMessages = useMemo(() => messages.filter(message => `${message.name} ${message.email ?? ""} ${message.phone ?? ""} ${message.subject ?? ""} ${message.message}`.toLowerCase().includes(search.toLowerCase())), [messages, search])
  const selected = messages.find((message) => message.id === selectedId) ?? null
  const push = (message: string, type: ToastType = "success") =>
    setToasts((items) => [...items, { id: crypto.randomUUID(), message, type }])

  useEffect(() => {
    if (!selectedId && messages.length) setSelectedId(messages[0].id)
    if (selectedId && !messages.some((message) => message.id === selectedId)) setSelectedId(messages[0]?.id ?? null)
  }, [messages, selectedId])

  useEffect(() => {
    if (!selected) return
    setChannel(selected.email ? "EMAIL" : "WHATSAPP")
    setDraft("")
    if (!selected.read) {
      void api.post(`/api/v1/admin/messages/${selected.id}/read`).then(() => void feed.reload())
    }
  }, [selected?.id])

  const reply = useAction<{ id: string; channel: "EMAIL" | "WHATSAPP"; body: string }, Reply>(
    ({ id, ...body }) => api.post<Reply>(`/api/v1/admin/messages/${id}/replies`, body),
    (result) => {
      setDraft("")
      push(result.accepted ? (result.channel === "WHATSAPP" ? "WhatsApp accepted the reply; delivery status will update when confirmed." : "Reply sent via email.") : `Reply was not sent: ${result.deliveryError ?? result.status}.`, result.accepted ? "success" : "error")
      void feed.reload()
    },
  )

  const remove = useAction<string, { deleted: boolean }>(
    (id) => api.del(`/api/v1/admin/messages/${id}`),
    () => {
      setSelectedId(null)
      push("Message deleted.")
      void feed.reload()
    },
  )

  const refreshMessages = async () => {
    setRefreshing(true)
    try {
      await feed.reload()
    } finally {
      setRefreshing(false)
    }
  }

  const canSend = Boolean(selected && (channel === "EMAIL" ? selected.email : selected.phone))

  return (
    <div className="space-y-5">
      <ToastContainer toasts={toasts} removeToast={(id) => setToasts((items) => items.filter((item) => item.id !== id))} />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-widest text-emerald-400">Client support</p>
          <h1 className="mt-1 font-display text-3xl text-slate-100">Messages</h1>
          <p className="mt-1 text-sm text-slate-500">Read client enquiries and reply by email or WhatsApp.</p>
        </div>
        <button onClick={() => void refreshMessages()} disabled={feed.loading || refreshing} className="inline-flex items-center gap-2 rounded-lg border border-[#1e2d45] px-3 py-2 text-sm text-slate-300 hover:bg-white/5 disabled:opacity-50">
          <RefreshCw size={14} className={feed.loading || refreshing ? "animate-spin" : ""} /> {feed.loading || refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </header>

      {feed.error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{feed.error}</p>}

      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(260px,360px)_minmax(0,1fr)]">
        <section className="min-w-0 overflow-hidden rounded-2xl border border-[#1e2d45] bg-[#111827]">
          <div className="border-b border-[#1e2d45] px-4 py-3 text-sm font-semibold text-slate-200">Inbox <span className="ml-1 text-slate-500">({messages.length})</span></div>
          <label className="flex items-center gap-2 border-b border-[#1e2d45] px-3 py-2.5 text-slate-400"><Search size={15}/><input aria-label="Search messages" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search sender or message" className="w-full bg-transparent text-sm text-slate-200 outline-none placeholder:text-slate-600"/></label>
          {filteredMessages.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">{messages.length ? "No messages match your search." : "No client messages yet."}</p> : (
            <ul className="max-h-[65vh] divide-y divide-[#1e2d45] overflow-y-auto">
              {filteredMessages.map((message) => (
                <li key={message.id}>
                  <button onClick={() => setSelectedId(message.id)} className={`w-full min-w-0 p-4 text-left hover:bg-white/[0.03] ${selectedId === message.id ? "bg-emerald-500/[0.08]" : ""}`}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-slate-100">{message.name}</span>
                      {!message.read && <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" aria-label="Unread" />}
                    </span>
                    <span className="mt-1 block truncate text-xs text-slate-400">{message.subject || message.message}</span>
                    <span className="mt-2 block text-[11px] text-slate-600">{stamp(message.createdAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="min-w-0 rounded-2xl border border-[#1e2d45] bg-[#111827]">
          {!selected ? <div className="p-10 text-center text-sm text-slate-500">Select a message to read and reply.</div> : (
            <div className="min-w-0">
              <div className="border-b border-[#1e2d45] p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="break-words text-lg font-semibold text-slate-100">{selected.subject || "Client enquiry"}</h2>
                    <p className="mt-1 flex items-center gap-2 text-sm text-slate-400"><UserRound size={14} />{selected.name} · {stamp(selected.createdAt)}</p>
                  </div>
                  <button
                    onClick={() => {
                      if (window.confirm(`Delete the message from ${selected.name}? This also deletes its saved replies.`)) {
                        void remove.execute(selected.id)
                      }
                    }}
                    disabled={remove.pending}
                    className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-red-500/30 px-3 py-2 text-xs text-red-300 hover:bg-red-500/10 disabled:opacity-50"
                  >
                    <Trash2 size={14} />{remove.pending ? "Deleting…" : "Delete message"}
                  </button>
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                  {selected.email && <span className="break-all">Email: {selected.email}</span>}
                  {selected.phone && <span>Phone: {selected.phone}</span>}
                </div>
              </div>
              <div className="max-h-[40vh] space-y-3 overflow-y-auto p-4 sm:p-5">
                <article className="max-w-3xl whitespace-pre-wrap break-words rounded-xl border border-[#26354a] bg-[#0d1626] p-4 text-sm leading-6 text-slate-200">{selected.message}</article>
                {selected.replies.map((item) => (
                  <article key={item.id} className="ml-auto max-w-3xl whitespace-pre-wrap break-words rounded-xl border border-indigo-500/20 bg-indigo-500/[0.08] p-4 text-sm leading-6 text-slate-200">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">{item.channel === "EMAIL" ? <Mail size={12} /> : <MessageCircle size={12} />}{item.channel} · {item.status}</span>
                      <span>{stamp(item.createdAt)}</span>
                    </div>
                    {item.body}
                    {item.deliveryError && <p className="mt-2 text-xs text-red-300">Delivery: {item.deliveryError}</p>}
                  </article>
                ))}
              </div>
              <form onSubmit={(event) => { event.preventDefault(); if (selected && draft.trim()) void reply.execute({ id: selected.id, channel, body: draft.trim() }) }} className="space-y-3 border-t border-[#1e2d45] p-4 sm:p-5">
                <div className="flex flex-wrap gap-2">
                  {selected.email && <button type="button" onClick={() => setChannel("EMAIL")} className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${channel === "EMAIL" ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : "border-[#26354a] text-slate-400"}`}><Mail size={14} />Email</button>}
                  {selected.phone && <button type="button" onClick={() => setChannel("WHATSAPP")} className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${channel === "WHATSAPP" ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : "border-[#26354a] text-slate-400"}`}><MessageCircle size={14} />WhatsApp</button>}
                </div>
                <textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={4} maxLength={4000} placeholder="Write a reply…" className="w-full resize-y rounded-xl border border-[#26354a] bg-[#0d1626] p-3 text-sm text-slate-100 placeholder:text-slate-600 focus:border-emerald-500/50 focus:outline-none" />
                {reply.error && <p role="alert" className="text-sm text-red-300">{reply.error}</p>}
                {remove.error && <p role="alert" className="text-sm text-red-300">{remove.error}</p>}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-600">{draft.length}/4000</span>
                  <button type="submit" disabled={!canSend || !draft.trim() || reply.pending} className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50">
                    <Send size={14} />{reply.pending ? "Sending…" : `Send via ${channel === "EMAIL" ? "email" : "WhatsApp"}`}
                  </button>
                </div>
                {!canSend && <p className="text-xs text-amber-300">This client did not provide the selected contact method.</p>}
              </form>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
