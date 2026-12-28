import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import { prisma } from '../prisma.js'
import { config } from '../config.js'
import { send, type Channel } from './messaging.js'
import { ApiError } from '../http.js'

export type CodePurpose = 'SIGNUP_VERIFICATION' | 'PASSWORD_RECOVERY' | 'ADMIN_MFA' | 'LOGIN_MFA' | 'CONTACT_CHANGE'

function sixDigits(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0')
}

/**
 * Issues a single-use, expiring code. The plaintext never touches the database -
 * only a bcrypt hash is stored, and the previous unconsumed code for the same
 * (target, purpose) is replaced.
 */
export async function issueCode(args: {
  userId?: string
  target: string
  purpose: CodePurpose
  channel: Channel
  label?: string
}) {
  const code = sixDigits()
  const expiresAt = new Date(Date.now() + config.verificationCodeTtlMs)

  // (target, purpose) is unique, so the previous code for this purpose is
  // dropped outright - consumed or not, only the newest code is ever valid.
  await prisma.verificationCode.deleteMany({
    where: { target: args.target, purpose: args.purpose },
  })

  await prisma.verificationCode.create({
    data: {
      userId: args.userId,
      target: args.target,
      codeHash: bcrypt.hashSync(code, 10),
      purpose: args.purpose,
      expiresAt,
    },
  })

  const body = `Your Speed Credit ${args.label ?? 'verification'} code is ${code}. It expires in ${Math.round(config.verificationCodeTtlMs / 60000)} minutes.`
  const result = await send(args.channel, { to: args.target, subject: 'Speed Credit verification code', body })

  return { delivered: result.ok, provider: result.provider, expiresAt }
}

export async function consumeCode(args: { target: string; purpose: CodePurpose; code: string }) {
  const record = await prisma.verificationCode.findUnique({
    where: { target_purpose: { target: args.target, purpose: args.purpose } },
  })

  if (!record) throw new ApiError(400, 'Code not found. Request a new one.')
  if (record.consumedAt) throw new ApiError(400, 'Code already used.')
  if (record.expiresAt < new Date()) throw new ApiError(400, 'Code expired. Request a new one.')
  if (record.attempts >= record.maxAttempts) {
    await prisma.verificationCode.delete({ where: { id: record.id } })
    throw new ApiError(429, 'Too many attempts. Request a new code.')
  }

  const matches = bcrypt.compareSync(args.code, record.codeHash)
  if (!matches) {
    await prisma.verificationCode.update({
      where: { id: record.id },
      data: { attempts: { increment: 1 } },
    })
    await prisma.securityEvent.create({
      data: {
        userId: record.userId,
        eventType: 'CODE_VERIFY_FAILED',
        severity: 'MEDIUM',
        resource: 'VerificationCode',
        resourceId: record.target,
        metadata: { purpose: args.purpose, attempts: record.attempts + 1 },
      },
    })
    throw new ApiError(400, 'Incorrect code.')
  }

  await prisma.verificationCode.update({
    where: { id: record.id },
    data: { consumedAt: new Date() },
  })
  return record
}
