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
const expectedPhone = String(process.env.WHATSAPP_EXPECTED_PHONE ?? '').replace(/\\D/g, '')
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
const stateFile = path.join(sessionPath, "service-state.json")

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
  return { state, connected: state === 'CONNECTED' && (!expectedPhone || phoneNumber === expectedPhone), phoneNumber, expectedPhone: expectedPhone || null, accountMatches: !expectedPhone || phoneNumber === expectedPhone, qrRequired: state === 'QR_REQUIRED', qrVersion, lastError }
}

async function loadPersistentState() {
  await fs.mkdir(sessionPath, { recursive: true, mode: 0o700 });
  await fs.chmod(sessionPath, 0o700);
  try {
    const saved = JSON.parse(await fs.readFile(stateFile, "utf8"));
    for (const [key, value] of Array.isArray(saved.acceptedMessages) ? saved.acceptedMessages : []) {
      if (typeof key === "string" && value?.messageId) acceptedMessages.set(key, value);
    }
    for (const [key, value] of Array.isArray(saved.messageAcknowledgements) ? saved.messageAcknowledgements : []) {
      if (typeof key === "string" && Number.isFinite(Number(value?.ack))) messageAcknowledgements.set(key, value);
    }
  } catch (error) {
    if (error?.code !== "ENOENT") {
      lastError = "WhatsApp persistent state could not be read; request deduplication may reset.";
      console.error("[whatsapp-service] state file could not be read");
    }
  }
}
let persistQueue = Promise.resolve();
function persistState() {
  persistQueue = persistQueue.catch(() => undefined).then(async () => {
    const snapshot = JSON.stringify({
      acceptedMessages: [...acceptedMessages.entries()].slice(-10000),
      messageAcknowledgements: [...messageAcknowledgements.entries()].slice(-10000),
    });
    const temporary = stateFile + ".tmp";
    await fs.writeFile(temporary, snapshot, { encoding: "utf8", mode: 0o600 });
    await fs.rename(temporary, stateFile);
    await fs.chmod(stateFile, 0o600);
  });
  return persistQueue;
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
      phoneNumber = nextClient.info?.wid?.user ?? null
      qrDataUrl = null
      if (expectedPhone && phoneNumber !== expectedPhone) {
        state = 'ACCOUNT_MISMATCH'
        lastError = 'The linked WhatsApp account does not match WHATSAPP_EXPECTED_PHONE.'
        console.error('[whatsapp-service] linked account does not match configured sender')
        return
      }
      state = 'CONNECTED'
      lastError = null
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
        while (messageAcknowledgements.size > 10000) messageAcknowledgements.delete(messageAcknowledgements.keys().next().value)
        void persistState().catch(() => { lastError = "WhatsApp message status could not be persisted." })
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
  if (requestId && acceptedMessages.has(requestId)) return res.json({ status: 'success', data: acceptedMessages.get(requestId) })
  try {
    const digits = phone.replace(/\D/g, '')
    const numberId = await client.getNumberId(digits)
    if (!numberId) return res.status(400).json({ status: 'error', message: 'This phone number is not registered on WhatsApp.' })
    const sent = await client.sendMessage(numberId._serialized, message)
    const result = { accepted: true, messageId: sent.id._serialized, state: 'SENT' }
    if (requestId) {
      acceptedMessages.set(requestId, result)
      while (acceptedMessages.size > 10000) acceptedMessages.delete(acceptedMessages.keys().next().value)
      try { await persistState() } catch {
        lastError = "WhatsApp accepted a message but its deduplication record could not be persisted."
        console.error("[whatsapp-service] accepted-message state write failed")
      }
    }
    res.json({ status: 'success', data: result })
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'WhatsApp send failed.'
    res.status(502).json({ status: 'error', message: detail.slice(0, 300), outcome: 'UNKNOWN' })
  }
})

app.get('/message-status/:id', (req, res) => {
  const value = messageAcknowledgements.get(req.params.id)
  if (!value) return res.json({ status: 'success', data: { state: 'SENT', acknowledgement: null } })
  const state = value.ack >= 3 ? 'READ' : value.ack >= 2 ? 'DELIVERED' : value.ack >= 1 ? 'SENT' : 'QUEUED'
  res.json({ status: 'success', data: { state, acknowledgement: value.ack, updatedAt: value.updatedAt } })
})

await loadPersistentState()

const server = app.listen(port, '0.0.0.0', () => {
  if (!serviceSecret) console.error('[whatsapp-service] WHATSAPP_SERVICE_SECRET is missing; protected routes are disabled.')
  console.info(`[whatsapp-service] listening on :${port}`)
  const savedSession = path.join(sessionPath, `session-${clientId}`)
  void fs.access(savedSession).then(() => connect()).catch(() => undefined)
})

async function shutdown() {
  server.close()
  await persistState().catch(() => undefined)
  if (client) await client.destroy().catch(() => undefined)
  process.exit(0)
}
process.on('SIGINT', () => void shutdown())
process.on('SIGTERM', () => void shutdown())
