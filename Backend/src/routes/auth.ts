import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import bcrypt from 'bcryptjs'
import type { Prisma, Role } from '@prisma/client'
import { config } from '../config.js'
import { prisma } from '../prisma.js'
import { ApiError, ok, wrap } from '../http.js'
import {
  createSession,
  hashToken,
  requireAuth,
  signRefreshToken,
  verifyPassword,
  hashPassword,
  currentUser,
} from '../auth.js'
import { issueCode, consumeCode } from '../services/codes.js'
import { notify } from '../services/notifications.js'
import { assertPasswordPolicy, enforceRoleIpPolicy, getSecurityPolicy } from '../services/securityPolicy.js'

const router = Router()

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: 'error', message: 'Too many authentication attempts. Please try again later.' },
})

const identifierSchema = z.string().min(3).max(200)

const registerSchema = z
  .object({
    email: z.string().email().optional(),
    phone: z.string().min(7).max(20).optional(),
    password: z.string().min(8, 'Password must be at least 8 characters.'),
    fullName: z.string().min(2, 'Full name is required.'),
  })
  .refine((d) => d.email || d.phone, { message: 'Email or phone is required.' })

const loginSchema = z.object({ identifier: identifierSchema, password: z.string().min(1), portal: z.enum(['client', 'loan-admin', 'security-admin']) })

function isEmail(value: string): boolean {
  return value.includes('@')
}

function publicUser(user: Record<string, any>) {
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    fullName: user.fullName,
    nationalId: user.nationalId ?? null,
    address: user.address ?? null,
    role: user.role,
    status: user.status,
    mfaEnabled: user.mfaEnabled,
    firstLoginAt: user.firstLoginAt,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  }
}

async function findUserByIdentifier(identifier: string) {
  return prisma.user.findFirst({
    where: isEmail(identifier) ? { email: identifier.toLowerCase() } : { phone: identifier },
  })
}

function mfaChallenge(user: { id: string; role: string; email: string | null; phone: string | null }): string {
  return jwt.sign(
    { sub: user.id, purpose: 'MFA_PENDING', role: user.role },
    config.accessSecret,
    { expiresIn: 5 * 60 },
  )
}

function verifyMfaChallenge(token: string): { sub: string } {
  try {
    const payload = jwt.verify(token, config.accessSecret) as { sub: string; purpose: string }
    if (payload.purpose !== 'MFA_PENDING') throw new Error('wrong purpose')
    return payload
  } catch {
    throw new ApiError(400, 'MFA challenge is invalid or expired. Sign in again.')
  }
}

async function recordSecurityEvent(args: {
  userId?: string | null
  eventType: string
  severity?: string
  req?: { ip?: string; headers?: Record<string, unknown> }
  resource?: string
  resourceId?: string
  metadata?: Prisma.InputJsonObject
}) {
  await prisma.securityEvent.create({
    data: {
      userId: args.userId ?? null,
      actorId: args.userId ?? null,
      eventType: args.eventType,
      severity: args.severity ?? 'MEDIUM',
      ipAddress: args.req?.ip,
      userAgent: typeof args.req?.headers?.['user-agent'] === 'string' ? String(args.req.headers['user-agent']).slice(0, 200) : null,
      resource: args.resource,
      resourceId: args.resourceId,
      metadata: args.metadata ?? undefined,
    },
  })
}

async function recordAudit(args: {
  userId?: string | null
  actorId?: string | null
  action: string
  entityType?: string
  entityId?: string
  req?: { ip?: string; headers?: Record<string, unknown> }
  metadata?: Prisma.InputJsonObject
}) {
  await prisma.auditLog.create({
    data: {
      userId: args.userId ?? null,
      actorId: args.actorId ?? null,
      action: args.action,
      entityType: args.entityType,
      entityId: args.entityId,
      ipAddress: args.req?.ip,
      userAgent: typeof args.req?.headers?.['user-agent'] === 'string' ? String(args.req.headers['user-agent']).slice(0, 200) : null,
      metadata: args.metadata ?? undefined,
    },
  })
}

router.post(
  '/register',
  authLimiter,
  wrap(async (req, res) => {
    const parsed = registerSchema.parse(req.body)
    await assertPasswordPolicy(parsed.password)
    const email = parsed.email?.toLowerCase() ?? null
    const phone = parsed.phone ?? null

    // Either contact may already belong to an account, whichever one was used to sign up.
    const clash = await prisma.user.findFirst({
      where: { OR: [email ? { email } : {}, phone ? { phone } : {}] },
    })
    if (clash) throw new ApiError(409, 'An account already exists for that email or phone.')

    // email/phone stay absent rather than null: MongoDB unique indexes store
    // absent values as null, so two accounts missing the same contact would collide.
    const user = await prisma.user.create({
      data: {
        email: email ?? undefined,
        phone: phone ?? undefined,
        fullName: parsed.fullName,
        passwordHash: hashPassword(parsed.password),
        role: 'CLIENT',
        // Client signup verification codes are paused. Keep contact verification
        // flags false; account activation does not claim the contact was verified.
        status: 'ACTIVE',
        // Explicit null so the dormancy job's `firstLoginAt: null` finds this
        // account; on MongoDB an absent field does not match a null filter.
        firstLoginAt: null,
      },
    })

    await recordAudit({ userId: user.id, actorId: user.id, action: 'ACCOUNT_REGISTERED', entityType: 'User', entityId: user.id, req })

    ok(
      res,
      {
        user: publicUser(user),
        verificationRequired: false,
      },
      201,
    )
  }),
)

router.post(
  '/verify',
  authLimiter,
  wrap(async (req, res) => {
    const target = z.string().min(3).parse(req.body?.target)
    const code = z.string().min(4).max(10).parse(req.body?.code)
    const portal = z.enum(['client', 'loan-admin', 'security-admin']).parse(req.body?.portal)

    const record = await consumeCode({ target, purpose: 'SIGNUP_VERIFICATION', code })
    if (!record.userId) throw new ApiError(400, 'This code is not linked to an account.')

    const user = await prisma.user.update({
      where: { id: record.userId },
      data: {
        status: 'ACTIVE',
        ...(isEmail(target) ? { emailVerified: true } : { phoneVerified: true }),
      },
    })

    await recordAudit({ userId: user.id, actorId: user.id, action: 'ACCOUNT_VERIFIED', entityType: 'User', entityId: user.id, req })
    ok(res, { user: publicUser(user) })
  }),
)

/** Step 1 of sign-in. Admins are bounced into an MFA challenge instead of getting a session. */
router.post(
  '/login',
  authLimiter,
  wrap(async (req, res) => {
    const parsed = loginSchema.parse(req.body)
    const user = await findUserByIdentifier(parsed.identifier)

    // Same message either way so the endpoint cannot be used to enumerate accounts.
    if (!user) {
      await recordSecurityEvent({ eventType: 'LOGIN_UNKNOWN_USER', req, metadata: { identifierHint: isEmail(parsed.identifier) ? 'email' : 'phone' } })
      throw new ApiError(401, 'Invalid credentials.')
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new ApiError(423, 'Account temporarily locked after repeated failures. Try again later.')
    }

    if (!verifyPassword(parsed.password, user.passwordHash)) {
      const failed = user.failedLoginCount + 1
      const policy = await getSecurityPolicy()
      const shouldLock = failed >= policy.maxFailedLoginAttempts
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: shouldLock ? 0 : failed,
          lockedUntil: shouldLock ? new Date(Date.now() + policy.lockoutDurationMinutes * 60_000) : user.lockedUntil,
        },
      })
      await recordSecurityEvent({
        userId: user.id,
        eventType: shouldLock ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED',
        severity: shouldLock ? 'HIGH' : 'MEDIUM',
        req,
        metadata: { attempts: failed },
      })
      throw new ApiError(401, 'Invalid credentials.')
    }

    const expectedRole = parsed.portal === 'client' ? 'CLIENT' : parsed.portal === 'loan-admin' ? 'LOAN_ADMIN' : 'SECURITY_ADMIN'
    if (user.role !== expectedRole) {
      await recordSecurityEvent({ userId: user.id, eventType: 'LOGIN_PORTAL_DENIED', severity: 'MEDIUM', req, metadata: { requestedPortal: parsed.portal, actualRole: user.role } })
      throw new ApiError(403, 'This account must sign in through its assigned portal.')
    }

    if (user.status === 'PENDING') throw new ApiError(403, 'Verify your account before signing in.')
    if (user.status === 'SUSPENDED') throw new ApiError(403, 'Your account has been suspended. Contact support.')
    if (user.status === 'LOCKED') throw new ApiError(423, 'Your account is locked. Contact support.')
    if (user.forcePasswordReset) throw new ApiError(403, 'A security administrator requires a password reset. Use Forgot Password before signing in.')

    const ipDenial = await enforceRoleIpPolicy(user.role, (req as any).securityContext)
    if (ipDenial) {
      await recordSecurityEvent({ userId: user.id, eventType: 'ADMIN_IP_POLICY_DENIED', severity: 'HIGH', req, metadata: { reason: ipDenial } })
      throw new ApiError(403, ipDenial)
    }

    const policy = await getSecurityPolicy()
    if (user.role !== 'CLIENT' && policy.passwordExpiryDays > 0 &&
      Date.now() - user.passwordChangedAt.getTime() > policy.passwordExpiryDays * 86_400_000) {
      await recordSecurityEvent({ userId: user.id, eventType: 'ADMIN_PASSWORD_EXPIRED', severity: 'HIGH', req })
      throw new ApiError(403, 'Your admin password has expired. Reset it before signing in.')
    }
    // MFA is temporarily paused for LOAN_ADMIN accounts at the owner's request.
    // This intentionally overrides both the global policy flag and per-user mfaEnabled.
    const mfaRequired = user.role === 'LOAN_ADMIN'
      ? false
      : user.role === 'SECURITY_ADMIN'
        ? policy.requireMfaForSecurityAdmins
        : false
    if (user.role !== 'CLIENT' && user.role !== 'LOAN_ADMIN' && (user.mfaEnabled || mfaRequired)) {
      const issued = await issueCode({
        userId: user.id,
        target: user.phone ?? user.email ?? '',
        purpose: 'ADMIN_MFA',
        channel: user.phone ? 'WHATSAPP' : 'EMAIL',
        label: 'admin sign-in',
      })
      await recordSecurityEvent({ userId: user.id, eventType: 'ADMIN_MFA_SENT', severity: 'LOW', req })
      ok(res, {
        mfaRequired: true,
        challenge: mfaChallenge(user),
        channel: user.phone ? 'WHATSAPP' : 'EMAIL',
        delivered: issued.delivered,
      })
      return
    }

    const session = await createSession(user, { ip: req.ip, userAgent: req.headers['user-agent'], securityContext: (req as any).securityContext })
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: 0,
        lastLoginAt: new Date(),
        firstLoginAt: user.firstLoginAt ?? new Date(),
      },
    })
    await recordAudit({ userId: user.id, actorId: user.id, action: 'LOGIN', entityType: 'Session', entityId: session.sessionId, req })

    ok(res, { token: session.accessToken, refreshToken: session.refreshToken, user: publicUser(user) })
  }),
)

/** Step 2 for admins: confirm the code that was just delivered. */
router.post(
  '/login-mfa',
  authLimiter,
  wrap(async (req, res) => {
    const challenge = verifyMfaChallenge(String(req.body?.challenge ?? ''))
    const code = z.string().min(4).max(10).parse(req.body?.code)

    const user = await prisma.user.findUnique({ where: { id: challenge.sub } })
    if (!user) throw new ApiError(401, 'Account no longer exists.')
    const expectedRole = portal === 'client' ? 'CLIENT' : portal === 'loan-admin' ? 'LOAN_ADMIN' : 'SECURITY_ADMIN'
    if (user.role !== expectedRole) throw new ApiError(403, 'This account must sign in through its assigned portal.')
    if (user.status !== 'ACTIVE') throw new ApiError(403, `Account is ${user.status.toLowerCase()}.`)

    await consumeCode({
      target: user.phone ?? user.email ?? '',
      purpose: 'ADMIN_MFA',
      code,
    })

    const ipDenial = await enforceRoleIpPolicy(user.role, (req as any).securityContext)
    if (ipDenial) {
      await recordSecurityEvent({ userId: user.id, eventType: 'ADMIN_IP_POLICY_DENIED', severity: 'HIGH', req, metadata: { reason: ipDenial } })
      throw new ApiError(403, ipDenial)
    }

    const session = await createSession(user, { ip: req.ip, userAgent: req.headers['user-agent'], securityContext: (req as any).securityContext })
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: 0,
        lastLoginAt: new Date(),
        firstLoginAt: user.firstLoginAt ?? new Date(),
      },
    })
    await recordAudit({ userId: user.id, actorId: user.id, action: 'LOGIN_MFA', entityType: 'Session', entityId: session.sessionId, req })

    ok(res, { token: session.accessToken, refreshToken: session.refreshToken, user: publicUser(user) })
  }),
)

router.post(
  '/refresh',
  wrap(async (req, res) => {
    const refreshToken = z.string().min(10).parse(req.body?.refreshToken)
    const session = await prisma.session.findFirst({ where: { refreshTokenHash: hashToken(refreshToken) } })

    if (!session) throw new ApiError(401, 'Invalid refresh token.')
    if (session.revokedAt) {
      // A revoked token being replayed looks like theft: kill the whole family.
      await prisma.session.updateMany({
        where: { userId: session.userId, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: 'REFRESH_REUSE' },
      })
      await recordSecurityEvent({ userId: session.userId, eventType: 'REFRESH_TOKEN_REUSE', severity: 'HIGH', req })
      throw new ApiError(401, 'Session revoked. Please sign in again.')
    }
    if (session.expiresAt < new Date()) throw new ApiError(401, 'Session expired. Please sign in again.')

    const user = await prisma.user.findUnique({ where: { id: session.userId } })
    if (!user || user.status !== 'ACTIVE') throw new ApiError(401, 'Account is not active.')
    const policy = await getSecurityPolicy()
    if (Date.now() - session.lastActivity.getTime() > policy.sessionTimeoutMinutes * 60_000) {
      await prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date(), revokeReason: 'IDLE_TIMEOUT' } })
      throw new ApiError(401, 'Session expired due to inactivity. Please sign in again.')
    }
    const ipDenial = await enforceRoleIpPolicy(user.role, (req as any).securityContext)
    if (ipDenial) {
      await prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date(), revokeReason: 'IP_POLICY' } })
      await recordSecurityEvent({ userId: user.id, eventType: 'ADMIN_IP_POLICY_DENIED', severity: 'HIGH', req, metadata: { role: user.role } })
      throw new ApiError(403, ipDenial)
    }

    const next = signRefreshToken()
    await prisma.session.update({
      where: { id: session.id },
      data: { refreshTokenHash: hashToken(next), lastActivity: new Date() },
    })

    ok(res, {
      token: jwt.sign(
        { sub: user.id, role: user.role, email: user.email ?? user.phone ?? '', sid: session.sessionId },
        config.accessSecret,
        { expiresIn: config.accessTtlSeconds },
      ),
      refreshToken: next,
    })
  }),
)

router.post(
  '/logout',
  requireAuth({ touch: false }),
  wrap(async (req, res) => {
    const { sessionId } = currentUser(req as any)
    await prisma.session.update({
      where: { sessionId },
      data: { revokedAt: new Date(), revokeReason: 'LOGOUT' },
    })
    await recordAudit({ userId: req.user!.sub, actorId: req.user!.sub, action: 'LOGOUT', entityType: 'Session', entityId: sessionId, req })
    ok(res, { loggedOut: true })
  }),
)

router.get(
  '/me',
  requireAuth(),
  wrap(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: currentUser(req as any).sub } })
    if (!user) throw new ApiError(404, 'User not found.')
    const policy = await getSecurityPolicy()
    ok(res, { user: publicUser(user), idleTimeoutMs: policy.sessionTimeoutMinutes * 60_000 })
  }),
)

router.post(
  '/forgot-password',
  authLimiter,
  wrap(async (req, res) => {
    const target = identifierSchema.parse(req.body?.target)

    // Always the same answer, whether or not the target exists.
    const generic = { requested: true, message: 'If that contact is registered, a recovery code has been sent.' }

    const user = await findUserByIdentifier(target)
    if (!user) {
      ok(res, generic)
      return
    }

    // The spec allows a registered recovery email/phone as well as the login contact.
    const isLoginContact = user.email === target.toLowerCase() || user.phone === target
    const recovery = await prisma.recoveryContact.findFirst({ where: { userId: user.id, value: target, verified: true } })

    if (!isLoginContact && !recovery) {
      await recordSecurityEvent({ userId: user.id, eventType: 'RECOVERY_UNKNOWN_TARGET', severity: 'MEDIUM', req, metadata: { targetHint: isEmail(target) ? 'email' : 'phone' } })
      ok(res, generic)
      return
    }

    await issueCode({
      userId: user.id,
      target,
      purpose: 'PASSWORD_RECOVERY',
      channel: isEmail(target) ? 'EMAIL' : 'SMS',
      label: 'password recovery',
    })
    await recordSecurityEvent({ userId: user.id, eventType: 'RECOVERY_CODE_SENT', severity: 'LOW', req })
    ok(res, generic)
  }),
)

router.post(
  '/reset-password',
  authLimiter,
  wrap(async (req, res) => {
    const target = identifierSchema.parse(req.body?.target)
    const code = z.string().min(4).max(10).parse(req.body?.code)
    const password = z.string().min(8, 'Password must be at least 8 characters.').parse(req.body?.newPassword)
    await assertPasswordPolicy(password)

    const record = await consumeCode({ target, purpose: 'PASSWORD_RECOVERY', code })
    const user = record.userId ? await prisma.user.findUnique({ where: { id: record.userId } }) : null
    if (!user) throw new ApiError(400, 'Recovery code is not linked to an account.')

    // A recovery reset is also the way out of a lockout.
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: hashPassword(password),
        passwordChangedAt: new Date(),
        forcePasswordReset: false,
        failedLoginCount: 0,
        lockedUntil: null,
      },
    })
    await prisma.session.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: 'PASSWORD_RESET' },
    })
    await recordSecurityEvent({ userId: user.id, eventType: 'PASSWORD_RESET', severity: 'HIGH', req })
    await notify({ userId: user.id, title: 'Password changed', message: 'Your Speed Credit password was reset. If this was not you, contact support immediately.', type: 'INFO', push: true })

    ok(res, { reset: true })
  }),
)

/**
 * Clients may change their own password. A loan admin cannot - the spec requires
 * security-admin approval, so that attempt becomes a pending request instead.
 */
router.post(
  '/change-password',
  requireAuth(),
  wrap(async (req, res) => {
    const currentPassword = z.string().min(1).parse(req.body?.currentPassword)
    const newPassword = z.string().min(8, 'New password must be at least 8 characters.').parse(req.body?.newPassword)
    await assertPasswordPolicy(newPassword)
    const actor = currentUser(req as any)

    const user = await prisma.user.findUnique({ where: { id: actor.sub } })
    if (!user || !verifyPassword(currentPassword, user.passwordHash)) {
      await recordSecurityEvent({ userId: actor.sub, eventType: 'PASSWORD_CHANGE_FAILED', severity: 'MEDIUM', req })
      throw new ApiError(401, 'Current password is incorrect.')
    }

    if (user.role === 'LOAN_ADMIN') {
      const existing = await prisma.passwordChangeRequest.findFirst({
        where: { userId: user.id, status: 'PENDING' },
      })
      if (existing) throw new ApiError(409, 'A password change request is already awaiting security approval.')

      const created = await prisma.passwordChangeRequest.create({
        data: {
          userId: user.id,
          status: 'PENDING',
          requestedBy: user.id,
          reason: 'Loan admin self-service change requires security approval.',
        },
      })
      // The desired password is never stored; the admin re-supplies it on approval.
      await notifyAll({
        roles: ['SECURITY_ADMIN'],
        title: 'Loan admin requested a password change',
        message: `${user.fullName ?? user.email ?? user.phone} asked to change their password. Approve or reject it in the security portal.`,
        type: 'INFO',
      })
      await recordAudit({ userId: user.id, actorId: user.id, action: 'PASSWORD_CHANGE_REQUESTED', entityType: 'PasswordChangeRequest', entityId: created.id, req })
      ok(res, { pendingApproval: true, requestId: created.id }, 202)
      return
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: hashPassword(newPassword), passwordChangedAt: new Date() },
    })
    await recordAudit({ userId: user.id, actorId: user.id, action: 'PASSWORD_CHANGED', entityType: 'User', entityId: user.id, req })
    ok(res, { changed: true })
  }),
)

async function notifyAll(args: { roles: Role[]; title: string; message: string; type?: string }) {
  const admins = await prisma.user.findMany({ where: { role: { in: args.roles }, status: 'ACTIVE' } })
  await Promise.all(admins.map((admin) => notify({ userId: admin.id, title: args.title, message: args.message, type: args.type })))
}

export { recordSecurityEvent, recordAudit, notifyAll, publicUser }
export default router
