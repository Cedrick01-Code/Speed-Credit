import { useEffect, useState } from "react"
import { Clock3 } from "lucide-react"
import type { ApiSchedule } from "../../types"

type RepaymentCountdownProps = {
  schedules: Pick<ApiSchedule, "dueDate" | "status" | "installmentNumber">[]
  disbursed: boolean
  compact?: boolean
}

const dueDateLabel = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Africa/Kigali",
})

/** Shows a live countdown to the next unpaid installment in Rwanda time. */
export default function RepaymentCountdown({
  schedules,
  disbursed,
  compact = false,
}: RepaymentCountdownProps) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000)
    return () => window.clearInterval(timer)
  }, [])

  const next = [...schedules]
    .filter((schedule) => schedule.status !== "PAID")
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())[0]
  if (!next) return null

  const dueAt = new Date(next.dueDate).getTime()
  const remainingMs = dueAt - now
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1_000))
  const days = Math.floor(totalSeconds / 86_400)
  const hours = Math.floor((totalSeconds % 86_400) / 3_600)
  const minutes = Math.floor((totalSeconds % 3_600) / 60)
  const seconds = totalSeconds % 60
  const countdown = days > 0
    ? `${days}d ${hours}h ${minutes}m ${seconds}s`
    : `${hours}h ${minutes}m ${seconds}s`
  const dateLabel = dueDateLabel.format(new Date(next.dueDate))
  const isPast = remainingMs <= 0
  const caption = disbursed ? "Next payment" : "Scheduled first payment"
  const pastLabel = disbursed ? "Due now" : "Date has passed · awaiting disbursement"

  return (
    <div
      role="group"
      aria-label={`${caption}, installment ${next.installmentNumber}, ${dateLabel}${isPast ? `, ${pastLabel}` : `, in ${countdown}`}`}
      className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
        isPast
          ? "border-amber-500/30 bg-amber-500/10 text-amber-200"
          : "border-emerald-500/25 bg-emerald-500/10 text-emerald-200"
      } ${compact ? "text-[11px]" : "text-xs"}`}
    >
      <Clock3 size={14} className="shrink-0" aria-hidden="true" />
      <span className="min-w-0">
        <span className="font-semibold">{caption} · {dateLabel}</span>
        <span className="ml-1.5 text-slate-200">
          {isPast ? pastLabel : `in ${countdown}`}
        </span>
      </span>
    </div>
  )
}
