/**
 * Money is stored as BigInt whole Rwandan francs because the MongoDB Prisma
 * connector has no Decimal type. Integer francs are exact, so no float drift.
 */
export type Francs = bigint

export function toFrancs(value: unknown): Francs {
  if (typeof value === 'bigint') return value
  const n = typeof value === 'string' ? Number(value) : Number(value)
  if (!Number.isFinite(n)) throw new Error(`Invalid amount: ${String(value)}`)
  return BigInt(Math.round(n))
}

export function toNumber(value: Francs | number | null | undefined): number {
  if (value === null || value === undefined) return 0
  return typeof value === 'bigint' ? Number(value) : Number(value)
}

export function add(a: Francs, b: Francs): Francs {
  return a + b
}

export function sub(a: Francs, b: Francs): Francs {
  return a - b
}

/** Percentage of francs, rounded to the nearest whole franc. */
export function pct(base: Francs, ratePercent: number): Francs {
  return BigInt(Math.round(Number(base) * (ratePercent / 100)))
}

export function maxZero(value: Francs): Francs {
  return value < 0n ? 0n : value
}

/** Deep-converts BigInt so the result is safe for JSON.stringify. */
export function jsonSafe<T>(value: T): unknown {
  if (typeof value === 'bigint') return Number(value)
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.map(jsonSafe)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = jsonSafe(v)
    }
    return out
  }
  return value
}
