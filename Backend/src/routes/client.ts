import { Router } from 'express'
import crypto from 'node:crypto'
import multer from 'multer'
import { z } from 'zod'
import { config } from '../config.js'
import { prisma } from '../prisma.js'
import { ApiError, ok, wrap } from '../http.js'
import { currentUser, requireAuth } from '../auth.js'
import { toFrancs } from '../money.js'
import { runKyc } from '../services/kyc.js'
import { notify } from '../services/notifications.js'
import { idempotent } from '../services/ledger.js'
import { daysBetween } from '../services/schedule.js'
import { saveFile, getFile } from '../services/storage.js'
import { getSecurityPolicy } from '../services/securityPolicy.js'
import { toPdf, type ReportTable } from '../services/exporters.js'

const router = Router()
router.use(requireAuth())

/** Loan applications must never exceed the six-month repayment ceiling. */
export const MAX_REPAYMENT_PERIODS = 6

const evidenceUpload = multer.memoryStorage()
async function uploadEvidence(req: any, res: any, next: any) {
  try {
    const policy = await getSecurityPolicy()
    const parser = multer({
      storage: evidenceUpload,
      limits: { fileSize: Math.min(config.maxUploadBytes, policy.maxUploadSizeMb * 1024 * 1024) },
      fileFilter: (_req, file, cb) => policy.allowedUploadMimeTypes.includes(file.mimetype as any)
        ? cb(null, true)
        : cb(new ApiError(400, 'This evidence file type is not allowed.')),
    }).single('evidence')
    parser(req, res, next)
  } catch (error) { next(error) }
}

function hasAllowedEvidenceSignature(buffer: Buffer, mimeType: string): boolean {
  if (mimeType === 'image/jpeg') return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  if (mimeType === 'image/png') return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  if (mimeType === 'application/pdf') return buffer.subarray(0, 5).toString('ascii') === '%PDF-'
  return false
}

const applicationSchema = z
  .object({
    fullName: z.string().min(2, 'Full name is required.'),
    nationalId: z.string().min(5, 'A valid national ID is required.'),
    address: z.string().min(3, 'Address is required.').optional(),
    phone: z.string().min(7).optional(),
    email: z.string().email().optional(),
    amount: z.number().positive('Amount must be greater than zero.'),
    repaymentPeriod: z.number().int().min(1),
    paymentFrequency: z.enum(['WEEKLY', 'BIWEEKLY', 'MONTHLY']).default('MONTHLY'),
    purpose: z.string().max(400).optional(),
  })
  .refine((d) => d.repaymentPeriod <= MAX_REPAYMENT_PERIODS, {
    message: `Maximum repayment period is ${MAX_REPAYMENT_PERIODS} months.`,
    path: ['repaymentPeriod'],
  })
  // KYC compares what was applied with what the account was opened with, so the
  // borrower has to restate one of those contacts rather than inherit it silently.
  .refine((d) => Boolean(d.phone || d.email), {
    message: 'Confirm the phone number or email registered on your account.',
    path: ['phone'],
  })

function requireClient(req: any) {
  const actor = currentUser(req)
  if (actor.role !== 'CLIENT') throw new ApiError(403, 'Client portal only.')
  return actor
}

router.get('/profile', wrap(async (req, res) => {
  const actor = requireClient(req)
  const user = await prisma.user.findUnique({
    where: { id: actor.sub },
    select: {
      id: true, fullName: true, email: true, phone: true, nationalId: true, address: true,
      status: true, role: true, emailVerified: true, phoneVerified: true, createdAt: true,
      lastLoginAt: true, firstLoginAt: true,
      recoveryContacts: { select: { id: true, type: true, value: true, verified: true } },
    },
  })
  if (!user) throw new ApiError(404, 'User not found.')
  ok(res, user)
}))

router.get('/activity', wrap(async (req, res) => {
  const actor = requireClient(req)
  const rows = await prisma.auditLog.findMany({
    where: { OR: [{ userId: actor.sub }, { actorId: actor.sub }] },
    orderBy: { createdAt: 'desc' }, take: 250,
    select: { action: true, category: true, severity: true, outcome: true, ipAddress: true, deviceInfo: true, userAgent: true, createdAt: true },
  })
  ok(res, rows.map(({ userAgent, ...row }) => ({ ...row, deviceInfo: row.deviceInfo || (userAgent ? userAgent.slice(0, 180) : 'Device unavailable') })))
}))

router.get('/activity/export', wrap(async (req, res) => {
  const actor = requireClient(req)
  const rows = await prisma.auditLog.findMany({
    where: { OR: [{ userId: actor.sub }, { actorId: actor.sub }] },
    orderBy: { createdAt: 'desc' }, take: 250,
    select: { action: true, category: true, severity: true, outcome: true, ipAddress: true, deviceInfo: true, userAgent: true, createdAt: true },
  })
  const table: ReportTable = {
    title: 'My account activity', subtitle: 'Recent account security and activity events', generatedAt: new Date(),
    columns: [{ key: 'createdAt', label: 'Date' }, { key: 'action', label: 'Activity' }, { key: 'outcome', label: 'Result' }, { key: 'ipAddress', label: 'IP address' }, { key: 'device', label: 'Device' }],
    rows: rows.map(({ userAgent, ...row }) => ({ ...row, device: row.deviceInfo || userAgent || 'Device unavailable' })),
  }
  const pdf = await toPdf(table)
  res.setHeader('content-type', 'application/pdf')
  res.setHeader('content-disposition', 'attachment; filename="my-account-activity.pdf"')
  res.send(pdf)
}))

router.put('/profile', wrap(async (req, res) => {
  const actor = requireClient(req)
  const parsed = z.object({
    fullName: z.string().min(2).optional(),
    nationalId: z.string().min(5).optional(),
    address: z.string().min(3).optional(),
  }).parse(req.body)

  const user = await prisma.user.update({
    where: { id: actor.sub },
    data: parsed,
    select: { id: true, fullName: true, email: true, phone: true, nationalId: true, address: true },
  })
  await prisma.auditLog.create({
    data: { userId: actor.sub, actorId: actor.sub, action: 'PROFILE_UPDATED', entityType: 'User', entityId: actor.sub, ipAddress: req.ip, metadata: { changedFields: Object.keys(parsed) } },
  })
  ok(res, user)
}))

/** Recovery contacts are what password reset is allowed to send codes to. */
router.post('/profile/recovery-contact', wrap(async (req, res) => {
  const actor = requireClient(req)
  const parsed = z.object({
    type: z.enum(['EMAIL', 'PHONE']),
    value: z.string().min(5),
  }).parse(req.body)

  const user = await prisma.user.findUnique({ where: { id: actor.sub } })
  if (!user) throw new ApiError(404, 'User not found.')

  const contact = await prisma.recoveryContact.upsert({
    where: { userId_type_value: { userId: actor.sub, type: parsed.type, value: parsed.value } },
    update: {},
    create: { userId: actor.sub, type: parsed.type, value: parsed.value },
  })

  const issued = await (await import('../services/codes.js')).issueCode({
    userId: actor.sub,
    target: parsed.value,
    purpose: 'SIGNUP_VERIFICATION',
    channel: parsed.type === 'EMAIL' ? 'EMAIL' : 'SMS',
    label: 'recovery contact verification',
  })

  ok(res, { contact, delivered: issued.delivered }, 201)
}))

router.post('/profile/contact-change/request', wrap(async (req, res) => {
  const actor = requireClient(req)
  const parsed = z.object({ type: z.enum(['EMAIL', 'PHONE']), value: z.string().min(5).max(254) }).superRefine((value, ctx) => {
    if (value.type === 'EMAIL' && !z.string().email().safeParse(value.value).success) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['value'], message: 'Enter a valid email address.' })
    if (value.type === 'PHONE' && !/^\+?[0-9 ()-]{7,20}$/.test(value.value)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['value'], message: 'Enter a valid phone number.' })
  }).parse(req.body)
  const user = await prisma.user.findUnique({ where: { id: actor.sub } })
  if (!user) throw new ApiError(404, 'User not found.')
  const current = parsed.type === 'EMAIL' ? user.phone : user.email
  const verified = parsed.type === 'EMAIL' ? user.phoneVerified : user.emailVerified
  if (!current || !verified) throw new ApiError(400, `A verified ${parsed.type === 'EMAIL' ? 'phone' : 'email'} contact is required to change this contact.`)
  const collision = await prisma.user.findFirst({ where: { id: { not: user.id }, OR: parsed.type === 'EMAIL' ? [{ email: parsed.value.toLowerCase() }] : [{ phone: parsed.value }] } })
  if (collision) throw new ApiError(409, 'That contact is already linked to another account.')
  const issued = await (await import('../services/codes.js')).issueCode({ userId: user.id, target: current, purpose: 'CONTACT_CHANGE', channel: parsed.type === 'EMAIL' ? 'SMS' : 'EMAIL', label: `${parsed.type === 'EMAIL' ? 'email' : 'phone'} change verification` })
  ok(res, { requested: true, delivered: issued.delivered, verifiedVia: parsed.type === 'EMAIL' ? 'existing phone' : 'existing email' })
}))

router.post('/profile/contact-change/confirm', wrap(async (req, res) => {
  const actor = requireClient(req)
  const parsed = z.object({ type: z.enum(['EMAIL', 'PHONE']), value: z.string().min(5).max(254), code: z.string().min(4).max(10) }).parse(req.body)
  const user = await prisma.user.findUnique({ where: { id: actor.sub } })
  if (!user) throw new ApiError(404, 'User not found.')
  const old = parsed.type === 'EMAIL' ? user.phone : user.email
  const verified = parsed.type === 'EMAIL' ? user.phoneVerified : user.emailVerified
  if (!old || !verified) throw new ApiError(400, 'The existing verification contact is unavailable.')
  await (await import('../services/codes.js')).consumeCode({ target: old, purpose: 'CONTACT_CHANGE', code: parsed.code })
  const collision = await prisma.user.findFirst({ where: { id: { not: user.id }, OR: parsed.type === 'EMAIL' ? [{ email: parsed.value.toLowerCase() }] : [{ phone: parsed.value }] } })
  if (collision) throw new ApiError(409, 'That contact is already linked to another account.')
  const updated = await prisma.user.update({ where: { id: actor.sub }, data: parsed.type === 'EMAIL' ? { email: parsed.value.toLowerCase(), emailVerified: false } : { phone: parsed.value, phoneVerified: false } })
  await prisma.auditLog.create({ data: { userId: actor.sub, actorId: actor.sub, action: 'PRIMARY_CONTACT_CHANGED', entityType: 'User', entityId: actor.sub, ipAddress: req.ip, metadata: { type: parsed.type } } })
  const newValue = parsed.type === 'EMAIL' ? updated.email! : updated.phone!
  const issued = await (await import('../services/codes.js')).issueCode({ userId: actor.sub, target: newValue, purpose: 'SIGNUP_VERIFICATION', channel: parsed.type === 'EMAIL' ? 'EMAIL' : 'SMS', label: 'new contact verification' })
  ok(res, { changed: true, email: updated.email, phone: updated.phone, verificationSent: issued.delivered })
}))

router.post('/profile/contact-change/verify-new', wrap(async (req, res) => {
  const actor = requireClient(req)
  const parsed = z.object({ type: z.enum(['EMAIL', 'PHONE']), code: z.string().min(4).max(10) }).parse(req.body)
  const user = await prisma.user.findUnique({ where: { id: actor.sub } })
  if (!user) throw new ApiError(404, 'User not found.')
  const target = parsed.type === 'EMAIL' ? user.email : user.phone
  if (!target) throw new ApiError(400, 'There is no contact to verify.')
  await (await import('../services/codes.js')).consumeCode({ target, purpose: 'SIGNUP_VERIFICATION', code: parsed.code })
  await prisma.user.update({ where: { id: actor.sub }, data: parsed.type === 'EMAIL' ? { emailVerified: true } : { phoneVerified: true } })
  ok(res, { verified: true })
}))

router.post('/recovery-contact/verify', wrap(async (req, res) => {
  const actor = requireClient(req)
  const { consumeCode } = await import('../services/codes.js')
  const parsed = z.object({ value: z.string().min(5), code: z.string().min(4).max(10) }).parse(req.body)

  await consumeCode({ target: parsed.value, purpose: 'SIGNUP_VERIFICATION', code: parsed.code })
  const contact = await prisma.recoveryContact.updateMany({
    where: { userId: actor.sub, value: parsed.value },
    data: { verified: true },
  })
  ok(res, { verified: contact.count > 0 })
}))

router.get('/applications', wrap(async (req, res) => {
  const actor = requireClient(req)
  const rows = await prisma.loanApplication.findMany({
    where: { clientId: actor.sub },
    orderBy: { createdAt: 'desc' },
    include: { loan: { select: { id: true, loanNumber: true, status: true } } },
  })
  ok(res, rows)
}))

router.post(
  '/applications',
  wrap(async (req, res) => {
    const actor = requireClient(req)
    const parsed = applicationSchema.parse(req.body)

    const user = await prisma.user.findUnique({ where: { id: actor.sub } })
    if (!user) throw new ApiError(404, 'User not found.')
    if (user.status !== 'ACTIVE') throw new ApiError(403, 'Verify your account before applying.')

    const kyc = await runKyc({
      fullName: parsed.fullName,
      nationalId: parsed.nationalId,
      phone: parsed.phone,
      email: parsed.email,
      registered: { fullName: user.fullName, phone: user.phone, email: user.email },
    })

    // A failed identity check closes the application immediately, so it must not
    // block the borrower from re-applying with the correct details. Only an
    // application that actually reached review counts as "open".
    const open = await prisma.loanApplication.findFirst({
      where: { clientId: actor.sub, status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } },
    })
    if (open && open.kycStatus === 'VERIFIED') throw new ApiError(409, 'You already have an application under review.')

    const application = await prisma.loanApplication.create({
      data: {
        reference: `APP-${Date.now().toString(36).toUpperCase()}`,
        clientId: actor.sub,
        fullName: parsed.fullName,
        nationalId: parsed.nationalId,
        phone: parsed.phone ?? user.phone,
        email: parsed.email ?? user.email,
        address: parsed.address ?? user.address,
        principalAmount: toFrancs(parsed.amount),
        repaymentPeriod: parsed.repaymentPeriod,
        paymentFrequency: parsed.paymentFrequency,
        purpose: parsed.purpose,
        status: kyc.verified ? 'UNDER_REVIEW' : 'REJECTED',
        reviewNote: kyc.verified ? null : `Auto-rejected: ${kyc.message}`,
        reviewedAt: kyc.verified ? null : new Date(),
        kycStatus: kyc.verified ? 'VERIFIED' : 'FAILED',
        kycProvider: kyc.provider,
        kycReference: kyc.reference,
        kycMessage: kyc.message,
      },
    })

    if (parsed.nationalId && !user.nationalId) {
      await prisma.user.update({ where: { id: user.id }, data: { nationalId: parsed.nationalId, address: parsed.address ?? user.address } })
    }

    await notifyAllLoanAdmins({
      title: `New loan application: ${application.reference}`,
      message: `${parsed.fullName} applied for RWF ${Number(toFrancs(parsed.amount)).toLocaleString()} over ${parsed.repaymentPeriod} months. Status: ${application.status}; KYC: ${kyc.verified ? 'VERIFIED' : 'FAILED - ' + kyc.message}`,
      type: 'LOAN_APPLICATION_SUBMITTED',
      entityType: 'LoanApplication',
      entityId: application.id,
      push: true,
    })

    await prisma.auditLog.create({
      data: { userId: actor.sub, actorId: actor.sub, action: 'LOAN_APPLICATION_SUBMITTED', entityType: 'LoanApplication', entityId: application.id, ipAddress: req.ip, metadata: { kycVerified: kyc.verified } },
    })

    ok(res, { application, kyc }, 201)
  }),
)

router.get('/loans', wrap(async (req, res) => {
  const actor = requireClient(req)
  const loans = await prisma.loan.findMany({
    where: { clientId: actor.sub },
    orderBy: { createdAt: 'desc' },
    include: { schedules: { orderBy: { installmentNumber: 'asc' } } },
  })
  ok(res, loans)
}))

router.get('/loans/:loanId', wrap(async (req, res) => {
  const actor = requireClient(req)
  const loan = await prisma.loan.findFirst({
    where: { id: req.params.loanId, clientId: actor.sub },
    include: { schedules: { orderBy: { installmentNumber: 'asc' } }, transactions: { orderBy: { createdAt: 'asc' } } },
  })
  if (!loan) throw new ApiError(404, 'Loan not found.')
  ok(res, loan)
}))

/** Installments the client may attach evidence to right now. */
router.get('/loans/:loanId/eligible-installments', wrap(async (req, res) => {
  const actor = requireClient(req)
  const loan = await prisma.loan.findFirst({
    where: { id: req.params.loanId, clientId: actor.sub },
    include: { schedules: { orderBy: { installmentNumber: 'asc' } } },
  })
  if (!loan) throw new ApiError(404, 'Loan not found.')

  const eligible = loan.schedules.filter((s) =>
    ['DUE', 'OVERDUE', 'UPCOMING', 'PARTIALLY_PAID', 'PAYMENT_UNDER_REVIEW'].includes(s.status),
  )

  const pending = await prisma.paymentSubmission.findMany({
    where: { loanId: loan.id, clientId: actor.sub, status: { in: ['PENDING_REVIEW', 'RESUBMITTED'] } },
    select: { scheduleId: true, amount: true },
  })
  const reserved = new Map<string, bigint>()
  for (const row of pending) reserved.set(row.scheduleId, (reserved.get(row.scheduleId) ?? 0n) + row.amount)

  ok(res, eligible.map((s) => ({
    id: s.id,
    paymentNumber: s.installmentNumber,
    dueDate: s.dueDate,
    amountDue: s.amountDue,
    principalAmount: s.principalAmount,
    interestAmount: s.interestAmount,
    penaltyAmount: s.penaltyAmount,
    amountPaid: s.amountPaid,
    remainingBalance: s.remainingBalance,
    status: s.status,
    hasPendingSubmission: (reserved.get(s.id) ?? 0n) > 0n,
    pendingAmount: reserved.get(s.id) ?? 0n,
    availableAmount: s.remainingBalance - (reserved.get(s.id) ?? 0n),
  })))
}))

const evidenceSchema = z.object({
  loanId: z.string().min(1),
  scheduleId: z.string().min(1),
  amount: z.coerce.number().positive(),
  paymentDate: z.coerce.date(),
  method: z.enum(['CASH', 'BANK_TRANSFER', 'MOBILE_MONEY', 'OTHER']),
  reference: z.string().max(120).optional(),
  carrier: z.string().max(100).optional(),
  notes: z.string().max(1000).optional(),
})

router.post(
  '/payment-evidence',
  uploadEvidence,
  wrap(async (req, res) => {
    const actor = requireClient(req)
    const parsed = evidenceSchema.parse(req.body)

    if (!req.file) throw new ApiError(400, 'Evidence file is required.')
    if (!hasAllowedEvidenceSignature(req.file.buffer, req.file.mimetype)) {
      throw new ApiError(400, 'The uploaded file content does not match an allowed evidence type.')
    }

    const amount = toFrancs(parsed.amount)

    const saved = await saveFile({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
    })

    const result = await idempotent({
      key: (req.headers['idempotency-key'] as string | undefined) ?? `${actor.sub}:${crypto.randomUUID()}`,
      userId: actor.sub,
      scope: 'payment-evidence',
      payload: { loanId: parsed.loanId, scheduleId: parsed.scheduleId, amount: String(amount) },
      run: async () => {
        const schedule = await prisma.loanSchedule.findFirst({
          where: { id: parsed.scheduleId, loanId: parsed.loanId },
          include: { loan: true },
        })
        if (!schedule || schedule.loan.clientId !== actor.sub) {
          throw new ApiError(403, 'That installment does not belong to you.')
        }

        const open = ['DUE', 'OVERDUE', 'UPCOMING', 'PARTIALLY_PAID', 'PAYMENT_UNDER_REVIEW']
        if (!open.includes(schedule.status)) throw new ApiError(400, 'This installment is not open for payment evidence.')

        const pendingRows = await prisma.paymentSubmission.findMany({
          where: { scheduleId: schedule.id, status: { in: ['PENDING_REVIEW', 'RESUBMITTED'] } },
          select: { amount: true },
        })
        const reserved = pendingRows.reduce((sum, row) => sum + row.amount, 0n)
        const available = schedule.remainingBalance - reserved
        if (amount > available) {
          throw new ApiError(400, `Amount exceeds the RWF ${Number(available > 0n ? available : 0n).toLocaleString()} currently available for evidence on this installment.`)
        }

        const submission = await prisma.paymentSubmission.create({
          data: {
            loanId: parsed.loanId,
            scheduleId: parsed.scheduleId,
            clientId: actor.sub,
            amount,
            paymentDate: parsed.paymentDate,
            method: parsed.method,
            carrier: parsed.carrier,
            reference: parsed.reference || null,
            evidenceUrl: saved.url,
            evidenceFileName: req.file!.originalname,
            evidenceMimeType: req.file!.mimetype,
            notes: parsed.notes,
            status: 'PENDING_REVIEW',
          },
        })

        // Paying on or before the due date holds the overdue flag until review.
        if (parsed.paymentDate <= schedule.dueDate && schedule.status !== 'PAYMENT_UNDER_REVIEW') {
          await prisma.loanSchedule.update({ where: { id: schedule.id }, data: { status: 'PAYMENT_UNDER_REVIEW' } })
        }

        await prisma.fileRecord.create({
          data: {
            ownerId: actor.sub,
            fileName: req.file!.originalname,
            storageKey: saved.key,
            mimeType: req.file!.mimetype,
            sizeBytes: req.file!.size,
          },
        })

        await notifyAllLoanAdmins({
          title: 'Payment evidence submitted',
          message: `${actor.email} submitted RWF ${Number(amount).toLocaleString()} for ${schedule.loan.loanNumber} installment #${schedule.installmentNumber}.`,
          type: 'PAYMENT_DUE',
          loanId: schedule.loanId,
        })

        await prisma.auditLog.create({
          data: { userId: actor.sub, actorId: actor.sub, action: 'PAYMENT_EVIDENCE_SUBMITTED', entityType: 'PaymentSubmission', entityId: submission.id, ipAddress: req.ip, metadata: { amount: String(amount), scheduleId: schedule.id } },
        })

        return submission as unknown as Record<string, unknown>
      },
    })

    ok(res, result, 201)
  }),
)

router.get('/payment-evidence', wrap(async (req, res) => {
  const actor = requireClient(req)
  const rows = await prisma.paymentSubmission.findMany({
    where: { clientId: actor.sub, ...(req.query.loanId ? { loanId: String(req.query.loanId) } : {}) },
    orderBy: { createdAt: 'desc' },
    include: {
      loan: { select: { loanNumber: true } },
      schedule: { select: { installmentNumber: true, dueDate: true, amountDue: true, status: true } },
    },
  })
  ok(res, rows)
}))

/** Streams evidence back through auth - the file itself is never public. */
router.get('/payment-evidence/file/:filename', wrap(async (req, res) => {
  const actor = requireClient(req)
  const safeName = req.params.filename
  const record = await prisma.fileRecord.findUnique({ where: { storageKey: safeName } })
  if (!record || record.ownerId !== actor.sub) throw new ApiError(404, 'File not found.')

  const file = await getFile(safeName)
  if (!file) throw new ApiError(404, 'File no longer available.')

  res.setHeader('content-type', file.mimeType)
  res.setHeader('content-disposition', `inline; filename="${record.fileName.replace(/"/g, '')}"`)
  file.stream.pipe(res)
}))

router.get('/notifications', wrap(async (req, res) => {
  const actor = currentUser(req)
  const rows = await prisma.notification.findMany({
    where: { userId: actor.sub },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })
  ok(res, rows)
}))

router.post('/notifications/:id/read', wrap(async (req, res) => {
  const actor = currentUser(req)
  const updated = await prisma.notification.updateMany({
    where: { id: req.params.id, userId: actor.sub },
    data: { read: true },
  })
  if (updated.count === 0) throw new ApiError(404, 'Notification not found.')
  ok(res, { read: true })
}))

router.post('/notifications/read-all', wrap(async (req, res) => {
  const actor = currentUser(req)
  const updated = await prisma.notification.updateMany({ where: { userId: actor.sub }, data: { read: true } })
  ok(res, { read: updated.count })
}))

router.delete('/notifications/:id', wrap(async (req, res) => {
  const actor = currentUser(req)
  const deleted = await prisma.notification.deleteMany({ where: { id: req.params.id, userId: actor.sub } })
  if (deleted.count === 0) throw new ApiError(404, 'Notification not found.')
  ok(res, { deleted: true })
}))

/** Days past the due date, used by the client dashboard. */
router.get('/overdue-summary', wrap(async (req, res) => {
  const actor = requireClient(req)
  const rows = await prisma.loanSchedule.findMany({
    where: { loan: { clientId: actor.sub }, status: 'OVERDUE' },
    include: { loan: { select: { loanNumber: true } } },
  })
  const now = new Date()
  ok(res, rows.map((s) => ({
    id: s.id,
    loanNumber: s.loan.loanNumber,
    installmentNumber: s.installmentNumber,
    dueDate: s.dueDate,
    daysOverdue: daysBetween(s.dueDate, now),
    remainingBalance: s.remainingBalance,
    penaltyAmount: s.penaltyAmount,
  })))
}))

async function notifyAllLoanAdmins(args: { title: string; message: string; type?: string; loanId?: string; entityType?: string; entityId?: string; push?: boolean }) {
  const admins = await prisma.user.findMany({ where: { role: 'LOAN_ADMIN', status: 'ACTIVE' } })
  if (admins.length === 0) {
    console.error('[loan-application] No active LOAN_ADMIN account; application alerts were not delivered.')
    return
  }
  await Promise.all(admins.map((admin) => notify({ userId: admin.id, ...args })))
}

export default router
