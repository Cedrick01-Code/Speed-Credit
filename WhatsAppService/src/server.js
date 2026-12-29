import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import rateLimit from 'express-rate-limit';
import QRCode from 'qrcode';
import makeWASocket, { DisconnectReason, useMultiFileAuthState } from '@whiskeysockets/baileys';

const port = Number(process.env.PORT ?? process.env.WHATSAPP_SERVICE_PORT ?? 3001);
const dataPath = path.resolve(process.env.WHATSAPP_SESSION_PATH ?? './data');
const authPath = path.resolve(process.env.WHATSAPP_AUTH_PATH ?? path.join(dataPath, 'auth'));
const expectedPhone = String(process.env.WHATSAPP_EXPECTED_PHONE ?? '').replace(/\D/g, '');
const serviceSecret = process.env.WHATSAPP_SERVICE_SECRET ?? '';
let sock = null, state = 'DISCONNECTED', qrDataUrl = null, qrVersion = 0, phoneNumber = null, lastError = null, connectPromise = null;
const acceptedMessages = new Map(), messageAcknowledgements = new Map();
const stateFile = path.join(dataPath, 'service-state.json');
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));
app.use((_req, res, next) => { res.setHeader('cache-control', 'no-store'); next(); });

function authorized(req) {
  if (!serviceSecret) return false;
  const actual = Buffer.from(req.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${serviceSecret}`);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}
app.use((req, res, next) => req.path === '/health' || authorized(req) ? next() : res.status(401).json({ status: 'error', message: 'Unauthorized.' }));
const messageLimiter = rateLimit({ windowMs: 60_000, max: 20, standardHeaders: true, legacyHeaders: false });

function statusPayload() {
  return { state, connected: state === 'CONNECTED' && (!expectedPhone || phoneNumber === expectedPhone), phoneNumber, expectedPhone: expectedPhone || null, accountMatches: !expectedPhone || phoneNumber === expectedPhone, qrRequired: state === 'QR_REQUIRED', qrVersion, lastError };
}
async function loadPersistentState() {
  await fs.mkdir(dataPath, { recursive: true, mode: 0o700 });
  await fs.chmod(dataPath, 0o700);
  try {
    const saved = JSON.parse(await fs.readFile(stateFile, 'utf8'));
    for (const [key, value] of Array.isArray(saved.acceptedMessages) ? saved.acceptedMessages : []) if (typeof key === 'string' && value?.messageId) acceptedMessages.set(key, value);
    for (const [key, value] of Array.isArray(saved.messageAcknowledgements) ? saved.messageAcknowledgements : []) if (typeof key === 'string' && Number.isFinite(Number(value?.ack))) messageAcknowledgements.set(key, value);
  } catch (error) {
    if (error?.code !== 'ENOENT') { lastError = 'WhatsApp persistent state could not be read; request deduplication may reset.'; console.error('[whatsapp-service] state file could not be read'); }
  }
}
let persistQueue = Promise.resolve();
function persistState() {
  persistQueue = persistQueue.catch(() => undefined).then(async () => {
    const temporary = stateFile + '.tmp';
    await fs.writeFile(temporary, JSON.stringify({ acceptedMessages: [...acceptedMessages.entries()].slice(-10000), messageAcknowledgements: [...messageAcknowledgements.entries()].slice(-10000) }), { encoding: 'utf8', mode: 0o600 });
    await fs.rename(temporary, stateFile);
    await fs.chmod(stateFile, 0o600);
  });
  return persistQueue;
}
function userPhone(user) {
  const id = String(user?.id ?? '').split(':')[0].split('@')[0];
  return /^\d+$/.test(id) ? id : null;
}
async function connect() {
  if (state === 'CONNECTED' || connectPromise) return statusPayload();
  state = 'INITIALIZING'; qrDataUrl = null; lastError = null;
  connectPromise = (async () => {
    await fs.mkdir(authPath, { recursive: true, mode: 0o700 });
    await fs.chmod(authPath, 0o700);
    const { state: authState, saveCreds } = await useMultiFileAuthState(authPath);
    const nextSock = makeWASocket({ auth: authState, printQRInTerminal: false, markOnlineOnConnect: false, syncFullHistory: false, shouldIgnoreJid: jid => jid === 'status@broadcast' });
    sock = nextSock;
    nextSock.ev.on('creds.update', saveCreds);
    nextSock.ev.on('connection.update', async update => {
      if (sock !== nextSock) return;
      if (update.qr) {
        state = 'QR_REQUIRED'; const version = ++qrVersion;
        try { qrDataUrl = await QRCode.toDataURL(update.qr, { errorCorrectionLevel: 'M', margin: 2, width: 320 }); }
        catch { lastError = 'Could not render the WhatsApp pairing QR.'; }
        if (version !== qrVersion || sock !== nextSock) qrDataUrl = null;
      }
      if (update.connection === 'open') {
        phoneNumber = userPhone(nextSock.user); qrDataUrl = null;
        if (expectedPhone && phoneNumber !== expectedPhone) {
          state = 'ACCOUNT_MISMATCH'; lastError = 'The linked WhatsApp account does not match WHATSAPP_EXPECTED_PHONE.';
          console.error('[whatsapp-service] linked account does not match configured sender');
        } else { state = 'CONNECTED'; lastError = null; console.info('[whatsapp-service] session connected'); }
      }
      if (update.connection === 'close') {
        const statusCode = update.lastDisconnect?.error?.output?.statusCode;
        state = statusCode === DisconnectReason.loggedOut ? 'LOGGED_OUT' : 'DISCONNECTED';
        qrDataUrl = null; phoneNumber = null; sock = null;
        lastError = statusCode === DisconnectReason.loggedOut ? 'WhatsApp session logged out. Pair again.' : 'WhatsApp connection closed; start the session to reconnect.';
        if (statusCode !== DisconnectReason.loggedOut) console.warn('[whatsapp-service] connection closed; reconnect through the session endpoint');
      }
    });
    nextSock.ev.on('messages.update', updates => {
      for (const item of updates) {
        const id = item.key?.id;
        const ack = Number(item.update?.status);
        if (id && Number.isFinite(ack)) {
          messageAcknowledgements.set(id, { ack, updatedAt: new Date().toISOString() });
          while (messageAcknowledgements.size > 10000) messageAcknowledgements.delete(messageAcknowledgements.keys().next().value);
        }
      }
      void persistState().catch(() => { lastError = 'WhatsApp message status could not be persisted.'; });
    });
  })().catch(error => {
    state = 'AUTH_FAILURE'; lastError = error instanceof Error ? error.message.slice(0, 300) : 'WhatsApp initialization failed.';
    console.error('[whatsapp-service] initialization failed:', lastError);
  }).finally(() => { connectPromise = null; });
  await connectPromise;
  return statusPayload();
}
app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'speed-credit-whatsapp', provider: 'baileys' }));
app.get('/status', (_req, res) => res.json({ status: 'success', data: statusPayload() }));
app.get('/qr', (_req, res) => state !== 'QR_REQUIRED' || !qrDataUrl ? res.status(409).json({ status: 'error', message: 'A WhatsApp QR code is not ready yet.' }) : res.json({ status: 'success', data: { qrDataUrl, version: qrVersion } }));
app.post('/connect', async (_req, res) => res.json({ status: 'success', data: await connect() }));
app.post('/disconnect', async (_req, res) => {
  const current = sock; sock = null; state = 'DISCONNECTED'; qrDataUrl = null; phoneNumber = null; lastError = null;
  if (current) await current.logout().catch(() => current.end(new Error('Disconnected by administrator')));
  await fs.rm(authPath, { recursive: true, force: true });
  res.json({ status: 'success', data: statusPayload() });
});
app.post('/send-message', messageLimiter, async (req, res) => {
  const parsed = req.body ?? {}, phone = typeof parsed.to === 'string' ? parsed.to.trim().replace(/\D/g, '') : '', message = typeof parsed.message === 'string' ? parsed.message.trim() : '', requestId = typeof parsed.requestId === 'string' ? parsed.requestId.slice(0, 100) : '';
  if (!/^[1-9]\d{7,14}$/.test(phone)) return res.status(400).json({ status: 'error', message: 'Enter a valid international phone number, including country code.' });
  if (!message || message.length > 4000) return res.status(400).json({ status: 'error', message: 'Message must contain 1 to 4000 characters.' });
  if (!sock || state !== 'CONNECTED') return res.status(503).json({ status: 'error', message: 'WhatsApp is not connected.' });
  if (requestId && acceptedMessages.has(requestId)) return res.json({ status: 'success', data: acceptedMessages.get(requestId) });
  try {
    const matches = await sock.onWhatsApp(phone);
    if (!matches?.some(item => item.exists)) return res.status(400).json({ status: 'error', message: 'This phone number is not registered on WhatsApp.' });
    const sent = await sock.sendMessage(`${phone}@s.whatsapp.net`, { text: message });
    const result = { accepted: true, messageId: sent.key.id, state: 'SENT' };
    if (requestId) {
      acceptedMessages.set(requestId, result);
      while (acceptedMessages.size > 10000) acceptedMessages.delete(acceptedMessages.keys().next().value);
      try { await persistState(); } catch { lastError = 'WhatsApp accepted a message but its deduplication record could not be persisted.'; console.error('[whatsapp-service] accepted-message state write failed'); }
    }
    res.json({ status: 'success', data: result });
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'WhatsApp send failed.';
    res.status(502).json({ status: 'error', message: detail.slice(0, 300), outcome: 'UNKNOWN' });
  }
});
app.get('/message-status/:id', (req, res) => {
  const value = messageAcknowledgements.get(req.params.id);
  if (!value) return res.json({ status: 'success', data: { state: 'SENT', acknowledgement: null } });
  const state = value.ack >= 4 ? 'READ' : value.ack >= 3 ? 'DELIVERED' : value.ack >= 2 ? 'SENT' : 'QUEUED';
  res.json({ status: 'success', data: { state, acknowledgement: value.ack, updatedAt: value.updatedAt } });
});
await loadPersistentState();
const server = app.listen(port, '0.0.0.0', () => {
  if (!serviceSecret) console.error('[whatsapp-service] WHATSAPP_SERVICE_SECRET is missing; protected routes are disabled.');
  console.info(`[whatsapp-service] Baileys service listening on :${port}`);
  void fs.access(path.join(authPath, 'creds.json')).then(() => connect()).catch(() => undefined);
});
async function shutdown() {
  server.close(); await persistState().catch(() => undefined);
  if (sock) sock.end(new Error('Service shutting down'));
  process.exit(0);
}
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
