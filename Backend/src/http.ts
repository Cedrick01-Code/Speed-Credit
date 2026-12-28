import type { NextFunction, Request, Response } from 'express'
import { ZodError } from 'zod'
import { jsonSafe } from './money.js'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message)
  }
}

export function ok(res: Response, data: unknown, status = 200): void {
  res.status(status).json(jsonSafe({ status: 'success', data }))
}

export type AuthedRequest = Request & {
  user?: { sub: string; role: string; email: string; sessionId: string }
  securityContext?: SecurityContext
}

export type SecurityContext = {
  ipAddress: string
  country: string | null
  region: string | null
  city: string | null
  latitude: number | null
  longitude: number | null
  timezone: string | null
  userAgent: string
  deviceInfo: string
  isPwaInstalled: boolean
  isOfflineSync: boolean
}

type Handler = (req: any, res: Response, next: NextFunction) => Promise<unknown> | unknown

export function wrap(handler: Handler) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(handler(req, res, next)).catch(next)
  }
}

export function notFound(_req: Request, res: Response): void {
  res.status(404).json({ status: 'error', message: 'Route not found.' })
}

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (error instanceof ApiError) {
    res.status(error.status).json({ status: 'error', message: error.message })
    return
  }
  if (error instanceof ZodError) {
    res.status(400).json({ status: 'error', message: error.errors[0]?.message ?? 'Invalid request.' })
    return
  }
  const anyErr = error as { code?: string; message?: string; meta?: { target?: unknown } }
  if (anyErr?.code === 'LIMIT_FILE_SIZE') {
    res.status(400).json({ status: 'error', message: `File exceeds the size limit.` })
    return
  }
  // A partial unique index can still win a race the pre-check missed; report it
  // as the conflict it is instead of leaking a 500.
  if (anyErr?.code === 'P2002') {
    const target = Array.isArray(anyErr.meta?.target) ? (anyErr.meta?.target as string[]).join(', ') : String(anyErr.meta?.target ?? 'the record')
    res.status(409).json({ status: 'error', message: `That ${target} is already registered.` })
    return
  }
  console.error(error)
  res.status(500).json({ status: 'error', message: 'Internal server error.' })
}
