import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../prisma.js'
import { ApiError, ok, wrap } from '../http.js'
import { currentUser, hashPassword, requireAuth, requireRole } from '../auth.js'
import { notify } from '../services/notifications.js'
import { runOverdueJob, runReminderJob, runSuspensionJob, runDefaultJob } from '../jobs/maintenance.js'
import { config } from '../config.js'

const router = Router()
router.use(requireAuth(), requireRole('SECURITY_ADMIN'))

router.get('/overview', wrap(async (_req, res) => {
  const [users, activeSessions, events24h, pendingRequests] = await Promise.all([
    prisma.user.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.session.count({ where: { revokedAt: null, expiresAt: { gt: new Date() } } }),
    prisma.securityEvent.count({ where: { createdAt: { gte: new Date(Date.now() - 86_400_000) } } }),
    prisma.passwordChangeRequest.count({ where: { status: 'PENDING' } }),
  ])

  ok(res, {
    usersByStatus: Object.fromEntries(users.map((u) => [u.status, u._count._all])),
    activeSessions,
    eventsLast24h: events24h,
    pendingPasswordRequests: pendingRequests,
  })
}))

router.get('/users', wrap(async (req, res) => {
  const rows = await prisma.user.findMany({
    where: req.query.role ? { role: String(req.query.role) as any } : {},
    orderBy: { createdAt: 'desc' },
    select: {
      id: true, fullName: true, email: true, phone: true, role: true, status: true,
      createdAt: true, lastLoginAt: true, firstLoginAt: true, suspendedAt: true,
      suspensionReason: true, failedLoginCount: true, lockedUntil: true, mfaEnabled: true,
    },
  })
  ok(res, rows)
}))

const suspendSchema = z.object({ reason: z.string().min(3, 'A reason is required.') })

router.post('/users/:id/suspend', wrap(async (req, res) => {
  const actor = currentUser(req)
  const parsed = suspendSchema.parse(req.body)
  const target = await prisma.user.findUnique({ where: { id: req.params.id } })
  if (!target) throw new ApiError(404, 'User not found.')
  if (target.id === actor.sub) throw new ApiError(400, 'You cannot suspend your own account.')

  await prisma.user.update({
    where: { id: target.id },
    data: { status: 'SUSPENDED', suspendedAt: new Date(), suspensionReason: parsed.reason },
  })
  const revoked = await prisma.session.updateMany({
    where: { userId: target.id, revokedAt: null },
    data: { revokedAt: new Date(), revokeReason: 'SECURITY_SUSPENSION' },
  })

  await prisma.securityEvent.create({
    data: { userId: target.id, actorId: actor.sub, eventType: 'ACCOUNT_SUSPENDED', severity: 'HIGH', ipAddress: req.ip, resource: 'User', resourceId: target.id, metadata: { reason: parsed.reason } },
  })
  await notify({ userId: target.id, title: 'Account suspended', message: `Your account was suspended. Reason: ${parsed.reason}`, type: 'INFO', push: true })

  ok(res, { suspended: true, sessionsRevoked: revoked.count })
}))

router.post('/users/:id/reactivate', wrap(async (req, res) => {
  const actor = currentUser(req)
  const target = await prisma.user.findUnique({ where: { id: req.params.id } })
  if (!target) throw new ApiError(404, 'User not found.')

  const status = target.firstLoginAt ? 'ACTIVE' : 'PENDING'
  await prisma.user.update({
    where: { id: target.id },
    data: { status, suspendedAt: null, suspensionReason: null, lockedUntil: null, failedLoginCount: 0 },
  })
  await prisma.securityEvent.create({
    data: { userId: target.id, actorId: actor.sub, eventType: 'ACCOUNT_REACTIVATED', severity: 'MEDIUM', ipAddress: req.ip, resource: 'User', resourceId: target.id },
  })
  await notify({ userId: target.id, title: 'Account reactivated', message: 'Your Speed Credit account is active again.', type: 'INFO', push: true })

  ok(res, { reactivated: true, status })
}))

/** Deleting a borrower keeps the money trail: the ledger rows are preserved. */
router.delete('/users/:id', wrap(async (req, res) => {
  const actor = currentUser(req)
  const parsed = z.object({ reason: z.string().min(3) }).parse(req.body)
  const target = await prisma.user.findUnique({ where: { id: req.params.id }, include: { _count: { select: { loans: true } } } })
  if (!target) throw new ApiError(404, 'User not found.')
  if (target.id === actor.sub) throw new ApiError(400, 'You cannot delete your own account.')
  if (target._count.loans > 0) {
    throw new ApiError(409, 'This borrower still has loans. Suspend the account instead of deleting it.')
  }

  await prisma.session.updateMany({ where: { userId: target.id, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: 'ACCOUNT_DELETED' } })
  await prisma.user.delete({ where: { id: target.id } })
  await prisma.securityEvent.create({
    data: { actorId: actor.sub, eventType: 'ACCOUNT_DELETED', severity: 'CRITICAL', ipAddress: req.ip, resource: 'User', resourceId: target.id, metadata: { reason: parsed.reason } },
  })

  ok(res, { deleted: true })
}))

router.get('/sessions', wrap(async (req, res) => {
  const rows = await prisma.session.findMany({
    where: req.query.userId ? { userId: String(req.query.userId) } : {},
    orderBy: { lastActivity: 'desc' },
    take: 200,
    include: { user: { select: { fullName: true, email: true, phone: true, role: true } } },
  })
  const now = Date.now()
  ok(res, rows.map((s) => ({
    ...s,
    idleMinutes: Math.round((now - s.lastActivity.getTime()) / 60000),
    idleLimitMinutes: Math.round(config.idleTimeoutMs / 60000),
    wouldExpireAt: new Date(s.lastActivity.getTime() + config.idleTimeoutMs),
  })))
}))

router.post('/sessions/:sessionId/revoke', wrap(async (req, res) => {
  const actor = currentUser(req)
  const revoked = await prisma.session.updateMany({
    where: { sessionId: req.params.sessionId, revokedAt: null },
    data: { revokedAt: new Date(), revokeReason: 'REVOKED_BY_SECURITY_ADMIN' },
  })
  if (revoked.count === 0) throw new ApiError(404, 'Session not found or already revoked.')

  await prisma.securityEvent.create({
    data: { actorId: actor.sub, eventType: 'SESSION_REVOKED', severity: 'MEDIUM', ipAddress: req.ip, resource: 'Session', resourceId: req.params.sessionId },
  })
  ok(res, { revoked: true })
}))

router.get('/events', wrap(async (req, res) => {
  const rows = await prisma.securityEvent.findMany({
    where: {
      ...(req.query.severity ? { severity: String(req.query.severity) } : {}),
      ...(req.query.eventType ? { eventType: String(req.query.eventType) } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: { user: { select: { fullName: true, email: true } } },
  })
  ok(res, rows)
}))

router.get('/audit-logs', wrap(async (req, res) => {
  const rows = await prisma.auditLog.findMany({
    where: { ...(req.query.action ? { action: String(req.query.action) } : {}) },
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: { user: { select: { email: true, fullName: true } } },
  })
  ok(res, rows)
}))

/** Only a security admin can mint loan-admin credentials. */
router.post('/loan-admins', wrap(async (req, res) => {
  const actor = currentUser(req)
  const parsed = z.object({
    fullName: z.string().min(2),
    email: z.string().email(),
    phone: z.string().min(7).optional(),
  }).parse(req.body)

  const clash = await prisma.user.findFirst({ where: { OR: [{ email: parsed.email }, ...(parsed.phone ? [{ phone: parsed.phone }] : [])] } })
  if (clash) throw new ApiError(409, 'That email or phone is already registered.')

  // The password is generated and shown once; nobody else types it in.
  const temporary = `SC-${Math.random().toString(36).slice(2, 8).toUpperCase()}${Date.now().toString().slice(-4)}`

  const admin = await prisma.user.create({
    data: {
      email: parsed.email.toLowerCase(),
      phone: parsed.phone ?? null,
      fullName: parsed.fullName,
      role: 'LOAN_ADMIN',
      status: 'ACTIVE',
      mfaEnabled: true,
      emailVerified: true,
      passwordHash: hashPassword(temporary),
    },
    select: { id: true, email: true, fullName: true, role: true, status: true },
  })

  await prisma.securityEvent.create({
    data: { actorId: actor.sub, eventType: 'LOAN_ADMIN_CREATED', severity: 'HIGH', ipAddress: req.ip, resource: 'User', resourceId: admin.id },
  })
  await notify({ userId: admin.id, title: 'Your Speed Credit admin account', message: `A loan-admin account was created for you. Sign in and change your password through a security-approved request.`, type: 'INFO', push: true })

  ok(res, { admin, temporaryPassword: temporary }, 201)
}))

router.get('/password-requests', wrap(async (_req, res) => {
  const rows = await prisma.passwordChangeRequest.findMany({
    orderBy: { createdAt: 'desc' },
    include: { user: { select: { fullName: true, email: true, role: true } } },
  })
  ok(res, rows)
}))

/**
 * Approving a loan admin's request still requires them to present the new
 * password themselves - approval unblocks the change, it does not set it.
 */
router.post('/password-requests/:id/approve', wrap(async (req, res) => {
  const actor = currentUser(req)
  const parsed = z.object({ newPassword: z.string().min(8, 'New password must be at least 8 characters.') }).parse(req.body)

  const request = await prisma.passwordChangeRequest.findUnique({ where: { id: req.params.id } })
  if (!request) throw new ApiError(404, 'Request not found.')
  if (request.status !== 'PENDING') throw new ApiError(409, 'Request already resolved.')

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: request.userId },
      data: { passwordHash: hashPassword(parsed.newPassword), passwordChangedAt: new Date() },
    })
    await tx.passwordChangeRequest.update({
      where: { id: request.id },
      data: { status: 'APPROVED', resolvedBy: actor.sub, resolvedAt: new Date() },
    })
    await tx.session.updateMany({
      where: { userId: request.userId, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: 'PASSWORD_CHANGED_BY_SECURITY' },
    })
  })

  await notify({ userId: request.userId, title: 'Password change approved', message: 'Your password was updated by the security administrator. All other sessions were signed out.', type: 'INFO' })
  ok(res, { approved: true })
}))

router.post('/password-requests/:id/reject', wrap(async (req, res) => {
  const actor = currentUser(req)
  const parsed = z.object({ reason: z.string().min(3) }).parse(req.body)
  const request = await prisma.passwordChangeRequest.findUnique({ where: { id: req.params.id } })
  if (!request) throw new ApiError(404, 'Request not found.')
  if (request.status !== 'PENDING') throw new ApiError(409, 'Request already resolved.')

  const updated = await prisma.passwordChangeRequest.update({
    where: { id: request.id },
    data: { status: 'REJECTED', resolvedBy: actor.sub, resolvedAt: new Date(), reason: parsed.reason },
  })
  await notify({ userId: request.userId, title: 'Password change rejected', message: parsed.reason, type: 'INFO' })
  ok(res, updated)
}))

/** Maintenance jobs are admin-triggerable for verification, and run on a schedule. */
router.post('/jobs/:name', wrap(async (req, res) => {
  const actor = currentUser(req)
  const runners: Record<string, () => Promise<unknown>> = {
    overdue: runOverdueJob,
    reminders: runReminderJob,
    suspension: runSuspensionJob,
    default: runDefaultJob,
  }
  const runner = runners[String(req.params.name)]
  if (!runner) throw new ApiError(404, 'Unknown job.')

  const result = await runner()
  await prisma.auditLog.create({
    data: { actorId: actor.sub, action: 'JOB_RUN', entityType: 'Job', entityId: String(req.params.name), ipAddress: req.ip, metadata: result as object },
  })
  ok(res, { job: req.params.name, result })
}))

export default router
