import { describe, expect, it } from 'vitest'
import { buildSchedule, daysBetween, penaltyFor, totalInterestFor, type ScheduleInput } from './schedule.js'

/** 2026-01-15 00:00 local time — setMonth/setDate in the engine work on local dates. */
const start = new Date(2026, 0, 15)

function input(overrides: Partial<ScheduleInput> = {}): ScheduleInput {
  return {
    principal: 300_000n,
    interestRate: 24,
    interestMethod: 'FLAT',
    periods: 3,
    frequency: 'MONTHLY',
    startDate: start,
    ...overrides,
  }
}

const sum = (rows: { amountDue: bigint }[]): bigint => rows.reduce((acc, row) => acc + row.amountDue, 0n)
const sumPrincipal = (rows: { principalAmount: bigint }[]): bigint =>
  rows.reduce((acc, row) => acc + row.principalAmount, 0n)
const sumInterest = (rows: { interestAmount: bigint }[]): bigint =>
  rows.reduce((acc, row) => acc + row.interestAmount, 0n)

describe('buildSchedule - flat interest', () => {
  const rows = buildSchedule(input())

  it('prorates the ANNUAL rate onto each period (24% / 12 months = 2%)', () => {
    expect(rows).toHaveLength(3)
    for (const row of rows) expect(row.interestAmount).toBe(6_000n)
  })

  it('charges interest on the original principal every period, even the last', () => {
    expect(rows.map((row) => row.interestAmount)).toEqual([6_000n, 6_000n, 6_000n])
    expect(rows[2].remainingBalance).toBe(0n)
  })

  it('totals 318,000 RWF over 3 periods on 300,000 RWF', () => {
    expect(sum(rows)).toBe(318_000n)
    expect(sumInterest(rows)).toBe(18_000n)
    expect(rows.every((row) => row.amountDue === 106_000n)).toBe(true)
  })

  it('splits the principal evenly and tracks the remaining balance', () => {
    expect(rows.map((row) => row.principalAmount)).toEqual([100_000n, 100_000n, 100_000n])
    expect(rows.map((row) => row.remainingBalance)).toEqual([200_000n, 100_000n, 0n])
  })

  it('installs an installment number and due date per row', () => {
    expect(rows.map((row) => row.installmentNumber)).toEqual([1, 2, 3])
    expect(rows[0].dueDate).toEqual(new Date(2026, 1, 15))
  })
})

describe('buildSchedule - reducing balance', () => {
  const rows = buildSchedule(input({ interestMethod: 'REDUCING_BALANCE' }))

  it('totals 312,000 RWF on the same input', () => {
    expect(sum(rows)).toBe(312_000n)
    expect(sumInterest(rows)).toBe(12_000n)
    expect(rows.map((row) => row.interestAmount)).toEqual([6_000n, 4_000n, 2_000n])
  })

  it('charges each period on the opening balance only', () => {
    for (let i = 0; i < rows.length; i += 1) {
      const openingBalance = i === 0 ? 300_000n : rows[i - 1].remainingBalance
      expect(rows[i].interestAmount).toBe(BigInt(Math.round(Number(openingBalance) * 0.02)))
    }
  })

  it('amountDue is the principal slice plus that period interest', () => {
    for (const row of rows) expect(row.amountDue).toBe(row.principalAmount + row.interestAmount)
  })
})

describe('buildSchedule - due date stepping', () => {
  const principal = 100_000n
  const common = { principal, interestRate: 0, periods: 3 }

  it('WEEKLY steps 7 days from the start date', () => {
    const rows = buildSchedule(input({ ...common, frequency: 'WEEKLY' }))
    expect(rows.map((row) => row.dueDate)).toEqual([
      new Date(2026, 0, 22),
      new Date(2026, 0, 29),
      new Date(2026, 1, 5),
    ])
  })

  it('BIWEEKLY steps 14 days', () => {
    const rows = buildSchedule(input({ ...common, frequency: 'BIWEEKLY' }))
    expect(rows.map((row) => row.dueDate)).toEqual([
      new Date(2026, 0, 29),
      new Date(2026, 1, 12),
      new Date(2026, 1, 26),
    ])
  })

  it('MONTHLY steps calendar months', () => {
    const rows = buildSchedule(input({ ...common, frequency: 'MONTHLY' }))
    expect(rows.map((row) => row.dueDate)).toEqual([
      new Date(2026, 1, 15),
      new Date(2026, 2, 15),
      new Date(2026, 3, 15),
    ])
  })

  it('uses 52 periods/year for weekly and 26 for biweekly when prorating the annual rate', () => {
    const weekly = buildSchedule(input({ principal: 100_000n, interestRate: 24, periods: 3, frequency: 'WEEKLY' }))
    const biweekly = buildSchedule(input({ principal: 100_000n, interestRate: 24, periods: 3, frequency: 'BIWEEKLY' }))
    for (const row of weekly) expect(row.interestAmount).toBe(BigInt(Math.round(100_000 * (0.24 / 52))))
    for (const row of biweekly) expect(row.interestAmount).toBe(BigInt(Math.round(100_000 * (0.24 / 26))))
  })

  it('documented behaviour: month-end start dates overflow the calendar (Jan 31 -> Mar 3, Mar 31, May 1)', () => {
    const rows = buildSchedule(
      input({ principal: 100_000n, interestRate: 0, startDate: new Date(2026, 0, 31) }),
    )
    expect(rows.map((row) => row.dueDate)).toEqual([
      new Date(2026, 2, 3),
      new Date(2026, 2, 31),
      new Date(2026, 4, 1),
    ])
  })
})

describe('buildSchedule - principal column', () => {
  it.each([2, 3, 6, 7, 11, 52])('sums exactly to the principal for %i periods on 100,000 RWF', (periods) => {
    const rows = buildSchedule(input({ principal: 100_000n, interestRate: 12, periods }))
    expect(sumPrincipal(rows)).toBe(100_000n)
    expect(rows[rows.length - 1].remainingBalance).toBe(0n)
  })

  it('absorbs the division residue into the final installment (3 periods on 100,000)', () => {
    const rows = buildSchedule(input({ principal: 100_000n, interestRate: 12, periods: 3 }))
    expect(rows.map((row) => row.principalAmount)).toEqual([33_333n, 33_333n, 33_334n])
  })

  it('absorbs a larger residue when periods divide badly (7 periods on 100,000)', () => {
    const rows = buildSchedule(input({ principal: 100_000n, interestRate: 12, periods: 7 }))
    expect(rows[6].principalAmount).toBe(14_290n)
    expect(rows.slice(0, 6).every((row) => row.principalAmount === 14_285n)).toBe(true)
    expect(sumPrincipal(rows)).toBe(100_000n)
  })

  it('keeps amountDue consistent with the interest column when the rate rounds down', () => {
    // 10% annual / 12 = 0.00833 -> 833.33 RWF per period, rounded to 833 each time.
    const rows = buildSchedule(input({ principal: 100_000n, interestRate: 10, periods: 3 }))
    expect(rows.map((row) => row.interestAmount)).toEqual([833n, 833n, 833n])
    expect(sum(rows)).toBe(100_000n + 2_499n)
    // The engine's "absorb residue" adjustment is a no-op here: whole-franc BigInt
    // arithmetic already sums exactly, so no row gets silently rewritten.
    expect(sumInterest(rows)).toBe(totalInterestFor(input({ principal: 100_000n, interestRate: 10, periods: 3 })))
  })

  it('handles a single-period loan', () => {
    const rows = buildSchedule(input({ principal: 100_000n, interestRate: 24, periods: 1 }))
    expect(rows).toHaveLength(1)
    expect(rows[0].principalAmount).toBe(100_000n)
    expect(rows[0].amountDue).toBe(102_000n)
    expect(rows[0].remainingBalance).toBe(0n)
  })

  it('charges no interest at a 0% rate', () => {
    const rows = buildSchedule(input({ principal: 100_000n, interestRate: 0, periods: 4 }))
    expect(sum(rows)).toBe(100_000n)
    expect(sumInterest(rows)).toBe(0n)
  })
})

describe('buildSchedule - validation', () => {
  it('rejects periods below 1', () => {
    expect(() => buildSchedule(input({ periods: 0 }))).toThrowError(
      'Repayment period must be at least 1.',
    )
    expect(() => buildSchedule(input({ periods: -3 }))).toThrowError('Repayment period must be at least 1.')
  })
})

describe('totalInterestFor', () => {
  it('equals the sum of the schedule interest column', () => {
    const cases: ScheduleInput[] = [
      input(),
      input({ interestMethod: 'REDUCING_BALANCE' }),
      input({ principal: 100_000n, interestRate: 18, periods: 7, frequency: 'BIWEEKLY' }),
      input({ principal: 250_000n, interestRate: 30, periods: 12, frequency: 'WEEKLY' }),
    ]

    for (const scenario of cases) {
      const rows = buildSchedule(scenario)
      expect(totalInterestFor(scenario)).toBe(sumInterest(rows))
    }
  })

  it('is 18,000 flat and 12,000 reducing on the 300,000 / 24% / 3-month baseline', () => {
    expect(totalInterestFor(input())).toBe(18_000n)
    expect(totalInterestFor(input({ interestMethod: 'REDUCING_BALANCE' }))).toBe(12_000n)
  })
})

describe('penaltyFor', () => {
  it('prorates the monthly penalty rate by days/30 (100,000 at 5% for 15 days = 2,500)', () => {
    expect(penaltyFor({ remainingBalance: 100_000n, penaltyRate: 5, daysOverdue: 15 })).toBe(2_500n)
  })

  it('is the full monthly figure at 30 days (the spec example: 5,000 on 100,000)', () => {
    expect(penaltyFor({ remainingBalance: 100_000n, penaltyRate: 5, daysOverdue: 30 })).toBe(5_000n)
  })

  it('rounds to the nearest whole franc', () => {
    expect(penaltyFor({ remainingBalance: 100_000n, penaltyRate: 5, daysOverdue: 1 })).toBe(167n)
  })

  it('returns 0 for a zero (or negative) rate', () => {
    expect(penaltyFor({ remainingBalance: 100_000n, penaltyRate: 0, daysOverdue: 20 })).toBe(0n)
    expect(penaltyFor({ remainingBalance: 100_000n, penaltyRate: -5, daysOverdue: 20 })).toBe(0n)
  })

  it('returns 0 for a zero (or negative) balance', () => {
    expect(penaltyFor({ remainingBalance: 0n, penaltyRate: 5, daysOverdue: 20 })).toBe(0n)
    expect(penaltyFor({ remainingBalance: -1_000n, penaltyRate: 5, daysOverdue: 20 })).toBe(0n)
  })

  it('returns 0 when nothing is overdue yet', () => {
    expect(penaltyFor({ remainingBalance: 100_000n, penaltyRate: 5, daysOverdue: 0 })).toBe(0n)
    expect(penaltyFor({ remainingBalance: 100_000n, penaltyRate: 5, daysOverdue: -4 })).toBe(0n)
  })
})

describe('daysBetween', () => {
  it('counts whole days and floors partial ones', () => {
    expect(daysBetween(new Date('2026-01-01T00:00:00.000Z'), new Date('2026-01-31T00:00:00.000Z'))).toBe(30)
    expect(daysBetween(new Date('2026-01-01T00:00:00.000Z'), new Date('2026-01-02T23:00:00.000Z'))).toBe(1)
    expect(daysBetween(new Date('2026-01-01T00:00:00.000Z'), new Date('2026-01-01T12:00:00.000Z'))).toBe(0)
  })

  it('is 0 for the same instant and negative when the dates are swapped', () => {
    const a = new Date('2026-01-01T00:00:00.000Z')
    const b = new Date('2026-01-11T00:00:00.000Z')
    expect(daysBetween(a, a)).toBe(0)
    expect(daysBetween(b, a)).toBe(-10)
  })
})
