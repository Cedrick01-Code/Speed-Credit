import type { NextFunction, Request, Response } from 'express'
import geoip from 'geoip-lite'
import { prisma } from '../prisma.js'
import type { AuthedRequest, SecurityContext } from '../http.js'
import { ApiError } from '../http.js'
import { getSecurityPolicy, isGlobalIpBlocked } from '../services/securityPolicy.js'

function browserAndOs(userAgent: string): string {
  const browser = /Edg\//.test(userAgent) ? 'Edge'
    : /Firefox\//.test(userAgent) ? 'Firefox'
      : /Chrome\//.test(userAgent) ? 'Chrome'
        : /Safari\//.test(userAgent) ? 'Safari' : 'Unknown browser'
  const os = /Android/.test(userAgent) ? 'Android'
    : /iPhone|iPad|iPod/.test(userAgent) ? 'iOS'
      : /Windows/.test(userAgent) ? 'Windows'
        : /Mac OS/.test(userAgent) ? 'macOS'
          : /Linux/.test(userAgent) ? 'Linux' : 'Unknown OS'
  const device = /iPad|Tablet/.test(userAgent) ? 'Tablet'
    : /Mobile|Android|iPhone/.test(userAgent) ? 'Mobile' : 'Desktop'
  return `${device} · ${browser} on ${os}`
}

function clientIp(req: Request): string {
  return (req.ip || req.socket.remoteAddress || '0.0.0.0').replace(/^::ffff:/i, '')
}

function makeContext(req: Request): SecurityContext {
  const ipAddress = clientIp(req)
  const geo = geoip.lookup(ipAddress)
  const userAgent = String(req.headers['user-agent'] ?? 'Unknown').slice(0, 500)
  return {
    ipAddress,
    country: geo?.country ?? null,
    region: geo?.region ?? null,
    city: geo?.city ?? null,
    latitude: geo?.ll?.[0] ?? null,
    longitude: geo?.ll?.[1] ?? null,
    timezone: geo?.timezone ?? null,
    userAgent,
    deviceInfo: browserAndOs(userAgent),
    isPwaInstalled: req.headers['x-pwa-installed'] === 'true',
    isOfflineSync: req.headers['x-pwa-offline-sync'] === 'true',
  }
}

function categoryFor(path: string): string {
  if (path.startsWith('/api/v1/auth')) return 'AUTH'
  if (path.startsWith('/api/v1/security')) return 'SECURITY'
  if (/payment|repayment/.test(path)) return 'PAYMENT'
  if (/loan|application/.test(path)) return 'LOAN_LIFECYCLE'
  if (/profile|user/.test(path)) return 'PROFILE'
  return 'SYSTEM'
}

function targetFor(path: string): { targetType?: string; targetId?: string } {
  const parts = path.split('/').filter(Boolean)
  const id = parts.find((part) => /^[a-z0-9]{20,}$/i.test(part))
  return { targetType: parts.some((part) => /loan/i.test(part)) ? 'Loan' : undefined, targetId: id }
}

function auditMutations(req: AuthedRequest, res: Response, context: SecurityContext): void {
  res.once('finish', () => {
    if (req.method === 'GET' || req.originalUrl.startsWith('/health')) return
    void (async () => {
      let actorId = req.user?.sub ?? null
      let actorEmail = req.user?.email ?? null
      let actorRole = req.user?.role ?? null
      if (!actorId && req.originalUrl.startsWith('/api/v1/auth/login')) {
        const identifier = String(req.body?.identifier ?? '')
        if (identifier) {
          const user = await prisma.user.findFirst({
            where: identifier.includes('@') ? { email: identifier.toLowerCase() } : { phone: identifier },
            select: { id: true, email: true, role: true },
          })
          actorId = user?.id ?? null
          actorEmail = user?.email ?? null
          actorRole = user?.role ?? null
        }
      }
      const target = targetFor(req.path)
      await prisma.auditLog.create({
        data: {
          actorId,
          userId: actorId,
          actorEmail,
          actorRole: actorRole as any,
          action: `${req.method} ${req.path}`.slice(0, 160),
          category: categoryFor(req.path),
          severity: res.statusCode >= 500 ? 'CRITICAL' : res.statusCode >= 400 ? 'WARNING' : 'INFO',
          outcome: res.statusCode >= 400 ? 'FAILURE' : 'SUCCESS',
          entityType: target.targetType,
          entityId: target.targetId,
          targetType: target.targetType,
          targetId: target.targetId,
          ipAddress: context.ipAddress,
          country: context.country,
          region: context.region,
          city: context.city,
          latitude: context.latitude,
          longitude: context.longitude,
          timezone: context.timezone,
          userAgent: context.userAgent,
          deviceInfo: context.deviceInfo,
          isOfflineSync: context.isOfflineSync,
          metadata: { statusCode: res.statusCode, method: req.method, path: req.path, isPwaInstalled: context.isPwaInstalled },
        },
      })
    })().catch((error) => console.error('[security-audit] failed to write request audit:', error))
  })
}

export async function securityContextMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  const context = makeContext(req)
  const authed = req as AuthedRequest
  authed.securityContext = context
  auditMutations(authed, res, context)

  if (req.path.startsWith('/health')) return next()
  try {
    if (context.isOfflineSync) {
      const queuedAt = Date.parse(String(req.headers['x-pwa-queued-at'] ?? ''))
      const policy = await getSecurityPolicy()
      const maxAge = policy.pwaOfflineTokenMaxHours * 3_600_000
      if (!Number.isFinite(queuedAt) || queuedAt > Date.now() || Date.now() - queuedAt > maxAge) {
        throw new ApiError(400, 'This offline request expired. Please review it and submit again while online.')
      }
    }
    const reason = await isGlobalIpBlocked(context.ipAddress)
    if (reason) {
      await prisma.securityEvent.create({
        data: {
          eventType: 'BLOCKED_IP_ACCESS_ATTEMPT',
          severity: 'HIGH',
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
          resource: req.path,
          metadata: { reason },
        },
      })
      res.status(403).json({ status: 'error', message: 'Access denied from this IP address.' })
      return
    }
    next()
  } catch (error) {
    next(error)
  }
}
