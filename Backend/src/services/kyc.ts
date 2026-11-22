import { config } from '../config.js'
import crypto from 'node:crypto'

export type KycInput = {
  fullName: string
  nationalId: string
  phone?: string | null
  email?: string | null
  registered: { fullName?: string | null; phone?: string | null; email?: string | null }
}

export type KycResult = {
  verified: boolean
  provider: string
  reference: string
  message: string
}

function normalizeName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

function digitsOnly(value?: string | null): string {
  return (value ?? '').replace(/\D/g, '')
}

/**
 * The identity check the spec asks for: the name/ID on the application must
 * match the identity the account was opened with. A real provider (Smile ID)
 * additionally confirms the number exists against the national registry.
 */
export function localIdentityMatch(input: KycInput): { ok: boolean; reason: string } {
  const registeredName = normalizeName(input.registered.fullName ?? '')
  const appliedName = normalizeName(input.fullName)

  if (!registeredName) return { ok: false, reason: 'No name on the registered account to verify against.' }
  if (registeredName !== appliedName) {
    return { ok: false, reason: `Name on the application does not match the registered account.` }
  }

  const contactMatches =
    (input.phone && digitsOnly(input.registered.phone) && digitsOnly(input.phone).endsWith(digitsOnly(input.registered.phone).slice(-8))) ||
    (input.email && input.registered.email?.toLowerCase() === input.email.toLowerCase())

  if (!contactMatches) {
    return { ok: false, reason: 'Contact details do not match the registered account.' }
  }

  if (digitsOnly(input.nationalId).length < 7) {
    return { ok: false, reason: 'National ID is not a valid length.' }
  }

  return { ok: true, reason: 'Applicant identity matches the registered account.' }
}

async function smileId(input: KycInput): Promise<KycResult> {
  const endpoint = process.env.KYC_API_URL
  const key = config.keys.kyc
  const reference = `SMILE-${crypto.randomUUID()}`

  if (!endpoint || !key) {
    return {
      verified: false,
      provider: 'smileid',
      reference,
      message: 'KYC provider is set to smileid but KYC_API_URL/KYC_API_KEY are not configured.',
    }
  }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        country: process.env.KYC_COUNTRY ?? 'RW',
        id_number: input.nationalId,
        full_name: input.fullName,
      }),
    })
    const payload = (await response.json().catch(() => ({}))) as { success?: boolean; message?: string; entry_id?: string }
    return {
      verified: Boolean(payload.success) && response.ok,
      provider: 'smileid',
      reference: payload.entry_id ?? reference,
      message: payload.message ?? (response.ok ? 'Provider returned a decision.' : `Provider responded ${response.status}.`),
    }
  } catch (error) {
    return {
      verified: false,
      provider: 'smileid',
      reference,
      message: error instanceof Error ? error.message : 'KYC provider unreachable.',
    }
  }
}

export async function runKyc(input: KycInput): Promise<KycResult> {
  const local = localIdentityMatch(input)

  if (config.providers.kyc === 'mock') {
    return {
      verified: local.ok,
      provider: 'mock',
      reference: `MOCK-${crypto.randomUUID()}`,
      message: local.reason,
    }
  }

  if (!local.ok) {
    // Never spend a paid provider call on an applicant who failed the local check.
    return { verified: false, provider: config.providers.kyc, reference: 'LOCAL-MISMATCH', message: local.reason }
  }

  const providerResult = await smileId(input)
  return { ...providerResult, message: providerResult.verified ? local.reason : providerResult.message }
}
