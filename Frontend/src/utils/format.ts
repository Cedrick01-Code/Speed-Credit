export function formatRWF(amount: number): string {
  return `RWF ${amount.toLocaleString("en-RW")}`
}

export function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-RW", {
    year: "numeric",
    month: "long",
    day: "numeric",
  })
}

export function formatShortDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-RW", {
    year: "numeric",
    month: "short",
    day: "numeric",
  })
}

export function formatPercent(rate: number): string {
  return `${rate}%`
}
