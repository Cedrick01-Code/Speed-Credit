import type { NextFunction, Response } from 'express'
import jwt from 'jsonwebtoken'
import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import { config } from './config.js'
import { getSecurityPolicy, enforceRoleIpPolicy } from './services/securityPolicy.js'
import { prisma } from './prisma.js'
import { ApiError, type AuthedRequest, type SecurityContext } from './http.js'

export type TokenPayload = {
  sub: string
  role: string
  email: string
  sid: string
}

export function hashPassword(plain: string): string {
  return bcrypt.hashSync(plain, 10)
}

export function verifyPassword(plain: string, hash: string): boolean {
  try {
    return bcrypt.compareSync(plain, hash)
  } catch {
    return false
  }
}

export function signAccessToken(payload: TokenPayload): string {
  return jwt.sign(payload, config.accessSecret, { expiresIn: config.accessTtlSeconds })
}

export function signRefreshToken(): string {
  return crypto.randomBytes(48).toString('hex')
}

export function hashToken(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex')
}

export function newSessionId(): string {
  return crypto.randomUUID()
}

export type UserRecord = {
  id: string
  role: string
  email: string | null
  phone: string | null
  fullName: string | null
  status: string
}

export async function createSession(
  user: UserRecord,
  meta: { ip?: string; userAgent?: string; securityContext?: SecurityContext },
) {
  const sessionId = newSessionId()
  const refresh = signRefreshToken()
  const expiresAt = new Date(Date.now() + config.refreshTtlSeconds * 1000)

  const session = await prisma.session.create({
    data: {
      userId: user.id,
      sessionId,
      refreshTokenHash: hashToken(refresh),
      ipAddress: meta.ip,
      browser: meta.userAgent?.slice(0, 120),
      country: meta.securityContext?.country,
      region: meta.securityContext?.region,
      city: meta.securityContext?.city,
      latitude: meta.securityContext?.latitude ?? undefined,
      longitude: meta.securityContext?.longitude ?? undefined,
      timezone: meta.securityContext?.timezone,
      deviceInfo: meta.securityContext?.deviceInfo,
      os: meta.securityContext?.deviceInfo.split(' on ').at(-1),
      isPwaInstalled: meta.securityContext?.isPwaInstalled ?? false,
      lastActivity: new Date(),
      expiresAt,
      // An open session is stored as an explicit null, not an absent field: on
      // MongoDB `revokedAt: null` filters match nulls only, and every revocation
      // query relies on them.
      revokedAt: null,
    },
  })

  return {
    sessionId,
    accessToken: signAccessToken({
      sub: user.id,
      role: user.role,
      email: user.email ?? user.phone ?? '',
      sid: sessionId,
    }),
    refreshToken: refresh,
    session,
  }
}

/**
 * Verifies the access token AND the server-side session, so logout, revocation
 * and the 5-minute inactivity rule cannot be bypassed by holding a live JWT.
 * The role always comes from the signed token and the re-loaded user, never
 * from anything the client sent.
 */
export function requireAuth(options: { touch?: boolean } = {}) {
  const touch = options.touch !== false
  return async (req: AuthedRequest, _res: Response, next: NextFunction) => {
    try {
      const header = req.headers.authorization
      if (!header?.startsWith('Bearer ')) throw new ApiError(401, 'Authentication required.')

      let decoded: TokenPayload
      try {
        decoded = jwt.verify(header.slice(7), config.accessSecret) as TokenPayload
      } catch {
        throw new ApiError(401, 'Invalid or expired token.')
      }

      const session = await prisma.session.findUnique({ where: { sessionId: decoded.sid } })
      if (!session) throw new ApiError(401, 'Session not found. Please sign in again.')
      if (session.revokedAt) throw new ApiError(401, 'Session revoked. Please sign in again.')
      if (session.expiresAt < new Date()) throw new ApiError(401, 'Session expired. Please sign in again.')

      const policy = await getSecurityPolicy()
      const idleTimeoutMs = policy.sessionTimeoutMinutes * 60_000
      const idleMs = Date.now() - session.lastActivity.getTime()
      if (idleMs > idleTimeoutMs) {
        await prisma.session.update({
          where: { id: session.id },
          data: { revokedAt: new Date(), revokeReason: 'IDLE_TIMEOUT' },
        })
        await prisma.securityEvent.create({
          data: {
            userId: session.userId,
            eventType: 'SESSION_IDLE_TIMEOUT',
            severity: 'LOW',
            ipAddress: session.ipAddress,
            resource: 'Session',
            resourceId: session.sessionId,
            metadata: { idleMinutes: Math.round(idleMs / 60000) },
          },
        })
        throw new ApiError(401, 'Inactive session terminated after 5 minutes.')
      }

      // Re-read the user so a suspension or role change takes effect at once.
      const user = await prisma.user.findUnique({ where: { id: decoded.sub } })
      if (!user) throw new ApiError(401, 'Account no longer exists.')
      if (user.status === 'SUSPENDED' || user.status === 'LOCKED') {
        await prisma.session.update({
          where: { id: session.id },
          data: { revokedAt: new Date(), revokeReason: 'ACCOUNT_' + user.status },
        })
        throw new ApiError(403, `Account is ${user.status.toLowerCase()}.`)
      }

      const ipDenial = await enforceRoleIpPolicy(user.role, req.securityContext)
      if (ipDenial) {
        await prisma.securityEvent.create({ data: {
          userId: user.id, actorId: user.id, eventType: 'ADMIN_IP_POLICY_DENIED', severity: 'HIGH',
          ipAddress: req.securityContext?.ipAddress ?? req.ip, userAgent: req.securityContext?.userAgent,
          resource: req.path, metadata: { reason: ipDenial },
        } })
        throw new ApiError(403, ipDenial)
      }

      req.user = {
        sub: user.id,
        role: user.role,
        email: user.email ?? user.phone ?? '',
        sessionId: session.sessionId,
      }

      if (touch) {
        await prisma.session.update({
          where: { id: session.id },
          data: { lastActivity: new Date() },
        })
      }
      next()
    } catch (error) {
      next(error)
    }
  }
}

export function requireRole(...roles: string[]) {
  return (req: AuthedRequest, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new ApiError(401, 'Authentication required.'))
    if (!roles.includes(req.user.role)) {
      void prisma.securityEvent.create({
        data: {
          userId: req.user.sub,
          actorId: req.user.sub,
          eventType: 'ROLE_DENIED',
          severity: 'MEDIUM',
          ipAddress: req.ip,
          resource: req.path,
          metadata: { needed: roles, has: req.user.role },
        },
      })
      return next(new ApiError(403, 'Insufficient permissions.'))
    }
    next()
  }
}

export function currentUser(req: AuthedRequest) {
  if (!req.user) throw new ApiError(401, 'Authentication required.')
  return req.user
}
