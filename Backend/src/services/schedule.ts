import type { Francs } from '../money.js'

export type Frequency = 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY'

export type ScheduleInput = {
  principal: Francs
  /** Annual percentage rate, e.g. 18 for 18%. */
  interestRate: number
  interestMethod: 'FLAT' | 'REDUCING_BALANCE'
  periods: number
  frequency: Frequency
  startDate: Date
}

export type Installment = {
  installmentNumber: number
  dueDate: Date
  amountDue: Francs
  principalAmount: Francs
  interestAmount: Francs
  remainingBalance: Francs
}

/** Convert the contract term in months to installments at the chosen cadence. */
export function installmentsForTerm(termMonths: number, frequency: Frequency): number {
  if (!Number.isInteger(termMonths) || termMonths < 1) {
    throw new Error('Repayment term must be at least 1 month.')
  }
  const installmentsPerYear = frequency === 'WEEKLY' ? 52 : frequency === 'BIWEEKLY' ? 26 : 12
  return Math.max(1, Math.round((termMonths * installmentsPerYear) / 12))
}

function addPeriods(date: Date, frequency: Frequency, count: number): Date {
  const next = new Date(date)
  if (frequency === 'WEEKLY') next.setDate(next.getDate() + 7 * count)
  else if (frequency === 'BIWEEKLY') next.setDate(next.getDate() + 14 * count)
  else next.setMonth(next.getMonth() + count)
  return next
}

const r = (value: number): number => Math.round(value)

/**
 * Builds the amortisation table server-side so the client never computes its own
 * balances. Reducing balance charges interest on what is still owed each period;
 * flat charges interest on the original principal for every period.
 */
export function buildSchedule(input: ScheduleInput): Installment[] {
  const { principal, interestRate, periods, frequency, startDate } = input
  if (periods < 1) throw new Error('Repayment period must be at least 1.')

  const basePrincipal = principal / BigInt(periods)
  const rows: Installment[] = []
  let allocatedPrincipal = 0n
  let totalInterest = 0n

  // Periods-per-year converts the annual rate onto the billing interval.
  const perYear = frequency === 'WEEKLY' ? 52 : frequency === 'BIWEEKLY' ? 26 : 12
  const periodicRate = interestRate / 100 / perYear

  for (let i = 1; i <= periods; i += 1) {
    const isLast = i === periods
    const principalComponent = isLast ? principal - allocatedPrincipal : basePrincipal
    allocatedPrincipal += principalComponent

    const openingBalance = principal - (allocatedPrincipal - principalComponent)
    const interestComponent =
      input.interestMethod === 'FLAT'
        ? r(Number(principal) * periodicRate)
        : r(Number(openingBalance) * periodicRate)

    totalInterest += BigInt(interestComponent)
    rows.push({
      installmentNumber: i,
      dueDate: addPeriods(startDate, frequency, i),
      amountDue: principalComponent + BigInt(interestComponent),
      principalAmount: principalComponent,
      interestAmount: BigInt(interestComponent),
      remainingBalance: principal - allocatedPrincipal,
    })
  }

  // Absorb rounding residue into the final installment so the column sums match.
  const sumDue = rows.reduce((acc, row) => acc + row.amountDue, 0n)
  const expected = principal + totalInterest
  if (sumDue !== expected && rows.length > 0) {
    const last = rows[rows.length - 1]
    const delta = expected - sumDue
    last.amountDue += delta
    last.interestAmount += delta
  }

  return rows
}

export function totalInterestFor(input: ScheduleInput): Francs {
  return buildSchedule(input).reduce((acc, row) => acc + row.interestAmount, 0n)
}

/**
 * Penalty accrues monthly at penaltyRate% of what is still owed, prorated by the
 * days actually overdue (the spec's example: 5,000/month on an unpaid balance).
 */
export function penaltyFor(args: {
  remainingBalance: Francs
  penaltyRate: number
  daysOverdue: number
}): Francs {
  if (args.penaltyRate <= 0 || args.daysOverdue <= 0 || args.remainingBalance <= 0n) return 0n
  return BigInt(r(Number(args.remainingBalance) * (args.penaltyRate / 100) * (args.daysOverdue / 30)))
}

export function daysBetween(from: Date, to: Date): number {
  return Math.floor((to.getTime() - from.getTime()) / 86_400_000)
}
