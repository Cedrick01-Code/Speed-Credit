import { isIP } from 'node:net'
import { prisma } from '../prisma.js'
import type { Role } from '@prisma/client'
import type { SecurityContext } from '../http.js'
import { ApiError } from '../http.js'
import { ALLOWED_PAYMENT_EVIDENCE_MIME_TYPES } from './fileValidation.js'

const CACHE_MS = 15_000
let cachedPolicyAt = 0
let cachedRulesAt = 0
let cachedPolicy: Awaited<ReturnType<typeof loadPolicy>> | null = null
let cachedRules: Awaited<ReturnType<typeof loadRules>> | null = null

async function loadPolicy() {
  const policy = await prisma.securityPolicy.upsert({
    where: { id: 'GLOBAL_POLICY' },
    update: {},
    create: { id: 'GLOBAL_POLICY', allowedUploadMimeTypes: [...ALLOWED_PAYMENT_EVIDENCE_MIME_TYPES] },
  })
  const previousDefaults = ['application/pdf', 'image/jpeg', 'image/png']
  const currentTypes = policy.allowedUploadMimeTypes ?? []
  // Extend only the untouched legacy default. Preserve any administrator-customized allowlist.
  if (currentTypes.length === previousDefaults.length && previousDefaults.every((type) => currentTypes.includes(type))) {
    return prisma.securityPolicy.update({
      where: { id: 'GLOBAL_POLICY' },
      data: { allowedUploadMimeTypes: [...ALLOWED_PAYMENT_EVIDENCE_MIME_TYPES] },
    })
  }
  return policy
}

async function loadRules() {
  return prisma.ipAccessRule.findMany({
    where: { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
  })
}

export async function getSecurityPolicy() {
  if (!cachedPolicy || Date.now() - cachedPolicyAt > CACHE_MS) {
    cachedPolicy = await loadPolicy()
    cachedPolicyAt = Date.now()
  }
  return cachedPolicy
}

export async function assertPasswordPolicy(password: string): Promise<void> {
  const policy = await getSecurityPolicy()
  if (password.length < policy.passwordMinLength) {
    throw new ApiError(400, `Password must be at least ${policy.passwordMinLength} characters.`)
  }
  if (policy.passwordRequireSpecialChar && !/[^A-Za-z0-9]/.test(password)) {
    throw new ApiError(400, 'Password must include a special character.')
  }
}

export async function getIpRules() {
  if (!cachedRules || Date.now() - cachedRulesAt > CACHE_MS) {
    cachedRules = await loadRules()
    cachedRulesAt = Date.now()
  }
  return cachedRules
}

export function invalidateSecurityPolicyCache(): void {
  cachedPolicyAt = 0
  cachedRulesAt = 0
  cachedPolicy = null
  cachedRules = null
}

function ipAsBigInt(value: string): { bits: number; value: bigint } | null {
  const ip = value.replace(/^::ffff:/i, '').split('%')[0]
  const family = isIP(ip)
  if (family === 4) {
    const pieces = ip.split('.').map(Number)
    return { bits: 32, value: pieces.reduce((acc, part) => (acc << 8n) | BigInt(part), 0n) }
  }
  if (family !== 6) return null

  let parts = ip.toLowerCase().split('::')
  const left = parts[0] ? parts[0].split(':') : []
  const right = parts[1] ? parts[1].split(':') : []
  const expanded = parts.length === 2
    ? [...left, ...Array(8 - left.length - right.length).fill('0'), ...right]
    : left
  if (expanded.length !== 8) return null
  return {
    bits: 128,
    value: expanded.reduce((acc, part) => (acc << 16n) | BigInt(`0x${part || '0'}`), 0n),
  }
}

export function ipMatchesRule(ipAddress: string, ipOrCidr: string): boolean {
  const [network, prefixText] = ipOrCidr.split('/')
  const ip = ipAsBigInt(ipAddress)
  const base = ipAsBigInt(network)
  if (!ip || !base || ip.bits !== base.bits) return false
  if (prefixText === undefined) return ip.value === base.value

  const prefix = Number(prefixText)
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > ip.bits) return false
  const shift = BigInt(ip.bits - prefix)
  return (ip.value >> shift) === (base.value >> shift)
}

export async function isGlobalIpBlocked(ipAddress: string): Promise<string | null> {
  const rules = await getIpRules()
  const rule = rules.find((item) =>
    item.type === 'BLOCK' && item.appliesTo.length === 0 && ipMatchesRule(ipAddress, item.ipOrCidr),
  )
  return rule?.reason ?? null
}

export async function enforceRoleIpPolicy(
  role: string,
  context: SecurityContext | undefined,
): Promise<string | null> {
  if (!context) return null
  const rules = await getIpRules()
  const applies = (rule: (typeof rules)[number]) => rule.appliesTo.length === 0 || rule.appliesTo.includes(role as Role)
  const blocked = rules.find((rule) =>
    rule.type === 'BLOCK' && applies(rule) && ipMatchesRule(context.ipAddress, rule.ipOrCidr),
  )
  if (blocked) return blocked.reason

  if (role === 'LOAN_ADMIN' || role === 'SECURITY_ADMIN') {
    const policy = await getSecurityPolicy()
    if (policy.allowedCountries.length && (!context.country || !policy.allowedCountries.includes(context.country))) {
      return 'This country is not allowed for admin access.'
    }
    if (policy.enforceAdminIpAllowlist) {
      const allowed = rules.some((rule) =>
        rule.type === 'ALLOW' && applies(rule) && ipMatchesRule(context.ipAddress, rule.ipOrCidr),
      )
      if (!allowed) return 'This IP address is not on the admin allowlist.'
    }
  }
  return null
}
