import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { prisma } from '../prisma.js'
import { ok, wrap } from '../http.js'
import { notifyAllAdmins } from '../services/notifications.js'

const router = Router()

const contactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: 'error', message: 'Too many messages from this address. Try again later.' },
})

/** Homepage contact form -> loan admin inbox. */
router.post(
  '/contact',
  contactLimiter,
  wrap(async (req, res) => {
    const parsed = z
      .object({
        name: z.string().min(2, 'Name is required.'),
        email: z.string().email('A valid email is required.'),
        phone: z.string().min(7).optional(),
        subject: z.string().max(200).optional(),
        message: z.string().min(5, 'Please write a message.'),
      })
      .parse(req.body)

    const stored = await prisma.clientMessage.create({
      data: {
        name: parsed.name,
        email: parsed.email.toLowerCase(),
        phone: parsed.phone,
        subject: parsed.subject,
        message: parsed.message,
      },
    })

    await notifyAllAdmins(['LOAN_ADMIN'], {
      title: `New message from ${parsed.name}`,
      message: parsed.message.slice(0, 300),
      type: 'INFO',
    })

    ok(res, { received: true, id: stored.id }, 201)
  }),
)

router.get(
  '/config',
  wrap(async (_req, res) => {
    ok(res, {
      currency: 'RWF',
      maxRepaymentPeriods: 6,
      frequencies: ['WEEKLY', 'BIWEEKLY', 'MONTHLY'],
      idleTimeoutMs: (await import('../config.js')).config.idleTimeoutMs,
    })
  }),
)

export default router
