import { Router } from 'express'
import { requireAuth, currentUser } from '../auth.js'
import { prisma } from '../prisma.js'
import { subscribeRealtime } from '../services/realtime.js'

const router = Router()

router.get('/', requireAuth(), async (req, res, next) => {
  try {
    const actor = currentUser(req as any)
    res.status(200)
    res.setHeader('content-type', 'text/event-stream; charset=utf-8')
    res.setHeader('cache-control', 'no-cache, no-transform')
    res.setHeader('connection', 'keep-alive')
    res.flushHeaders()
    res.write(`event: ready\ndata: ${JSON.stringify({ connected: true })}\n\n`)

    const unsubscribe = subscribeRealtime(res)
    const heartbeat = setInterval(async () => {
      try {
        const session = await prisma.session.findUnique({ where: { sessionId: actor.sessionId } })
        const user = await prisma.user.findUnique({ where: { id: actor.sub }, select: { status: true } })
        if (!session || session.revokedAt || session.expiresAt <= new Date() || !user || user.status !== 'ACTIVE') {
          res.end()
          return
        }
        res.write(': heartbeat\n\n')
      } catch {
        res.end()
      }
    }, 25_000)

    res.on('close', () => {
      clearInterval(heartbeat)
      unsubscribe()
    })
  } catch (error) {
    next(error)
  }
})

export default router
