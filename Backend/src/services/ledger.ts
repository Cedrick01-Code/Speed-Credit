import type { Prisma, RepaymentStatus } from '@prisma/client'
import { prisma } from '../prisma.js'
import { toFrancs, jsonSafe, type Francs } from '../money.js'
import { ApiError } from '../http.js'
import { notify } from './notifications.js'

type Tx = Prisma.TransactionClient

const OPEN_STATUSES: RepaymentStatus[] = ['DUE', 'OVERDUE', 'PARTIALLY_PAID', 'PAYMENT_UNDER_REVIEW', 'UPCOMING']

/**
 * Spreads an approved payment across installments oldest-first. The targeted
 * installment absorbs what it can, then any surplus pays forward - which is how
 * partial, multiple and early payments all collapse into one rule.
 */
export async function allocatePayment(args: {
  tx: Tx
  loanId: string
  targetScheduleId: string
  amount: Francs
  reference: string
  actorId: string
  reason: string
}) {
  const { tx, loanId, amount, targetScheduleId } = args
  if (amount <= 0n) throw new ApiError(400, 'Payment amount must be greater than zero.')

  const schedules = await tx.loanSchedule.findMany({
    where: { loanId, status: { in: OPEN_STATUSES } },
    orderBy: { installmentNumber: 'asc' },
  })

  const target = schedules.find((s) => s.id === targetScheduleId)
  if (!target) throw new ApiError(400, 'That installment is not open for payment.')

  // Order so the chosen installment is filled first, then the oldest others.
  const ordered = [target, ...schedules.filter((s) => s.id !== targetScheduleId)]
  let left = amount
  const touched: Array<{ id: string; number: number; applied: Francs }> = []

  for (const schedule of ordered) {
    if (left <= 0n) break
    const due = schedule.remainingBalance
    if (due <= 0n) continue
    const applied = left >= due ? due : left
    left -= applied

    const newPaid = schedule.amountPaid + applied
    const newRemaining = due - applied
    const status = newRemaining <= 0n ? 'PAID' : 'PARTIALLY_PAID'

    await tx.loanSchedule.update({
      where: { id: schedule.id },
      data: {
        amountPaid: newPaid,
        remainingBalance: newRemaining,
        status,
        paidAt: newRemaining <= 0n ? new Date() : schedule.paidAt,
      },
    })

    await tx.loanTransaction.create({
      data: {
        loanId,
        scheduleId: schedule.id,
        type: 'REPAYMENT',
        amount: applied,
        reference: args.reference || null,
        reason: `${args.reason} (installment #${schedule.installmentNumber})`,
        idempotencyKey: `${args.reference}:${schedule.id}`,
        createdBy: args.actorId,
      },
    })

    touched.push({ id: schedule.id, number: schedule.installmentNumber, applied })
  }

  const appliedTotal = amount - left
  if (appliedTotal <= 0n) throw new ApiError(400, 'No outstanding installment accepted this payment.')

  const loan = await tx.loan.update({
    where: { id: loanId },
    data: {
      totalPaid: { increment: appliedTotal },
      outstandingBalance: { decrement: appliedTotal },
    },
  })

  if (loan.outstandingBalance <= 0n) {
    await tx.loan.update({
      where: { id: loanId },
      data: { status: 'COMPLETED', outstandingBalance: 0n },
    })
    await notify({
      userId: loan.clientId,
      title: 'Loan fully repaid',
      message: `Loan ${loan.loanNumber} is now fully settled. Thank you.`,
      type: 'LOAN_COMPLETED',
      loanId,
      push: true,
    })
  }

  return { appliedTotal, surplus: left, touched }
}

/**
 * Idempotency guard for financially significant writes, so an offline replay or a
 * double-click can never post the same money twice.
 */
export async function idempotent<T extends { [k: string]: unknown }>(args: {
  key: string
  userId: string
  scope: string
  payload: unknown
  run: () => Promise<T>
}): Promise<T> {
  // BigInt is what money is stored as, so both sides of the replay have to go
  // through jsonSafe - a plain JSON.stringify throws on it.
  const requestHash = JSON.stringify(jsonSafe(args.payload))

  const existing = await prisma.idempotencyKey.findUnique({ where: { key: args.key } })
  if (existing) {
    if (existing.requestHash !== requestHash) {
      throw new ApiError(409, 'Idempotency key was already reused with a different payload.')
    }
    if (existing.completedAt && existing.responseJson) {
      return JSON.parse(existing.responseJson) as T
    }
    throw new ApiError(409, 'A previous request with this key is still being processed.')
  }

  const claim = await prisma.idempotencyKey.create({
    data: {
      key: args.key,
      userId: args.userId,
      scope: args.scope,
      requestHash,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  })

  const result = await args.run()

  await prisma.idempotencyKey.update({
    where: { id: claim.id },
    data: { completedAt: new Date(), responseJson: JSON.stringify(jsonSafe(result)) },
  })

  return result
}

export function parseAmount(value: unknown): Francs {
  try {
    return toFrancs(value)
  } catch {
    throw new ApiError(400, 'Amount must be a number of Rwandan francs.')
  }
}
