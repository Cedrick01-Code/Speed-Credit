import { ApiError } from '../http.js'
import { config } from '../config.js'

type BridgeOptions = { method?: 'GET' | 'POST'; body?: unknown }

export async function whatsappServiceRequest(path: string, options: BridgeOptions = {}): Promise<any> {
  const baseUrl = process.env.WHATSAPP_SERVICE_URL ?? 'http://127.0.0.1:3001'
  const secret = config.keys.whatsapp
  if (!secret) throw new ApiError(503, 'WhatsApp service authentication is not configured in the backend environment.')
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}${path}`, {
      method: options.method ?? 'GET',
      headers: { authorization: `Bearer ${secret}`, ...(options.body ? { 'content-type': 'application/json' } : {}) },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(12_000),
    })
    const payload = await response.json().catch(() => ({})) as { data?: unknown; message?: string }
    if (!response.ok) throw new ApiError(response.status === 401 ? 502 : response.status, payload.message ?? `WhatsApp service responded ${response.status}.`)
    return payload.data ?? payload
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(503, 'WhatsApp service is unavailable. Start the separate WhatsApp service and try again.')
  }
}

export async function sendViaWhatsAppService(to: string, body: string, requestId?: string) {
  try {
    const result = await whatsappServiceRequest('/send-message', { method: 'POST', body: { to, message: body, requestId } })
    return { ok: true, provider: 'whatsapp-web-service', reference: result.messageId as string | undefined }
  } catch (error) {
    return { ok: false, provider: 'whatsapp-web-service', error: error instanceof Error ? error.message : 'WhatsApp service send failed.' }
  }
}
