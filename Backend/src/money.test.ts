import { describe, expect, it } from 'vitest'
import { jsonSafe, maxZero, pct, toFrancs, toNumber } from './money.js'

describe('toFrancs', () => {
  it('rounds fractional amounts to whole francs', () => {
    expect(toFrancs(2999.6)).toBe(3000n)
    expect(toFrancs(2999.4)).toBe(2999n)
    expect(toFrancs(1500)).toBe(1500n)
    expect(toFrancs('1500.5')).toBe(1501n)
    expect(toFrancs('  1500.49  ')).toBe(1500n)
  })

  it('documented behaviour: .5 halves round towards +Infinity, including negatives', () => {
    expect(toFrancs(-1234.5)).toBe(-1234n)
  })

  it('passes BigInt through untouched', () => {
    expect(toFrancs(100n)).toBe(100n)
    expect(toFrancs(-5n)).toBe(-5n)
    expect(toFrancs(2n ** 64n)).toBe(2n ** 64n)
  })

  it('accepts numeric strings', () => {
    expect(toFrancs('300000')).toBe(300000n)
    expect(toFrancs('-2.5e3')).toBe(-2500n)
  })

  it('rejects NaN, Infinity and non-numeric strings', () => {
    expect(() => toFrancs(Number.NaN)).toThrowError('Invalid amount: NaN')
    expect(() => toFrancs(Number.POSITIVE_INFINITY)).toThrowError('Invalid amount: Infinity')
    expect(() => toFrancs(Number.NEGATIVE_INFINITY)).toThrowError('Invalid amount: -Infinity')
    expect(() => toFrancs('abc')).toThrowError('Invalid amount: abc')
    expect(() => toFrancs('12,300')).toThrowError('Invalid amount: 12,300')
    expect(() => toFrancs(undefined)).toThrowError('Invalid amount: undefined')
    expect(() => toFrancs({})).toThrowError('Invalid amount: [object Object]')
  })

  it('documented behaviour: null and the empty string coerce to 0 rather than throwing', () => {
    expect(toFrancs(null)).toBe(0n)
    expect(toFrancs('')).toBe(0n)
    expect(toFrancs([])).toBe(0n)
  })
})

describe('pct', () => {
  it('takes a rounded percentage of francs', () => {
    expect(pct(100_000n, 2.5)).toBe(2_500n)
    expect(pct(100_000n, 24)).toBe(24_000n)
    expect(pct(999n, 1)).toBe(10n)
  })

  it('rounds to the nearest whole franc, not up', () => {
    expect(pct(100_001n, 0.5)).toBe(500n)
    expect(pct(3n, 50)).toBe(2n)
  })

  it('is 0 at 0% and negative for a negative rate', () => {
    expect(pct(100_000n, 0)).toBe(0n)
    expect(pct(1_000n, -10)).toBe(-100n)
  })

  it('keeps the bigint type', () => {
    expect(typeof pct(100n, 10)).toBe('bigint')
  })
})

describe('maxZero', () => {
  it('clamps negatives to zero and leaves the rest alone', () => {
    expect(maxZero(-5n)).toBe(0n)
    expect(maxZero(0n)).toBe(0n)
    expect(maxZero(7n)).toBe(7n)
  })
})

describe('toNumber', () => {
  it('maps null and undefined to 0', () => {
    expect(toNumber(null)).toBe(0)
    expect(toNumber(undefined)).toBe(0)
  })

  it('converts bigint and number values', () => {
    expect(toNumber(250n)).toBe(250)
    expect(toNumber(0n)).toBe(0)
    expect(toNumber(-1_000n)).toBe(-1000)
    expect(toNumber(3.5)).toBe(3.5)
    expect(typeof toNumber(10n)).toBe('number')
  })
})

describe('jsonSafe', () => {
  it('converts BigInt to number', () => {
    expect(jsonSafe(300_000n)).toBe(300000)
  })

  it('converts Date to an ISO string', () => {
    expect(jsonSafe(new Date('2026-01-15T08:30:00.000Z'))).toBe('2026-01-15T08:30:00.000Z')
  })

  it('converts nested objects and arrays recursively', () => {
    const value = {
      loan: {
        principal: 100_000n,
        startDate: new Date('2026-01-15T00:00:00.000Z'),
        schedule: [
          { installmentNumber: 1, amountDue: 34_000n, dueDate: new Date('2026-01-22T00:00:00.000Z') },
          { installmentNumber: 2, amountDue: 33_000n, dueDate: new Date('2026-01-29T00:00:00.000Z') },
        ],
      },
      tags: ['a', 1n, null],
    }

    const safe = jsonSafe(value) as Record<string, unknown>
    expect(() => JSON.stringify(safe)).not.toThrow()
    expect(safe).toEqual({
      loan: {
        principal: 100000,
        startDate: '2026-01-15T00:00:00.000Z',
        schedule: [
          { installmentNumber: 1, amountDue: 34000, dueDate: '2026-01-22T00:00:00.000Z' },
          { installmentNumber: 2, amountDue: 33000, dueDate: '2026-01-29T00:00:00.000Z' },
        ],
      },
      tags: ['a', 1, null],
    })
  })

  it('converts a top-level array of bigint', () => {
    expect(jsonSafe([1n, 2n, 3n])).toEqual([1, 2, 3])
  })

  it('leaves plain scalars and null untouched', () => {
    expect(jsonSafe('hello')).toBe('hello')
    expect(jsonSafe(42)).toBe(42)
    expect(jsonSafe(true)).toBe(true)
    expect(jsonSafe(null)).toBe(null)
    expect(jsonSafe(undefined)).toBe(undefined)
  })

  it('returns a copy for objects rather than the same reference', () => {
    const value = { amount: 10n }
    const safe = jsonSafe(value)
    expect(safe).not.toBe(value)
    expect(safe).toEqual({ amount: 10 })
  })
})
