import { prisma } from '../prisma.js'
import { config } from '../config.js'
import { notify } from '../services/notifications.js'
import { penaltyFor, daysBetween } from '../services/schedule.js'
import { getSecurityPolicy } from '../services/securityPolicy.js'

/** Prune security audit records only after the configured retention window. */
export async function runAuditRetentionJob() {
  const policy = await getSecurityPolicy()
  const cutoff = new Date(Date.now() - policy.auditLogRetentionDays * 86_400_000)
  const result = await prisma.auditLog.deleteMany({ where: { createdAt: { lt: cutoff } } })
  return { deleted: result.count, retentionDays: policy.auditLogRetentionDays }
}

function dayKey(date = new Date()): string {
  return date.toISOString().slice(0, 10)
}

/**
 * Returns true only the first time a (installment, kind, day) triple is seen, so
 * a job that runs twice in a day never sends a client two identical reminders.
 */
async function claimReminder(args: { scheduleId: string; userId: string; kind: 'PRE_DUE' | 'DUE_TODAY' | 'OVERDUE'; sentOn: string }) {
  const existing = await prisma.reminderLog.findFirst({
    where: { scheduleId: args.scheduleId, kind: args.kind, sentOn: args.sentOn },
  })
  if (existing) return false
  try {
    await prisma.reminderLog.create({ data: args })
    return true
  } catch {
    // Lost a race with a concurrent job run; that one already sent it.
    return false
  }
}

/**
 * DUE installments whose due date has passed become OVERDUE - unless the client
 * already filed evidence dated on or before the due date, in which case the
 * installment waits under PAYMENT_UNDER_REVIEW instead of being penalised.
 */
export async function runOverdueJob() {
  const now = new Date()
  const candidates = await prisma.loanSchedule.findMany({
    where: {
      status: { in: ['DUE', 'UPCOMING', 'PARTIALLY_PAID'] },
      dueDate: { lt: now },
      remainingBalance: { gt: 0n },
      loan: { status: 'ACTIVE' },
    },
    include: {
      loan: true,
      paymentSubmissions: {
        where: { status: { in: ['PENDING_REVIEW', 'RESUBMITTED'] } },
        take: 1,
        orderBy: { createdAt: 'desc' },
      },
    },
  })

  let markedOverdue = 0
  let heldForReview = 0
  let penaltiesApplied = 0

  for (const schedule of candidates) {
    const pending = schedule.paymentSubmissions[0]
    if (pending && pending.paymentDate <= schedule.dueDate) {
      if (schedule.status !== 'PAYMENT_UNDER_REVIEW') {
        await prisma.loanSchedule.update({ where: { id: schedule.id }, data: { status: 'PAYMENT_UNDER_REVIEW' } })
        heldForReview += 1
      }
      continue
    }

    if (schedule.status !== 'OVERDUE') {
      await prisma.loanSchedule.update({ where: { id: schedule.id }, data: { status: 'OVERDUE' } })
      markedOverdue += 1
    }

    const daysOverdue = daysBetween(schedule.dueDate, now)
    const penalty = penaltyFor({
      remainingBalance: schedule.remainingBalance,
      penaltyRate: schedule.loan.penaltyRate,
      daysOverdue,
    })

    if (penalty > 0n) {
      // One penalty row per installment per calendar day keeps accrual idempotent.
      const already = await prisma.loanTransaction.findFirst({
        where: { scheduleId: schedule.id, type: 'PENALTY', createdAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) } },
      })
      if (!already) {
        await prisma.$transaction(async (tx) => {
          await tx.loanSchedule.update({
            where: { id: schedule.id },
            data: { penaltyAmount: { increment: penalty }, remainingBalance: { increment: penalty } },
          })
          await tx.loan.update({
            where: { id: schedule.loanId },
            data: { outstandingBalance: { increment: penalty }, totalPenalties: { increment: penalty } },
          })
          await tx.loanTransaction.create({
            data: {
              loanId: schedule.loanId,
              scheduleId: schedule.id,
              type: 'PENALTY',
              amount: penalty,
              reference: `PEN-${schedule.id}-${dayKey()}`,
              reason: `Late payment penalty for installment #${schedule.installmentNumber} (${daysOverdue} days overdue)`,
              idempotencyKey: `penalty:${schedule.id}:${dayKey()}`,
              createdBy: 'system',
            },
          })
        })
        penaltiesApplied += 1

        await notify({
          userId: schedule.loan.clientId,
          title: 'Late payment penalty applied',
          message: `A penalty of RWF ${Number(penalty).toLocaleString()} was added to ${schedule.loan.loanNumber} installment #${schedule.installmentNumber} (${daysOverdue} days overdue).`,
          type: 'OVERDUE',
          loanId: schedule.loanId,
          push: true,
        })
      }
    }
  }

  // Any ACTIVE loan with a fully-paid-out balance that is still owing goes OVERDUE.
  await prisma.loan.updateMany({
    where: { status: 'ACTIVE', outstandingBalance: { gt: 0n }, schedules: { some: { status: 'OVERDUE' } } },
    data: { status: 'OVERDUE' },
  })

  return { markedOverdue, heldForReview, penaltiesApplied }
}

/** Flips loans with nothing left owing to COMPLETED, if the job missed one. */
export async function runCompletionSweep() {
  const loans = await prisma.loan.findMany({
    where: { status: { in: ['ACTIVE', 'OVERDUE'] }, outstandingBalance: { lte: 0n } },
    select: { id: true, clientId: true, loanNumber: true },
  })
  for (const loan of loans) {
    await prisma.loan.update({ where: { id: loan.id }, data: { status: 'COMPLETED' } })
    await notify({
      userId: loan.clientId,
      title: 'Loan completed',
      message: `Loan ${loan.loanNumber} is fully settled.`,
      type: 'LOAN_COMPLETED',
      loanId: loan.id,
      push: true,
    })
  }
  return { completed: loans.length }
}

/**
 * Reminders start `reminderLeadDays` before the due date and repeat daily until
 * paid, which is what the spec asks for. ReminderLog's unique
 * (scheduleId, kind, sentOn) makes a rerun on the same day a no-op.
 */
export async function runReminderJob() {
  const now = new Date()
  const today = dayKey(now)
  const leadCutoff = new Date(now.getTime() + config.reminderLeadDays * 86_400_000)

  const due = await prisma.loanSchedule.findMany({
    where: {
      status: { in: ['UPCOMING', 'DUE', 'PARTIALLY_PAID', 'PAYMENT_UNDER_REVIEW'] },
      dueDate: { lte: leadCutoff, gte: now },
      remainingBalance: { gt: 0n },
      loan: { status: 'ACTIVE' },
    },
    include: { loan: { select: { loanNumber: true, clientId: true, id: true } } },
  })

  let sent = 0
  for (const schedule of due) {
    const kind = schedule.dueDate.toISOString().slice(0, 10) === today ? 'DUE_TODAY' : 'PRE_DUE'
    const claimed = await claimReminder({ scheduleId: schedule.id, userId: schedule.loan.clientId, kind, sentOn: today })
    if (!claimed) continue

    sent += 1
    await notify({
      userId: schedule.loan.clientId,
      title: kind === 'DUE_TODAY' ? `Payment due today for ${schedule.loan.loanNumber}` : `Upcoming payment for ${schedule.loan.loanNumber}`,
      message: `Installment #${schedule.installmentNumber} of RWF ${Number(schedule.remainingBalance).toLocaleString()} is due on ${schedule.dueDate.toDateString()}.`,
      type: 'PAYMENT_DUE',
      loanId: schedule.loanId,
      push: true,
    })
  }

  const overdue = await prisma.loanSchedule.findMany({
    where: { status: 'OVERDUE', remainingBalance: { gt: 0n } },
    include: { loan: { select: { loanNumber: true, clientId: true } } },
  })

  let overdueNotices = 0
  for (const schedule of overdue) {
    const claimed = await claimReminder({ scheduleId: schedule.id, userId: schedule.loan.clientId, kind: 'OVERDUE', sentOn: today })
    if (!claimed) continue

    overdueNotices += 1
    await notify({
      userId: schedule.loan.clientId,
      title: `Overdue payment on ${schedule.loan.loanNumber}`,
      message: `Installment #${schedule.installmentNumber} was due on ${schedule.dueDate.toDateString()} and is still unpaid. RWF ${Number(schedule.remainingBalance).toLocaleString()} outstanding.`,
      type: 'OVERDUE',
      loanId: schedule.loanId,
      push: true,
    })

    const admins = await prisma.user.findMany({ where: { role: 'LOAN_ADMIN', status: 'ACTIVE' }, select: { id: true } })
    await Promise.all(admins.map((admin) => notify({
      userId: admin.id,
      title: `Client overdue on ${schedule.loan.loanNumber}`,
      message: `Installment #${schedule.installmentNumber} is ${daysBetween(schedule.dueDate, now)} days overdue.`,
      type: 'OVERDUE',
      loanId: schedule.loanId,
    })))
  }

  return { remindersSent: sent, overdueNotices }
}

/** Spec: an account created but never signed in within 3 days is suspended. */
export async function runSuspensionJob() {
  const cutoff = new Date(Date.now() - config.firstLoginSuspensionMs)
  const victims = await prisma.user.findMany({
    // Clients only: an admin who has not signed in yet is reactivation staff's
    // problem, and suspending them locks the portal that would fix it.
    where: { role: 'CLIENT', firstLoginAt: null, createdAt: { lt: cutoff }, status: { notIn: ['SUSPENDED', 'LOCKED'] } },
    select: { id: true, fullName: true, email: true, phone: true },
  })

  for (const user of victims) {
    await prisma.user.update({
      where: { id: user.id },
      data: { status: 'SUSPENDED', suspendedAt: new Date(), suspensionReason: 'No first sign-in within 3 days.' },
    })
    await prisma.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: 'NEVER_LOGGED_IN' } })
    await prisma.securityEvent.create({
      data: { userId: user.id, actorId: 'system', eventType: 'AUTO_SUSPENDED_NO_LOGIN', severity: 'MEDIUM', resource: 'User', resourceId: user.id },
    })
    await notify({
      userId: user.id,
      title: 'Account suspended',
      message: 'Your account was suspended because it was never signed into within 3 days of creation. Contact support to reactivate it.',
      type: 'INFO',
      push: true,
    })
  }

  return { suspended: victims.length }
}

/** Spec: 90 days overdue escalates to the admin as a likely default. */
export async function runDefaultJob() {
  const now = new Date()
  const cutoff = new Date(now.getTime() - config.defaultAfterDays * 86_400_000)

  const candidates = await prisma.loan.findMany({
    where: {
      status: { in: ['ACTIVE', 'OVERDUE'] },
      outstandingBalance: { gt: 0n },
      schedules: { some: { status: 'OVERDUE', dueDate: { lt: cutoff } } },
    },
    include: { client: { select: { fullName: true, email: true, phone: true } }, schedules: { where: { status: 'OVERDUE' }, orderBy: { dueDate: 'asc' }, take: 1 } },
  })

  let flagged = 0
  for (const loan of candidates) {
    const oldest = loan.schedules[0]
    if (!oldest) continue

    if (loan.status !== 'DEFAULTED') {
      await prisma.loan.update({ where: { id: loan.id }, data: { status: 'DEFAULTED', defaultedAt: new Date() } })
      await prisma.auditLog.create({
        data: { userId: loan.clientId, actorId: 'system', action: 'LOAN_FLAGGED_DEFAULT', entityType: 'Loan', entityId: loan.id, metadata: { daysOverdue: daysBetween(oldest.dueDate, now) } },
      })
      flagged += 1
    }

    const days = daysBetween(oldest.dueDate, now)
    const admins = await prisma.user.findMany({ where: { role: { in: ['LOAN_ADMIN', 'SECURITY_ADMIN'] }, status: 'ACTIVE' }, select: { id: true } })
    await Promise.all(admins.map((admin) => notify({
      userId: admin.id,
      title: `${loan.loanNumber} is ${days} days overdue (defaulted)`,
      message: `${loan.client.fullName ?? 'A client'} has RWF ${Number(loan.outstandingBalance).toLocaleString()} outstanding on ${loan.loanNumber}, first missed installment due ${oldest.dueDate.toDateString()}.`,
      type: 'OVERDUE',
      loanId: loan.id,
    })))

    await notify({
      userId: loan.clientId,
      title: 'Loan flagged as defaulted',
      message: `Loan ${loan.loanNumber} is ${days} days past due and has been flagged as DEFAULTED. Contact support to arrange settlement.`,
      type: 'OVERDUE',
      loanId: loan.id,
      push: true,
    })
  }

  return { defaulted: flagged }
}

export async function runAllJobs() {
  return {
    overdue: await runOverdueJob(),
    completion: await runCompletionSweep(),
    reminders: await runReminderJob(),
    suspension: await runSuspensionJob(),
    default: await runDefaultJob(),
  }
}
