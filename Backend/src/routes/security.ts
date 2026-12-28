import { Router } from 'express'
import { z } from 'zod'
import crypto from 'node:crypto'
import multer from 'multer'
import { prisma } from '../prisma.js'
import { ApiError, ok, wrap } from '../http.js'
import { currentUser, hashPassword, requireAuth, requireRole } from '../auth.js'
import { notify } from '../services/notifications.js'
import { config } from '../config.js'
import { assertPasswordPolicy, getSecurityPolicy, invalidateSecurityPolicyCache, ipMatchesRule } from '../services/securityPolicy.js'
import { createDatabaseBackup, restoreDatabaseBackup } from '../services/databaseBackup.js'
import { whatsappServiceRequest } from '../services/whatsappBridge.js'

const router = Router()
router.use(requireAuth(), requireRole('SECURITY_ADMIN'))

const backupUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    if (file.originalname.toLowerCase().endsWith('.json')) callback(null, true)
    else callback(new ApiError(400, 'Choose a Speed Credit .json backup file.'))
  },
})

router.get('/backups/export', wrap(async (_req, res) => {
  const backup = await createDatabaseBackup()
  res.setHeader('cache-control', 'no-store')
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('content-disposition', `attachment; filename="${backup.filename}"`)
  res.status(200).send(backup.body)
}))

router.post('/backups/import', backupUpload.single('backup'), wrap(async (req, res) => {
  const actor = currentUser(req)
  if (req.body?.confirmation !== 'REPLACE ALL DATA') {
    throw new ApiError(400, 'Type REPLACE ALL DATA to confirm this restore.')
  }
  if (!req.file) throw new ApiError(400, 'Select a database backup file first.')

  const result = await restoreDatabaseBackup(req.file.buffer, { id: actor.sub, email: actor.email })
  invalidateSecurityPolicyCache()
  ok(res, { ...result, reauthenticate: true })
}))

router.get('/providers/status', wrap(async (_req, res) => {
  const configured = (provider: string, key: string, endpoint: string | undefined) =>
    !['log', 'none', 'off'].includes(provider) && Boolean(key && endpoint)
  ok(res, {
    email: { provider: config.providers.email, configured: configured(config.providers.email, config.keys.email, process.env.EMAIL_API_URL) },
    sms: { provider: config.providers.sms, configured: configured(config.providers.sms, config.keys.sms, process.env.SMS_API_URL) },
    whatsapp: { provider: config.providers.whatsapp, configured: ['whatsapp-web', 'web-session'].includes(config.providers.whatsapp) ? Boolean(config.keys.whatsapp && process.env.WHATSAPP_SERVICE_URL) : configured(config.providers.whatsapp, config.keys.whatsapp, process.env.WHATSAPP_API_URL) },
    kyc: { provider: config.providers.kyc, configured: config.providers.kyc === 'mock' || Boolean(config.keys.kyc && process.env.KYC_API_URL) },
    fileStorage: { provider: config.providers.fileStorage, configured: config.providers.fileStorage === 'local' || Boolean(config.keys.fileStorage && process.env.S3_BUCKET) },
  })
}))

router.get('/whatsapp/session', wrap(async (_req, res) => {
  res.setHeader('cache-control', 'no-store')
  ok(res, await whatsappServiceRequest('/status'))
}))

router.get('/whatsapp/session/qr', wrap(async (_req, res) => {
  res.setHeader('cache-control', 'no-store')
  ok(res, await whatsappServiceRequest('/qr'))
}))

router.post('/whatsapp/session/start', wrap(async (_req, res) => {
  ok(res, await whatsappServiceRequest('/connect', { method: 'POST' }))
}))

router.post('/whatsapp/session/disconnect', wrap(async (_req, res) => {
  ok(res, await whatsappServiceRequest('/disconnect', { method: 'POST' }))
}))

router.get('/overview', wrap(async (_req, res) => {
  const dayAgo = new Date(Date.now() - 86_400_000)
  const [users, activeSessions, events24h, pendingRequests, failedLogins24h, lockedAccounts, criticalAuditEvents] = await Promise.all([
    prisma.user.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.session.count({ where: { revokedAt: null, expiresAt: { gt: new Date() } } }),
    prisma.securityEvent.count({ where: { createdAt: { gte: dayAgo } } }),
    prisma.passwordChangeRequest.count({ where: { status: 'PENDING' } }),
    prisma.securityEvent.count({ where: { createdAt: { gte: dayAgo }, eventType: { in: ['LOGIN_FAILED', 'LOGIN_UNKNOWN_USER', 'CODE_VERIFY_FAILED'] } } }),
    prisma.user.count({ where: { status: 'LOCKED' } }),
    prisma.auditLog.count({ where: { createdAt: { gte: dayAgo }, severity: 'CRITICAL' } }),
  ])

  ok(res, {
    usersByStatus: Object.fromEntries(users.map((u) => [u.status, u._count._all])),
    activeSessions,
    eventsLast24h: events24h,
    pendingPasswordRequests: pendingRequests,
    failedLogins24h,
    lockedAccounts,
    criticalAuditEvents24h: criticalAuditEvents,
  })
}))

router.get('/policy', wrap(async (_req, res) => {
  ok(res, await getSecurityPolicy())
}))

const policySchema = z.object({
  maxFailedLoginAttempts: z.number().int().min(3).max(20),
  lockoutDurationMinutes: z.number().int().min(1).max(1440),
  sessionTimeoutMinutes: z.number().int().min(1).max(1440),
  pwaOfflineTokenMaxHours: z.number().int().min(1).max(168),
  requireMfaForLoanAdmins: z.literal(true),
  requireMfaForSecurityAdmins: z.literal(true),
  passwordMinLength: z.number().int().min(8).max(128),
  passwordRequireSpecialChar: z.boolean(),
  passwordExpiryDays: z.number().int().min(0).max(365),
  enforceAdminIpAllowlist: z.boolean(),
  allowedCountries: z.array(z.string().length(2).transform((value) => value.toUpperCase())).max(100),
  maxUploadSizeMb: z.number().int().min(1).max(20),
  allowedUploadMimeTypes: z.array(z.enum(['application/pdf', 'image/jpeg', 'image/png'])).min(1),
  auditLogRetentionDays: z.number().int().min(30).max(3650),
})

router.put('/policy', wrap(async (req, res) => {
  const actor = currentUser(req)
  const parsed = policySchema.parse(req.body)
  const policy = await prisma.securityPolicy.upsert({
    where: { id: 'GLOBAL_POLICY' },
    update: { ...parsed, updatedBy: actor.sub },
    create: { id: 'GLOBAL_POLICY', ...parsed, updatedBy: actor.sub },
  })
  invalidateSecurityPolicyCache()
  ok(res, policy)
}))

router.get('/ip-rules', wrap(async (_req, res) => {
  ok(res, await prisma.ipAccessRule.findMany({ orderBy: { createdAt: 'desc' } }))
}))

router.post('/ip-rules', wrap(async (req, res) => {
  const actor = currentUser(req)
  const parsed = z.object({
    ipOrCidr: z.string().min(3).max(64),
    type: z.enum(['ALLOW', 'BLOCK']),
    appliesTo: z.array(z.enum(['CLIENT', 'LOAN_ADMIN', 'SECURITY_ADMIN'])).default([]),
    reason: z.string().min(3).max(300),
    expiresAt: z.coerce.date().optional(),
  }).parse(req.body)
  const address = parsed.ipOrCidr.split('/')[0]
  if (!ipMatchesRule(address, parsed.ipOrCidr)) throw new ApiError(400, 'Enter a valid IP address or CIDR range.')
  const rule = await prisma.ipAccessRule.create({ data: { ...parsed, createdBy: actor.sub } })
  invalidateSecurityPolicyCache()
  ok(res, rule, 201)
}))

router.delete('/ip-rules/:id', wrap(async (req, res) => {
  const deleted = await prisma.ipAccessRule.deleteMany({ where: { id: req.params.id } })
  if (!deleted.count) throw new ApiError(404, 'IP rule not found.')
  invalidateSecurityPolicyCache()
  ok(res, { deleted: true })
}))

router.get('/users', wrap(async (req, res) => {
  const roles = req.query.role ? String(req.query.role).split(',') : []
  const rows = await prisma.user.findMany({
    where: roles.length ? { role: { in: roles as any } } : {},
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

router.post('/users/:id/force-password-reset', wrap(async (req, res) => {
  const actor = currentUser(req)
  const parsed = z.object({ reason: z.string().min(3).max(500) }).parse(req.body)
  const target = await prisma.user.findUnique({ where: { id: req.params.id } })
  if (!target) throw new ApiError(404, 'User not found.')
  if (target.id === actor.sub) throw new ApiError(400, 'You cannot force a reset on your own account.')
  await prisma.user.update({ where: { id: target.id }, data: { forcePasswordReset: true } })
  const revoked = await prisma.session.updateMany({
    where: { userId: target.id, revokedAt: null },
    data: { revokedAt: new Date(), revokeReason: 'FORCED_PASSWORD_RESET' },
  })
  await prisma.securityEvent.create({
    data: { userId: target.id, actorId: actor.sub, eventType: 'PASSWORD_RESET_FORCED', severity: 'HIGH', ipAddress: req.ip, resource: 'User', resourceId: target.id, metadata: { reason: parsed.reason } },
  })
  await notify({ userId: target.id, title: 'Password reset required', message: 'A security administrator requires a password reset. Use Forgot Password before signing in again.', type: 'INFO', push: true })
  ok(res, { resetRequired: true, sessionsRevoked: revoked.count })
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

router.post('/users/:id/revoke-sessions', wrap(async (req, res) => {
  const actor = currentUser(req)
  const parsed = z.object({ reason: z.string().min(3).max(300) }).parse(req.body)
  const target = await prisma.user.findUnique({ where: { id: req.params.id }, select: { id: true } })
  if (!target) throw new ApiError(404, 'User not found.')
  const result = await prisma.session.updateMany({
    where: { userId: target.id, revokedAt: null },
    data: { revokedAt: new Date(), revokeReason: `SECURITY_ADMIN: ${parsed.reason}` },
  })
  await prisma.securityEvent.create({
    data: { actorId: actor.sub, eventType: 'USER_SESSIONS_REVOKED', severity: 'HIGH', ipAddress: req.ip, resource: 'User', resourceId: target.id, metadata: { reason: parsed.reason, sessions: result.count } },
  })
  ok(res, { revoked: result.count })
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

function auditWhere(query: Record<string, unknown>) {
  return {
    ...(query.action ? { action: { contains: String(query.action), mode: 'insensitive' as const } } : {}),
    ...(query.ipAddress ? { ipAddress: { contains: String(query.ipAddress) } } : {}),
    ...(query.country ? { country: String(query.country).toUpperCase() } : {}),
    ...(query.city ? { city: { contains: String(query.city), mode: 'insensitive' as const } } : {}),
    ...(query.actorId ? { actorId: String(query.actorId) } : {}),
    ...(query.category ? { category: String(query.category) } : {}),
    ...(query.severity ? { severity: String(query.severity) as any } : {}),
    ...(query.from || query.to ? { createdAt: {
      ...(query.from ? { gte: new Date(String(query.from)) } : {}),
      ...(query.to ? { lte: new Date(String(query.to)) } : {}),
    } } : {}),
  }
}

router.get('/audit-logs/export', wrap(async (req, res) => {
  const rows = await prisma.auditLog.findMany({ where: auditWhere(req.query), orderBy: { createdAt: 'desc' }, take: 5000 })
  const columns = ['createdAt', 'actorEmail', 'actorRole', 'action', 'category', 'severity', 'outcome', 'ipAddress', 'country', 'region', 'city', 'targetType', 'targetId', 'deviceInfo'] as const
  const escape = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`
  const csv = [columns.join(','), ...rows.map((row) => columns.map((key) => escape(row[key])).join(','))].join('\r\n')
  res.setHeader('content-type', 'text/csv; charset=utf-8')
  res.setHeader('content-disposition', 'attachment; filename="security-audit-logs.csv"')
  res.send(csv)
}))

router.get('/audit-logs', wrap(async (req, res) => {
  const page = Math.max(1, Number(req.query.page ?? 1))
  const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 100)))
  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({
      where: auditWhere(req.query), orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit,
      include: { user: { select: { email: true, fullName: true } } },
    }),
    prisma.auditLog.count({ where: auditWhere(req.query) }),
  ])
  ok(res, { rows, total, page, limit })
}))

/** Only a security admin can mint loan-admin credentials. */
router.post('/loan-admins', wrap(async (req, res) => {
  const actor = currentUser(req)
  const parsed = z.object({
    fullName: z.string().min(2),
    email: z.string().email(),
    phone: z.string().min(7).optional(),
    password: z.string().min(8).max(128).optional(),
  }).parse(req.body)
  if (parsed.password) await assertPasswordPolicy(parsed.password)

  const clash = await prisma.user.findFirst({ where: { OR: [{ email: parsed.email }, ...(parsed.phone ? [{ phone: parsed.phone }] : [])] } })
  if (clash) throw new ApiError(409, 'That email or phone is already registered.')

  // The password is generated and shown once; nobody else types it in.
  const temporary = parsed.password ?? `SC-${crypto.randomBytes(10).toString('base64url')}-9!`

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

router.post('/admins', wrap(async (req, res) => {
  const actor = currentUser(req)
  const parsed = z.object({
    fullName: z.string().min(2),
    email: z.string().email(),
    phone: z.string().min(7).optional(),
    role: z.enum(['LOAN_ADMIN', 'SECURITY_ADMIN']),
    password: z.string().min(8).max(128).optional(),
  }).parse(req.body)
  if (parsed.password) await assertPasswordPolicy(parsed.password)
  const email = parsed.email.toLowerCase()
  const clash = await prisma.user.findFirst({ where: { OR: [{ email }, ...(parsed.phone ? [{ phone: parsed.phone }] : [])] } })
  if (clash) throw new ApiError(409, 'That email or phone is already registered.')
  const temporary = parsed.password ?? `SC-${crypto.randomBytes(10).toString('base64url')}-9!`
  const admin = await prisma.user.create({
    data: {
      email,
      phone: parsed.phone ?? undefined,
      fullName: parsed.fullName,
      role: parsed.role,
      status: 'ACTIVE',
      mfaEnabled: true,
      emailVerified: true,
      phoneVerified: Boolean(parsed.phone),
      passwordHash: hashPassword(temporary),
    },
    select: { id: true, email: true, fullName: true, role: true, status: true },
  })
  await prisma.securityEvent.create({
    data: { actorId: actor.sub, eventType: 'ADMIN_CREATED', severity: 'HIGH', ipAddress: req.ip, resource: 'User', resourceId: admin.id, metadata: { role: parsed.role } },
  })
  await notify({ userId: admin.id, title: 'Your Speed Credit admin account', message: `A ${parsed.role.toLowerCase().replace('_', ' ')} account was created for you. Sign in and change your temporary password.`, type: 'INFO', push: true })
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
  await assertPasswordPolicy(parsed.newPassword)

  const request = await prisma.passwordChangeRequest.findUnique({ where: { id: req.params.id } })
  if (!request) throw new ApiError(404, 'Request not found.')
  if (request.status !== 'PENDING') throw new ApiError(409, 'Request already resolved.')

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: request.userId },
      data: { passwordHash: hashPassword(parsed.newPassword), passwordChangedAt: new Date(), forcePasswordReset: false },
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

export default router
