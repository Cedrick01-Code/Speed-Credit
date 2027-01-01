import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../prisma.js'
import { ApiError, ok, wrap } from '../http.js'
import { currentUser, requireAuth, requireRole } from '../auth.js'
import { toFrancs } from '../money.js'
import { buildSchedule, daysBetween, installmentsForTerm } from '../services/schedule.js'
import { allocatePayment, idempotent } from '../services/ledger.js'
import { notify } from '../services/notifications.js'
import { send as sendMessage } from '../services/messaging.js'
import { whatsappServiceRequest } from '../services/whatsappBridge.js'
import { getFile } from '../services/storage.js'

const router = Router()
router.use(requireAuth(), requireRole('LOAN_ADMIN'))

const ADMIN_ROLES = ['LOAN_ADMIN', 'SECURITY_ADMIN']

router.get('/dashboard', wrap(async (_req, res) => {
  const [loans, clients, overdueSchedules, transactions] = await Promise.all([
    prisma.loan.findMany({
      select: {
        status: true, principalAmount: true, outstandingBalance: true,
        totalPaid: true, totalInterest: true, totalPenalties: true,
      },
    }),
    prisma.user.count({ where: { role: 'CLIENT' } }),
    prisma.loanSchedule.findMany({
      where: { status: 'OVERDUE' },
      select: { loanId: true },
    }),
    prisma.loanTransaction.groupBy({ by: ['type'], _sum: { amount: true } }),
  ])

  const sum = (pick: (l: (typeof loans)[number]) => bigint) =>
    loans.reduce((acc, l) => acc + pick(l), 0n)

  ok(res, {
    totalClients: clients,
    activeLoans: loans.filter((l) => l.status === 'ACTIVE').length,
    pendingLoans: loans.filter((l) => ['APPROVED', 'PENDING_REVIEW', 'APPLICATION'].includes(l.status)).length,
    completedLoans: loans.filter((l) => l.status === 'COMPLETED').length,
    overdueLoans: new Set(overdueSchedules.map((s) => s.loanId)).size,
    totalLoaned: sum((l) => l.principalAmount),
    totalRepaid: sum((l) => l.totalPaid),
    totalOutstanding: sum((l) => l.outstandingBalance),
    totalInterest: sum((l) => l.totalInterest),
    totalPenalties: sum((l) => l.totalPenalties),
    disbursements: transactions.find((t) => t.type === 'DISBURSEMENT')?._sum.amount ?? 0n,
  })
}))

router.get('/clients', wrap(async (req, res) => {
  const search = req.query.search ? String(req.query.search) : ''
  const rows = await prisma.user.findMany({
    where: {
      role: 'CLIENT',
      ...(search
        ? {
            OR: [
              { fullName: { contains: search } },
              { email: { contains: search } },
              { phone: { contains: search } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true, fullName: true, email: true, phone: true, nationalId: true,
      address: true, status: true, createdAt: true, lastLoginAt: true, firstLoginAt: true,
      _count: { select: { loans: true } },
    },
  })
  ok(res, rows)
}))

router.get('/clients/:clientId', wrap(async (req, res) => {
  const client = await prisma.user.findFirst({
    where: { id: req.params.clientId, role: 'CLIENT' },
    select: {
      id: true, fullName: true, email: true, phone: true, nationalId: true, address: true,
      status: true, createdAt: true, lastLoginAt: true, suspensionReason: true, suspendedAt: true,
      loans: { orderBy: { createdAt: 'desc' }, include: { schedules: true } },
      paymentSubmissions: { orderBy: { createdAt: 'desc' }, take: 20 },
      applications: { orderBy: { createdAt: 'desc' } },
    },
  })
  if (!client) throw new ApiError(404, 'Client not found.')
  ok(res, client)
}))

router.get('/applications', wrap(async (_req, res) => {
  const rows = await prisma.loanApplication.findMany({
    where: { status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } },
    orderBy: { createdAt: 'desc' },
    include: { client: { select: { id: true, fullName: true, email: true, phone: true, status: true } } },
  })
  ok(res, rows)
}))

router.get('/applications/rejected', wrap(async (_req, res) => {
  const rows = await prisma.loanApplication.findMany({
    where: { status: 'REJECTED' },
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: { client: { select: { id: true, fullName: true, email: true, phone: true, status: true } } },
  })
  ok(res, rows)
}))

router.post('/applications/:id/reject', wrap(async (req, res) => {
  const actor = currentUser(req)
  const parsed = z.object({ reason: z.string().min(3, 'Give a reason.') }).parse(req.body)

  const application = await prisma.loanApplication.findUnique({ where: { id: req.params.id } })
  if (!application) throw new ApiError(404, 'Application not found.')
  if (application.status === 'APPROVED') throw new ApiError(400, 'Already approved.')

  const updated = await prisma.loanApplication.update({
    where: { id: application.id },
    data: { status: 'REJECTED', reviewNote: parsed.reason, reviewedBy: actor.sub, reviewedAt: new Date() },
  })

  await notify({
    userId: application.clientId,
    title: 'Loan application rejected',
    message: `Your application ${application.reference} was not approved. Reason: ${parsed.reason}`,
    type: 'INFO',
    push: true,
  })
  await prisma.auditLog.create({
    data: { userId: application.clientId, actorId: actor.sub, action: 'APPLICATION_REJECTED', entityType: 'LoanApplication', entityId: application.id, ipAddress: req.ip, metadata: { reason: parsed.reason } },
  })
  ok(res, updated)
}))

/**
 * Approval is where the terms get set, so the schedule is generated from
 * server-held numbers only - never from anything the client sent.
 */
router.post('/applications/:id/approve', wrap(async (req, res) => {
  const actor = currentUser(req)
  const parsed = z.object({
    interestRate: z.number().min(0).max(100, 'Interest rate must be between 0 and 100.'),
    interestMethod: z.enum(['FLAT', 'REDUCING_BALANCE']).default('REDUCING_BALANCE'),
    penaltyRate: z.number().min(0).max(100).default(0),
    paymentFrequency: z.enum(['WEEKLY', 'BIWEEKLY', 'MONTHLY']).default('MONTHLY'),
    startDate: z.coerce.date().optional(),
  }).parse(req.body)

  const application = await prisma.loanApplication.findUnique({ where: { id: req.params.id } })
  if (!application) throw new ApiError(404, 'Application not found.')
  if (application.status === 'APPROVED') throw new ApiError(409, 'Application already approved.')
  if (application.kycStatus !== 'VERIFIED') {
    throw new ApiError(400, `KYC must pass before approval. ${application.kycMessage ?? ''}`.trim())
  }
  if (application.repaymentPeriod > 6) throw new ApiError(400, 'Maximum repayment period is 6 months.')

  const existing = await prisma.loan.findFirst({ where: { applicationId: application.id } })
  if (existing) throw new ApiError(409, 'A loan was already created from this application.')

  const start = parsed.startDate ?? new Date()
  const principal = application.principalAmount
  const rows = buildSchedule({
    principal,
    interestRate: parsed.interestRate,
    interestMethod: parsed.interestMethod,
    periods: installmentsForTerm(application.repaymentPeriod, parsed.paymentFrequency),
    frequency: parsed.paymentFrequency,
    startDate: start,
  })

  const totalInterest = rows.reduce((acc, r) => acc + r.interestAmount, 0n)
  const year = start.getUTCFullYear()
  const count = await prisma.loan.count({ where: { createdAt: { gte: new Date(Date.UTC(year, 0, 1)) } } })
  const loanNumber = `SC-${year}-${String(count + 1).padStart(4, '0')}`

  const loan = await prisma.$transaction(async (tx) => {
    const created = await tx.loan.create({
      data: {
        loanNumber,
        clientId: application.clientId,
        applicationId: application.id,
        principalAmount: principal,
        interestRate: parsed.interestRate,
        interestMethod: parsed.interestMethod,
        repaymentPeriod: application.repaymentPeriod,
        paymentFrequency: parsed.paymentFrequency,
        penaltyRate: parsed.penaltyRate,
        startDate: start,
        endDate: rows[rows.length - 1].dueDate,
        status: 'APPROVED',
        totalInterest,
        outstandingBalance: principal + totalInterest,
        approvedBy: actor.sub,
        approvedAt: new Date(),
        schedules: {
          create: rows.map((r) => ({
            installmentNumber: r.installmentNumber,
            dueDate: r.dueDate,
            amountDue: r.amountDue,
            principalAmount: r.principalAmount,
            interestAmount: r.interestAmount,
            remainingBalance: r.amountDue,
            status: 'UPCOMING',
          })),
        },
      },
      include: { schedules: true },
    })

    await tx.loanApplication.update({
      where: { id: application.id },
      data: { status: 'APPROVED', reviewedBy: actor.sub, reviewedAt: new Date() },
    })

    return created
  })

  await notify({
    userId: application.clientId,
    title: 'Loan approved',
    message: `Loan ${loanNumber} for RWF ${Number(principal).toLocaleString()} is approved at ${parsed.interestRate}% over ${application.repaymentPeriod} periods.`,
    type: 'LOAN_APPROVED',
    loanId: loan.id,
    push: true,
  })
  await prisma.auditLog.create({
    data: { userId: application.clientId, actorId: actor.sub, action: 'LOAN_APPROVED', entityType: 'Loan', entityId: loan.id, ipAddress: req.ip, metadata: { interestRate: parsed.interestRate, penaltyRate: parsed.penaltyRate } },
  })

  ok(res, loan, 201)
}))

router.get('/loans', wrap(async (_req, res) => {
  const rows = await prisma.loan.findMany({
    orderBy: { createdAt: 'desc' },
    include: { client: { select: { id: true, fullName: true, email: true, phone: true } } },
  })
  ok(res, rows)
}))

router.get('/loans/:loanId', wrap(async (req, res) => {
  const loan = await prisma.loan.findUnique({
    where: { id: req.params.loanId },
    include: {
      client: { select: { id: true, fullName: true, email: true, phone: true } },
      schedules: { orderBy: { installmentNumber: 'asc' } },
      transactions: { orderBy: { createdAt: 'asc' } },
      payments: { orderBy: { createdAt: 'desc' } },
      application: true,
    },
  })
  if (!loan) throw new ApiError(404, 'Loan not found.')
  ok(res, loan)
}))

/** Money only leaves the system once the admin records the disbursement. */
router.post('/loans/:loanId/disburse', wrap(async (req, res) => {
  const actor = currentUser(req)
  const loan = await prisma.loan.findUnique({ where: { id: req.params.loanId } })
  if (!loan) throw new ApiError(404, 'Loan not found.')
  if (loan.status !== 'APPROVED') throw new ApiError(400, 'Only an approved, undisbursed loan can be disbursed.')

  const updated = await prisma.$transaction(async (tx) => {
    const disbursed = await tx.loan.update({
      where: { id: loan.id },
      data: { status: 'ACTIVE', disbursedAt: new Date(), disbursedBy: actor.sub },
    })
    await tx.loanTransaction.create({
      data: {
        loanId: loan.id,
        type: 'DISBURSEMENT',
        amount: loan.principalAmount,
        reference: `DISB-${loan.loanNumber}`,
        reason: 'Loan funds released',
        idempotencyKey: `disburse:${loan.id}`,
        createdBy: actor.sub,
      },
    })
    return disbursed
  })

  await notify({
    userId: loan.clientId,
    title: 'Loan disbursed',
    message: `RWF ${Number(loan.principalAmount).toLocaleString()} for ${loan.loanNumber} has been released.`,
    type: 'LOAN_APPROVED',
    loanId: loan.id,
    push: true,
  })
  await prisma.auditLog.create({
    data: { userId: loan.clientId, actorId: actor.sub, action: 'LOAN_DISBURSED', entityType: 'Loan', entityId: loan.id, ipAddress: req.ip },
  })
  ok(res, updated)
}))

router.get('/payment-evidence', wrap(async (req, res) => {
  const page = Math.max(1, Number(req.query.page ?? 1))
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20)))
  const where = {
    ...(req.query.status ? { status: String(req.query.status) as any } : {}),
    ...(req.query.loanId ? { loanId: String(req.query.loanId) } : {}),
    ...(req.query.clientId ? { clientId: String(req.query.clientId) } : {}),
  }

  const [rows, total] = await Promise.all([
    prisma.paymentSubmission.findMany({
      where,
      include: {
        loan: { select: { loanNumber: true } },
        client: { select: { fullName: true, email: true, phone: true } },
        schedule: { select: { installmentNumber: true, dueDate: true, amountDue: true, remainingBalance: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.paymentSubmission.count({ where }),
  ])

  res.json({
    status: 'success',
    data: JSON.parse(JSON.stringify(rows, (_k, v) => (typeof v === 'bigint' ? Number(v) : v))),
    pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
  })
}))

/** Admin evidence access is allowed only for files attached to a payment record. */
router.get('/payment-evidence/file/:filename', wrap(async (req, res) => {
  const key = String(req.params.filename)
  const record = await prisma.fileRecord.findUnique({ where: { storageKey: key } })
  if (!record) throw new ApiError(404, 'Evidence file not found.')
  const linkedSubmission = await prisma.paymentSubmission.findFirst({
    where: { evidenceUrl: { endsWith: key } },
    select: { id: true },
  })
  if (!linkedSubmission) throw new ApiError(404, 'Evidence file is not attached to a payment.')
  const file = await getFile(key)
  if (!file) throw new ApiError(404, 'Evidence file is no longer available.')
  res.setHeader('content-type', record.mimeType)
  res.setHeader('content-disposition', `inline; filename="${record.fileName.replace(/["\r\n]/g, '')}"`)
  file.stream.pipe(res)
}))

router.post('/payment-evidence/:submissionId/approve', wrap(async (req, res) => {
  const actor = currentUser(req)
  const submissionId = req.params.submissionId

  const result = await idempotent({
    key: req.headers['idempotency-key'] as string ?? `approve:${actor.sessionId}:${submissionId}`,
    userId: actor.sub,
    scope: 'approve-evidence',
    payload: { submissionId },
    run: async () => {
      const submission = await prisma.paymentSubmission.findUnique({
        where: { id: submissionId },
        include: { loan: true, schedule: true },
      })
      if (!submission) throw new ApiError(404, 'Submission not found.')
      if (!['PENDING_REVIEW', 'RESUBMITTED'].includes(submission.status)) {
        throw new ApiError(400, 'That submission is not awaiting review.')
      }

      const applied = await prisma.$transaction(async (tx) => {
        const out = await allocatePayment({
          tx,
          loanId: submission.loanId,
          targetScheduleId: submission.scheduleId,
          amount: submission.amount,
          reference: `${submission.id}`,
          actorId: actor.sub,
          reason: `Payment approved from evidence ${submission.id}`,
        })
        await tx.paymentSubmission.update({
          where: { id: submission.id },
          data: { status: 'APPROVED', reviewedAt: new Date(), reviewedBy: actor.sub },
        })
        return out
      })

      await notify({
        userId: submission.clientId,
        title: 'Payment evidence approved',
        message: `RWF ${Number(applied.appliedTotal).toLocaleString()} was recorded against loan ${submission.loan.loanNumber}.`,
        type: 'PAYMENT_RECEIVED',
        loanId: submission.loanId,
        push: true,
      })
      await prisma.auditLog.create({
        data: { userId: submission.clientId, actorId: actor.sub, action: 'PAYMENT_EVIDENCE_APPROVED', entityType: 'PaymentSubmission', entityId: submission.id, ipAddress: req.ip, metadata: { amount: String(submission.amount) } },
      })

      return { ...applied, submissionId: submission.id, amount: Number(submission.amount) }
    },
  })

  ok(res, result)
}))

router.post('/payment-evidence/:submissionId/reject', wrap(async (req, res) => {
  const actor = currentUser(req)
  const parsed = z.object({ reason: z.string().min(3, 'A rejection reason is required.') }).parse(req.body)

  const submission = await prisma.paymentSubmission.findUnique({
    where: { id: req.params.submissionId },
    include: { loan: true, schedule: true },
  })
  if (!submission) throw new ApiError(404, 'Submission not found.')
  if (!['PENDING_REVIEW', 'RESUBMITTED'].includes(submission.status)) {
    throw new ApiError(400, 'That submission is not awaiting review.')
  }

  // Reverting the hold only makes sense if this submission was what created it.
  const otherPending = await prisma.paymentSubmission.findFirst({
    where: { scheduleId: submission.scheduleId, id: { not: submission.id }, status: { in: ['PENDING_REVIEW', 'RESUBMITTED'] } },
  })

  await prisma.$transaction(async (tx) => {
    await tx.paymentSubmission.update({
      where: { id: submission.id },
      data: { status: 'REJECTED', reviewedAt: new Date(), reviewedBy: actor.sub, rejectionReason: parsed.reason },
    })

    if (!otherPending && submission.schedule.status === 'PAYMENT_UNDER_REVIEW') {
      const overdue = submission.schedule.dueDate < new Date() && submission.schedule.remainingBalance > 0n
      const partial = submission.schedule.amountPaid > 0n
      await tx.loanSchedule.update({
        where: { id: submission.scheduleId },
        data: { status: overdue ? 'OVERDUE' : partial ? 'PARTIALLY_PAID' : 'DUE' },
      })
    }
  })

  await notify({
    userId: submission.clientId,
    title: 'Payment evidence rejected',
    message: `Evidence for ${submission.loan.loanNumber} installment #${submission.schedule.installmentNumber} was rejected. Reason: ${parsed.reason}`,
    type: 'INFO',
    loanId: submission.loanId,
    push: true,
  })
  await prisma.auditLog.create({
    data: { userId: submission.clientId, actorId: actor.sub, action: 'PAYMENT_EVIDENCE_REJECTED', entityType: 'PaymentSubmission', entityId: submission.id, ipAddress: req.ip, metadata: { reason: parsed.reason } },
  })

  ok(res, { rejected: true })
}))

router.get('/overdue', wrap(async (_req, res) => {
  const now = new Date()
  const rows = await prisma.loanSchedule.findMany({
    where: {
      status: { in: ['OVERDUE', 'DUE', 'PARTIALLY_PAID'] },
      dueDate: { lt: now },
      loan: { status: { in: ['ACTIVE', 'OVERDUE', 'DEFAULTED'] } },
    },
    include: {
      loan: { include: { client: { select: { fullName: true, email: true, phone: true } } } },
      paymentSubmissions: { where: { status: { in: ['PENDING_REVIEW', 'RESUBMITTED'] } }, take: 1 },
    },
    orderBy: { dueDate: 'asc' },
  })

  // A client who paid on or before the due date is under review, not overdue.
  const filtered = rows.filter((s) => {
    const pending = s.paymentSubmissions[0]
    if (!pending) return true
    return pending.paymentDate > s.dueDate
  })

  ok(res, filtered.map((s) => ({
    id: s.id,
    loanId: s.loanId,
    loanNumber: s.loan.loanNumber,
    clientName: s.loan.client.fullName,
    clientEmail: s.loan.client.email,
    clientPhone: s.loan.client.phone,
    installmentNumber: s.installmentNumber,
    dueDate: s.dueDate,
    amountDue: s.amountDue,
    remainingBalance: s.remainingBalance,
    penaltyAmount: s.penaltyAmount,
    status: s.status,
    daysOverdue: daysBetween(s.dueDate, now),
    hasPendingReview: s.paymentSubmissions.length > 0,
  })))
}))

router.post('/repayments/adjust', wrap(async (req, res) => {
  const actor = currentUser(req)
  const parsed = z.object({
    loanId: z.string().min(1),
    amount: z.number().positive(),
    reason: z.string().trim().min(3),
    type: z.enum(['ADJUSTMENT', 'REVERSAL']).default('ADJUSTMENT'),
  }).parse(req.body)

  const loan = await prisma.loan.findUnique({ where: { id: parsed.loanId } })
  if (!loan) throw new ApiError(404, 'Loan not found.')
  const amount = toFrancs(parsed.amount)
  if (amount <= 0n) throw new ApiError(400, 'Enter an amount greater than zero.')
  if (parsed.type === 'REVERSAL' && amount > loan.totalPaid) {
    throw new ApiError(400, 'A reversal cannot exceed the amount actually repaid on this loan.')
  }

  const reference = `ADJ-${new Date().toISOString()}`
  const result = await prisma.$transaction(async (tx) => {
    let created
    if (parsed.type === 'REVERSAL') {
      // Restore the most recently paid installments first. This makes the
      // schedule, outstanding balance and repayment history agree again.
      const schedules = await tx.loanSchedule.findMany({
        where: { loanId: loan.id, amountPaid: { gt: 0n } },
        orderBy: { installmentNumber: 'desc' },
      })
      let left = amount
      const reversals = []
      for (const schedule of schedules) {
        if (left <= 0n) break
        const reversed = left < schedule.amountPaid ? left : schedule.amountPaid
        const newPaid = schedule.amountPaid - reversed
        const newRemaining = schedule.remainingBalance + reversed
        const now = new Date()
        const status = newRemaining === 0n
          ? 'PAID'
          : newPaid > 0n
            ? 'PARTIALLY_PAID'
            : schedule.dueDate < now
              ? 'OVERDUE'
              : schedule.dueDate > now
                ? 'UPCOMING'
                : 'DUE'
        await tx.loanSchedule.update({
          where: { id: schedule.id },
          data: {
            amountPaid: newPaid,
            remainingBalance: newRemaining,
            status,
            paidAt: status === 'PAID' ? schedule.paidAt : null,
          },
        })
        reversals.push(await tx.loanTransaction.create({
          data: {
            loanId: loan.id,
            scheduleId: schedule.id,
            type: 'REVERSAL',
            amount: reversed,
            reason: parsed.reason,
            reference,
            createdBy: actor.sub,
          },
        }))
        left -= reversed
      }
      if (left > 0n) throw new ApiError(400, 'The requested reversal exceeds the remaining allocated repayments.')
      await tx.loan.update({
        where: { id: loan.id },
        data: {
          outstandingBalance: { increment: amount },
          totalPaid: { decrement: amount },
          ...(loan.status === 'COMPLETED' ? { status: 'ACTIVE' } : {}),
        },
      })
      created = reversals[0]
    } else {
      created = await tx.loanTransaction.create({
        data: {
          loanId: loan.id,
          type: 'ADJUSTMENT',
          amount,
          reason: parsed.reason,
          reference,
          createdBy: actor.sub,
        },
      })
      await tx.loan.update({
        where: { id: loan.id },
        data: {
          outstandingBalance: { decrement: amount },
          totalPaid: { increment: amount },
        },
      })
    }
    return created
  })

  if (parsed.type === 'REVERSAL') {
    await notify({
      userId: loan.clientId,
      title: 'Loan payment reversed',
      message: `A payment reversal of RWF ${Number(amount).toLocaleString()} was recorded for loan ${loan.loanNumber}. Reason: ${parsed.reason}. Your loan balance and affected installments have been restored. Please review your updated repayment schedule or contact SpeedCredit if you believe this is incorrect.`,
      type: 'PAYMENT_REVERSED',
      loanId: loan.id,
      entityType: 'LoanTransaction',
      entityId: result.id,
      push: true,
    })
  }

  await prisma.auditLog.create({
    data: {
      userId: loan.clientId,
      actorId: actor.sub,
      action: parsed.type === 'REVERSAL' ? 'PAYMENT_REVERSED' : 'LEDGER_ADJUSTMENT',
      entityType: 'Loan',
      entityId: loan.id,
      ipAddress: req.ip,
      metadata: { amount: String(amount), reason: parsed.reason, reference },
    },
  })
  ok(res, { ...result, amount, reference }, 201)
}))

router.get('/messages', wrap(async (_req, res) => {
  let rows = await prisma.clientMessage.findMany({
    orderBy: [{ read: 'asc' }, { createdAt: 'desc' }],
    include: { replies: { orderBy: { createdAt: 'asc' } } },
  })
  const pendingWhatsApp = rows.flatMap((message) => message.replies)
    .filter((reply) => reply.channel === 'WHATSAPP' && reply.provider === 'whatsapp-web-service' && reply.status === 'SENT' && reply.providerRef)
    .slice(-100)
  if (pendingWhatsApp.length) {
    await Promise.all(pendingWhatsApp.map(async (reply) => {
      try {
        const result = await whatsappServiceRequest(`/message-status/${encodeURIComponent(reply.providerRef!)}`)
        if (result.state === 'DELIVERED' || result.state === 'READ') {
          await prisma.clientMessageReply.update({
            where: { id: reply.id },
            data: { status: result.state, ...(result.state === 'DELIVERED' ? { deliveredAt: new Date(result.updatedAt ?? Date.now()) } : { readAt: new Date(result.updatedAt ?? Date.now()), deliveredAt: reply.deliveredAt ?? new Date() }) },
          })
        }
      } catch { /* WhatsApp is offline: keep the last known status and load messages normally. */ }
    }))
    rows = await prisma.clientMessage.findMany({
      orderBy: [{ read: 'asc' }, { createdAt: 'desc' }],
      include: { replies: { orderBy: { createdAt: 'asc' } } },
    })
  }
  ok(res, rows)
}))

router.post('/messages/:id/replies', wrap(async (req, res) => {
  const actor = currentUser(req)
  const parsed = z.object({
    channel: z.enum(['EMAIL', 'WHATSAPP']),
    body: z.string().trim().min(1).max(4000),
  }).parse(req.body)
  const message = await prisma.clientMessage.findUnique({ where: { id: req.params.id } })
  if (!message) throw new ApiError(404, 'Message not found.')
  const target = parsed.channel === 'EMAIL' ? message.email : message.phone
  if (!target) throw new ApiError(400, `This message has no ${parsed.channel === 'EMAIL' ? 'email address' : 'phone number'} to reply to.`)

  const reply = await prisma.clientMessageReply.create({
    data: { messageId: message.id, actorId: actor.sub, channel: parsed.channel, body: parsed.body },
  })
  const delivery = await sendMessage(parsed.channel, {
    to: target,
    subject: parsed.channel === 'EMAIL' ? `Re: ${message.subject || 'Your message to Speed Credit'}` : undefined,
    body: parsed.body,
    requestId: reply.id,
  })
  const updated = await prisma.clientMessageReply.update({
    where: { id: reply.id },
    data: {
      status: delivery.ok ? 'SENT' : delivery.skipped ? 'SKIPPED' : 'FAILED',
      provider: delivery.provider,
      providerRef: delivery.reference,
      deliveryError: delivery.error,
      sentAt: delivery.ok ? new Date() : null,
    },
  })
  await prisma.clientMessage.update({ where: { id: message.id }, data: { read: true } })
  await prisma.auditLog.create({
    data: {
      actorId: actor.sub, action: 'CLIENT_MESSAGE_REPLIED', entityType: 'ClientMessage', entityId: message.id,
      ipAddress: req.ip, metadata: { channel: parsed.channel, deliveryStatus: updated.status, provider: updated.provider },
    },
  })
  console.info(`[message-reply] message=${message.id} channel=${parsed.channel} provider=${updated.provider} status=${updated.status}${updated.deliveryError ? ` error=${updated.deliveryError}` : ''}`)
  ok(res, { ...updated, accepted: delivery.ok }, 201)
}))

router.delete('/messages/:id', wrap(async (req, res) => {
  const actor = currentUser(req)
  const deleted = await prisma.clientMessage.deleteMany({ where: { id: req.params.id } })
  if (deleted.count === 0) throw new ApiError(404, 'Message not found.')
  await prisma.auditLog.create({
    data: { actorId: actor.sub, action: 'MESSAGE_DELETED', entityType: 'ClientMessage', entityId: req.params.id, ipAddress: req.ip },
  })
  ok(res, { deleted: true })
}))

router.post('/messages/:id/read', wrap(async (req, res) => {
  const changed = await prisma.clientMessage.updateMany({ where: { id: req.params.id }, data: { read: true } })
  if (!changed.count) throw new ApiError(404, 'Message not found.')
  ok(res, { read: true })
}))

router.get('/repayments', wrap(async (_req, res) => {
  const rows = await prisma.loanTransaction.findMany({
    where: { type: { in: ['REPAYMENT', 'PENALTY', 'ADJUSTMENT', 'REVERSAL'] } },
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: { loan: { select: { loanNumber: true, clientId: true } } },
  })
  ok(res, rows)
}))

export { ADMIN_ROLES }
export default router
