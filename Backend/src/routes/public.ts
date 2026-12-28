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

const chatLimiter = rateLimit({ windowMs: 60_000, max: 12, standardHeaders: true, legacyHeaders: false })

function localSupportReply(question: string): string {
  const text = question.toLowerCase()
  if (/status|approved|application|apply|loan request/.test(text)) return 'To apply, sign in or create an account, complete verification, and submit the loan amount, purpose, and repayment period. The loan team reviews each application; submission does not guarantee approval. For a specific application status, check My Loans or contact the loan team.'
  if (/payment|pay|evidence|partial|installment|receipt|proof/.test(text)) return 'Open Payment Evidence, select the installment, choose the full available balance or enter a partial amount, select your payment channel, and upload your receipt. You can submit separate evidence items for one installment. Pending amounts are reserved, and the balance updates after the loan team approves the evidence.'
  if (/schedule|due date|countdown|repay/.test(text)) return 'Your repayment schedule lists each installment, due date, amount, and current balance. An approved partial payment reduces the balance and leaves the installment partially paid until the rest is approved.'
  if (/password|forgot|reset|contact|email|phone|verification/.test(text)) return 'Use Forgot Password on the sign-in page to request a recovery code through a registered or verified recovery contact. To change your email or phone, open Profile and verify first through your existing contact, then verify the new contact.'
  if (/message|support|contact/.test(text)) return 'You can send a message from the Contact page or contact the loan team from your account. Never send your password or verification code in a message.'
  return 'I can help with loan applications, repayment schedules, payment evidence, and account recovery. What would you like help with? For a private account status, check your portal or contact the loan team.'
}

/** Server-side Gemini proxy. The API key stays in the backend environment. */
router.post('/chat', chatLimiter, wrap(async (req, res) => {
  const { message, history = [] } = z.object({
    message: z.string().trim().min(1).max(1500),
    history: z.array(z.object({ role: z.enum(['user', 'model']), text: z.string().max(1500) })).max(8).optional(),
  }).parse(req.body)
  const key = process.env.GEMINI_API_KEY
  if (!key) return ok(res, { reply: localSupportReply(message), source: 'local-help' })
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash-lite'
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(7000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: 'You are Speed Credit support. Explain loan applications, approval steps, repayment schedules, partial and full payments, and payment evidence in plain language. Never claim guaranteed approval, request passwords or verification codes, reveal private account data, or invent a user account status. Direct account-specific status questions to the authenticated portal or loan administrator.' }] },
        contents: [...history, { role: 'user', parts: [{ text: message }] }].map((item: any) => ({ role: item.role, parts: [{ text: item.text }] })),
        generationConfig: { temperature: 0.3, maxOutputTokens: 500 },
      }),
    })
    const payload: any = await response.json().catch(() => ({}))
    const reply = payload.candidates?.[0]?.content?.parts?.map((part: any) => part.text ?? '').join('').trim()
    if (response.ok && reply) return ok(res, { reply, source: 'gemini' })
    console.warn(`Gemini chat returned HTTP ${response.status}; using local help response.`)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.cause && ((error as any).cause as NodeJS.ErrnoException).code
    console.warn(`Gemini chat request failed${code ? ` (${code})` : ''}; using local help response.`)
  }
  ok(res, { reply: localSupportReply(message), source: 'local-help' })
}))

router.get('/guide', (_req, res) => {
  res.type('text/html').send(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Speed Credit guide</title><style>body{font:16px/1.6 system-ui;max-width:820px;margin:3rem auto;padding:0 1rem;color:#1e293b}h1,h2{color:#0f766e}li{margin:.4rem 0}</style></head><body><h1>Speed Credit system guide</h1><p>This guide explains the customer-facing loan and payment process.</p><h2>Applying</h2><ol><li>Create and verify your account using your contact details.</li><li>Submit a loan application with the requested identity, amount, purpose, and repayment period.</li><li>The loan team reviews the application. Submission does not guarantee approval.</li><li>If approved, the administrator records the loan terms and start date. Your repayment schedule shows the due dates and amounts.</li></ol><h2>Making payments</h2><ol><li>Open Payment Evidence and select an eligible installment.</li><li>Choose the full available balance or enter a partial amount.</li><li>Select the payment channel, optionally add a reference, and attach proof of payment.</li><li>You may submit more than one proof for an installment. Pending submissions reserve their amounts; the installment updates after approval.</li></ol><h2>Account and support</h2><p>Payment History shows submitted evidence and its review status. Notifications show account updates. Use Forgot Password to request a recovery code through a registered contact. Never share your password or verification code.</p><p>For a question about a specific account, sign in or contact the loan team.</p></body></html>`)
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
      idleTimeoutMs: (await (await import('../services/securityPolicy.js')).getSecurityPolicy()).sessionTimeoutMinutes * 60_000,
    })
  }),
)

export default router
