import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'
import rateLimit from 'express-rate-limit'
import { config } from './config.js'
import { errorHandler, notFound } from './http.js'
import authRoutes from './routes/auth.js'
import clientRoutes from './routes/client.js'
import adminRoutes from './routes/admin.js'
import securityRoutes from './routes/security.js'
import reportsRoutes from './routes/reports.js'
import publicRoutes from './routes/public.js'
import realtimeRoutes from './routes/realtime.js'
import { securityContextMiddleware } from './middleware/securityContext.js'

export function createApp() {
  const app = express()

  app.set('trust proxy', 1)

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'", config.frontendUrl, new URL(process.env.API_PUBLIC_URL ?? `http://localhost:${config.port}`).origin],
          styleSrc: ["'self'", "'unsafe-inline'"],
          // Evidence files are streamed through an authenticated endpoint, not
          // embedded from a public URL, so nothing needs to frame us.
          frameAncestors: ["'none'"],
        },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  )

  app.use(
    cors({
      origin: config.frontendUrl,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-PWA-Installed', 'X-PWA-Offline-Sync', 'X-PWA-Queued-At'],
      exposedHeaders: ['Content-Disposition'],
    }),
  )

  app.use(express.json({ limit: '1mb' }))
  if (!config.isProd) app.use(morgan('dev'))
  app.use(securityContextMiddleware)

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'speed-credit-backend', env: config.env })
  })

  app.get('/api/v1', (_req, res) => {
    res.json({ name: 'Speed Credit API', version: 'v1', status: 'active' })
  })

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  })

  app.use('/api/v1/auth', authLimiterOverride(), authRoutes)
  app.use('/api/v1/client', apiLimiter, clientRoutes)
  app.use('/api/v1/admin', apiLimiter, adminRoutes)
  app.use('/api/v1/security', apiLimiter, securityRoutes)
  app.use('/api/v1/reports', apiLimiter, reportsRoutes)
  app.use('/api/v1/public', publicRoutes)
  app.use('/api/v1/realtime', apiLimiter, realtimeRoutes)

  app.use(notFound)
  app.use(errorHandler)

  return app
}

/** Auth is the abuse target, so it gets the tighter budget. */
function authLimiterOverride() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 50,
    standardHeaders: true,
    legacyHeaders: false,
    message: { status: 'error', message: 'Too many authentication attempts. Please try again later.' },
  })
}
