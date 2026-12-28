import { config } from '../config.js'
import { sendViaWhatsAppService } from './whatsappBridge.js'

export type Channel = 'EMAIL' | 'SMS' | 'WHATSAPP'
export type SendResult = {
  ok: boolean
  provider: string
  reference?: string
  error?: string
  skipped?: boolean
}

type SendArgs = { to: string; subject?: string; body: string; requestId?: string }

/**
 * `log` drivers record the payload without leaving the process, which keeps the
 * full notification workflow testable before real provider accounts exist.
 * Switching EMAIL_PROVIDER / SMS_PROVIDER to `http` routes those calls to
 * their gateways. WhatsApp uses the isolated linked-device service.
 */
async function httpSend(name: string, key: string, args: SendArgs): Promise<SendResult> {
  const endpoint = process.env[`${name}_API_URL`]
  if (!key || !endpoint) {
    return { ok: false, provider: `${name}:http`, error: `${name} provider configured for http but ${name}_API_URL/${name}_API_KEY is unset`, skipped: true }
  }
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify(args),
    })
    if (!response.ok) {
      return { ok: false, provider: `${name}:http`, error: `${name} gateway responded ${response.status}` }
    }
    const payload = (await response.json().catch(() => ({}))) as { id?: string }
    return { ok: true, provider: `${name}:http`, reference: payload.id }
  } catch (error) {
    return { ok: false, provider: `${name}:http`, error: error instanceof Error ? error.message : 'delivery failed' }
  }
}

function logSend(name: string, channel: Channel, args: SendArgs): SendResult {
  console.log(`[notify:${channel}] -> ${args.to} | ${args.subject ?? ''} | ${args.body}`)
  return { ok: true, provider: `${name}:log`, reference: `log-${Date.now()}` }
}

async function dispatch(channel: Channel, args: SendArgs): Promise<SendResult> {
  const kind = channel.toLowerCase() as 'email' | 'sms' | 'whatsapp'
  const driver = config.providers[kind]
  const key = config.keys[kind]

  if (channel === 'WHATSAPP' && ['whatsapp-web', 'web-session'].includes(driver)) return sendViaWhatsAppService(args.to, args.body, args.requestId)

  if (driver === 'http' || driver === 'twilio' || driver === 'sendgrid') {
    return httpSend(kind, key, args)
  }
  if (driver === 'none' || driver === 'off') {
    return { ok: false, provider: `${kind}:off`, skipped: true }
  }
  return logSend(kind, channel, args)
}

export async function send(channel: Channel, args: SendArgs): Promise<SendResult> {
  // Do not retry WhatsApp sends here: a timeout can happen after WhatsApp accepted
  // the message, and a blind retry would send a duplicate. The service deduplicates
  // explicit request IDs within its lifetime.
  if (channel === 'WHATSAPP' && ['whatsapp-web', 'web-session'].includes(config.providers.whatsapp)) return dispatch(channel, args)
  // Retry once for transient gateway failures.
  let attempt = 0
  let result: SendResult = { ok: false, provider: 'unknown' }
  while (attempt < 2) {
    attempt += 1
    result = await dispatch(channel, args)
    if (result.ok || result.skipped) break
  }
  return { ...result }
}

export function channelsFor(contact: { email?: string | null; phone?: string | null }): Array<{ channel: Channel; to: string }> {
  const out: Array<{ channel: Channel; to: string }> = []
  if (contact.email) out.push({ channel: 'EMAIL', to: contact.email })
  if (contact.phone) out.push({ channel: 'WHATSAPP', to: contact.phone })
  return out
}
