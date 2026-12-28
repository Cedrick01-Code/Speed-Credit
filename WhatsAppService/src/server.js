import 'dotenv/config'
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import express from 'express'
import rateLimit from 'express-rate-limit'
import QRCode from 'qrcode'
import whatsappWeb from 'whatsapp-web.js'

const { Client, LocalAuth } = whatsappWeb

const port = Number(process.env.WHATSAPP_SERVICE_PORT ?? 3001)
const sessionPath = path.resolve(process.env.WHATSAPP_SESSION_PATH ?? './data')
const clientId = process.env.WHATSAPP_CLIENT_ID ?? 'speed-credit-main'
const serviceSecret = process.env.WHATSAPP_SERVICE_SECRET ?? ''

let client = null
let state = 'DISCONNECTED'
let qrDataUrl = null
let qrVersion = 0
let phoneNumber = null
let lastError = null
let initializePromise = null
const acceptedMessages = new Map()
const messageAcknowledgements = new Map()
const messageStateFile = path.join(sessionPath, 'message-state.json')
let messageStateWrite = Promise.resolve()

async function loadMessageState() {
  try {
    const saved = JSON.parse(await fs.readFile(messageStateFile, 'utf8'))
    for (const [id, value] of Object.entries(saved.acceptedMessages ?? {})) {
      if (typeof id === 'string' && value && typeof value === 'object') acceptedMessages.set(id, value)
    }
    for (const [id, value] of Object.entries(saved.messageAcknowledgements ?? {})) {
      if (typeof id === 'string' && value && typeof value === 'object') messageAcknowledgements.set(id, value)
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
}

function persistMessageState() {
  messageStateWrite = messageStateWrite.catch(() => undefined).then(async () => {
    await fs.mkdir(sessionPath, { recursive: true, mode: 0o700 })
    const accepted = [...acceptedMessages.entries()].slice(-2000)
    const acknowledgements = [...messageAcknowledgements.entries()].slice(-2000)
    const temporary = `${messageStateFile}.tmp`
    await fs.writeFile(temporary, JSON.stringify({
      acceptedMessages: Object.fromEntries(accepted),
      messageAcknowledgements: Object.fromEntries(acknowledgements),
    }), { mode: 0o600 })
    await fs.rename(temporary, messageStateFile)
  })
  return messageStateWrite
}

const messageStateReady = loadMessageState()

const app = express()
app.disable('x-powered-by')
app.use(express.json({ limit: '32kb' }))
app.use((req, res, next) => {
  res.setHeader('cache-control', 'no-store')
  next()
})

function authorized(req) {
  if (!serviceSecret) return false
  const actual = Buffer.from(req.get('authorization') ?? '')
  const expected = Buffer.from(`Bearer ${serviceSecret}`)
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected)
}

app.use((req, res, next) => {
  if (req.path === '/health') return next()
  if (!authorized(req)) return res.status(401).json({ status: 'error', message: 'Unauthorized.' })
  next()
})

const messageLimiter = rateLimit({ windowMs: 60_000, max: 20, standardHeaders: true, legacyHeaders: false })

function statusPayload() {
  return { state, connected: state === 'CONNECTED', phoneNumber, qrRequired: state === 'QR_REQUIRED', qrVersion, lastError }
}

function createClient() {
  const browser = process.env.PUPPETEER_EXECUTABLE_PATH
  return new Client({
    authStrategy: new LocalAuth({ clientId, dataPath: sessionPath }),
    puppeteer: {
      ...(browser ? { executablePath: browser } : {}),
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    },
  })
}

async function connect() {
  if (state === 'CONNECTED' || initializePromise) return statusPayload()
  state = 'INITIALIZING'
  qrDataUrl = null
  lastError = null
  initializePromise = (async () => {
    await fs.mkdir(sessionPath, { recursive: true, mode: 0o700 })
    await fs.chmod(sessionPath, 0o700)
    const nextClient = createClient()
    client = nextClient
    nextClient.on('qr', (qr) => {
      state = 'QR_REQUIRED'
      qrDataUrl = null
      const currentQrVersion = ++qrVersion
      void QRCode.toDataURL(qr, { errorCorrectionLevel: 'M', margin: 2, width: 320 })
        .then((value) => { if (client === nextClient && state === 'QR_REQUIRED' && qrVersion === currentQrVersion) qrDataUrl = value })
        .catch(() => { lastError = 'Could not render the WhatsApp pairing QR.' })
    })
    nextClient.on('authenticated', () => {
      state = 'AUTHENTICATED'
      qrDataUrl = null
      lastError = null
    })
    nextClient.on('ready', () => {
      state = 'CONNECTED'
      qrDataUrl = null
      lastError = null
      phoneNumber = nextClient.info?.wid?.user ?? null
      console.info('[whatsapp-service] session connected')
    })
    nextClient.on('auth_failure', (message) => {
      state = 'AUTH_FAILURE'
      qrDataUrl = null
      lastError = String(message).slice(0, 300)
      console.error('[whatsapp-service] authentication failed')
    })
    nextClient.on('disconnected', (reason) => {
      state = 'DISCONNECTED'
      qrDataUrl = null
      phoneNumber = null
      lastError = String(reason ?? 'WhatsApp disconnected.').slice(0, 300)
      client = null
      console.warn('[whatsapp-service] session disconnected')
    })
    nextClient.on('message_ack', (message, ack) => {
      const id = message?.id?._serialized
      if (id) {
        messageAcknowledgements.set(id, { ack, updatedAt: new Date().toISOString() })
        void persistMessageState().catch((error) => console.error('[whatsapp-service] could not persist message acknowledgement:', error))
      }
    })
    await nextClient.initialize()
  })().catch((error) => {
    state = 'AUTH_FAILURE'
    lastError = error instanceof Error ? error.message.slice(0, 300) : 'WhatsApp initialization failed.'
    console.error('[whatsapp-service] initialization failed:', lastError)
  }).finally(() => { initializePromise = null })
  void initializePromise
  return statusPayload()
}

app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'speed-credit-whatsapp' }))
app.get('/status', (_req, res) => res.json({ status: 'success', data: statusPayload() }))
app.get('/qr', (_req, res) => {
  if (state !== 'QR_REQUIRED' || !qrDataUrl) return res.status(409).json({ status: 'error', message: 'A WhatsApp QR code is not ready yet.' })
  res.json({ status: 'success', data: { qrDataUrl, version: qrVersion } })
})
app.post('/connect', async (_req, res) => {
  await connect()
  res.json({ status: 'success', data: statusPayload() })
})
app.post('/disconnect', async (_req, res) => {
  const current = client
  client = null
  state = 'DISCONNECTED'
  qrDataUrl = null
  phoneNumber = null
  lastError = null
  if (current) {
    try { await current.logout() } catch { await current.destroy().catch(() => undefined) }
  }
  await fs.rm(path.join(sessionPath, `session-${clientId}`), { recursive: true, force: true })
  res.json({ status: 'success', data: statusPayload() })
})

app.post('/send-message', messageLimiter, async (req, res) => {
  const parsed = req.body ?? {}
  const phone = typeof parsed.to === 'string' ? parsed.to.trim() : ''
  const message = typeof parsed.message === 'string' ? parsed.message.trim() : ''
  const requestId = typeof parsed.requestId === 'string' ? parsed.requestId.slice(0, 100) : ''
  if (!/^\+?[1-9]\d{7,14}$/.test(phone)) return res.status(400).json({ status: 'error', message: 'Enter a valid international phone number, including country code.' })
  if (!message || message.length > 4000) return res.status(400).json({ status: 'error', message: 'Message must contain 1 to 4000 characters.' })
  if (!client || state !== 'CONNECTED') return res.status(503).json({ status: 'error', message: 'WhatsApp is not connected.' })
  await messageStateReady
  if (requestId && acceptedMessages.has(requestId)) return res.json({ status: 'success', data: acceptedMessages.get(requestId) })
  try {
    const digits = phone.replace(/\D/g, '')
    const numberId = await client.getNumberId(digits)
    if (!numberId) return res.status(400).json({ status: 'error', message: 'This phone number is not registered on WhatsApp.' })
    const sent = await client.sendMessage(numberId._serialized, message)
    const result = { accepted: true, messageId: sent.id._serialized, state: 'SENT' }
    if (requestId) {
      acceptedMessages.set(requestId, result)
      await persistMessageState()
    }
    res.json({ status: 'success', data: result })
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'WhatsApp send failed.'
    res.status(502).json({ status: 'error', message: detail.slice(0, 300), outcome: 'UNKNOWN' })
  }
})

app.get('/message-status/:id', async (req, res) => {
  await messageStateReady
  const value = messageAcknowledgements.get(req.params.id)
  if (!value) return res.json({ status: 'success', data: { state: 'SENT', acknowledgement: null } })
  const state = value.ack >= 3 ? 'READ' : value.ack >= 2 ? 'DELIVERED' : value.ack >= 1 ? 'SENT' : 'QUEUED'
  res.json({ status: 'success', data: { state, acknowledgement: value.ack, updatedAt: value.updatedAt } })
})

const server = app.listen(port, '0.0.0.0', () => {
  if (!serviceSecret) console.error('[whatsapp-service] WHATSAPP_SERVICE_SECRET is missing; protected routes are disabled.')
  console.info(`[whatsapp-service] listening on :${port}`)
  const savedSession = path.join(sessionPath, `session-${clientId}`)
  void messageStateReady
    .then(() => fs.access(savedSession))
    .then(() => connect())
    .catch((error) => {
      if (error?.code !== 'ENOENT') console.error('[whatsapp-service] startup state restore failed:', error)
    })
})

async function shutdown() {
  server.close()
  if (client) await client.destroy().catch(() => undefined)
  process.exit(0)
}
process.on('SIGINT', () => void shutdown())
process.on('SIGTERM', () => void shutdown())
