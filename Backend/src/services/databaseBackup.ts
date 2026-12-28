import crypto from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '../prisma.js'
import { ApiError } from '../http.js'

const BACKUP_FORMAT = 'speed-credit-database-backup'
const BACKUP_VERSION = 1
const TRANSIENT_MODELS = new Set(['VerificationCode'])
const models = Prisma.dmmf.datamodel.models

function modelSignature(): string {
  const shape = models.map((model) => [
    model.name,
    model.fields
      .filter((field) => field.kind !== 'object')
      .map((field) => [field.name, field.type, field.kind, field.isList, field.isRequired]),
  ])
  return crypto.createHash('sha256').update(JSON.stringify(shape)).digest('hex')
}

function delegateName(modelName: string): string {
  return modelName[0].toLowerCase() + modelName.slice(1)
}

function bigintJson(_key: string, value: unknown): unknown {
  return typeof value === 'bigint' ? value.toString() : value
}

/** Snapshot every Prisma collection as a downloadable, schema-tagged JSON file. */
export async function createDatabaseBackup(): Promise<{ filename: string; body: string }> {
  const data: Record<string, unknown[]> = {}
  for (const model of models) {
    if (TRANSIENT_MODELS.has(model.name)) {
      data[model.name] = []
      continue
    }
    const delegate = (prisma as any)[delegateName(model.name)]
    data[model.name] = await delegate.findMany()
  }

  const createdAt = new Date()
  const snapshot = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    schemaSignature: modelSignature(),
    createdAt: createdAt.toISOString(),
    data,
    notes: [
      'Database records only; local evidence file bytes and environment secrets are not included.',
      'One-time verification codes are intentionally omitted.',
    ],
  }
  const date = createdAt.toISOString().replace(/[:.]/g, '-').replace(/Z$/, 'Z')
  return {
    filename: `speed-credit-backup-${date}.json`,
    body: JSON.stringify(snapshot, bigintJson),
  }
}

function restoreFieldValue(type: string, value: any): any {
  if (value === null || value === undefined) return value
  if (Array.isArray(value)) return value.map((item) => restoreFieldValue(type, item))
  if (type === 'BigInt') {
    try {
      return BigInt(value)
    } catch {
      throw new ApiError(400, 'Backup contains an invalid integer amount.')
    }
  }
  if (type === 'DateTime') {
    const date = new Date(value)
    if (!Number.isFinite(date.getTime())) throw new ApiError(400, 'Backup contains an invalid date.')
    return date
  }
  if (type === 'Bytes' && value?.type === 'Buffer' && Array.isArray(value.data)) {
    return Buffer.from(value.data)
  }
  if (type === 'Bytes' && typeof value === 'string') return Buffer.from(value, 'base64')
  return value
}

function normalizeRecord(model: (typeof models)[number], raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ApiError(400, `Backup contains an invalid ${model.name} record.`)
  }
  const fields = new Map(model.fields.filter((field) => field.kind !== 'object').map((field) => [field.name, field]))
  const output: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(raw)) {
    const field = fields.get(key)
    if (!field) throw new ApiError(400, `Backup has an unsupported field in ${model.name}.`)
    output[key] = restoreFieldValue(field.type, value)
  }
  return output
}

/**
 * Replaces application collections atomically. It requires the current operator
 * to remain an active security admin in the uploaded snapshot, revokes restored
 * sessions and discards transient verification codes.
 */
export async function restoreDatabaseBackup(
  content: Buffer,
  actor: { id: string; email?: string | null },
): Promise<{ importedCounts: Record<string, number>; sessionsRevoked: number; codesDiscarded: number }> {
  let snapshot: any
  try {
    snapshot = JSON.parse(content.toString('utf8'))
  } catch {
    throw new ApiError(400, 'The uploaded file is not valid JSON.')
  }
  if (
    !snapshot || snapshot.format !== BACKUP_FORMAT || snapshot.version !== BACKUP_VERSION ||
    snapshot.schemaSignature !== modelSignature() || !snapshot.data || typeof snapshot.data !== 'object'
  ) {
    throw new ApiError(400, 'This backup is invalid or does not match the current database schema.')
  }

  const expectedNames = new Set(models.map((model) => model.name))
  const incomingNames = Object.keys(snapshot.data)
  if (incomingNames.length !== expectedNames.size || incomingNames.some((name) => !expectedNames.has(name))) {
    throw new ApiError(400, 'Backup is missing database collections or contains unknown collections.')
  }
  for (const model of models) {
    if (!Array.isArray(snapshot.data[model.name])) {
      throw new ApiError(400, `Backup collection ${model.name} is invalid.`)
    }
  }

  const userRows = snapshot.data.User as Array<Record<string, unknown>>
  const activeSecurityAdmins = userRows.filter((user) => user.role === 'SECURITY_ADMIN' && user.status === 'ACTIVE')
  if (!activeSecurityAdmins.some((user) => user.id === actor.id)) {
    throw new ApiError(400, 'Backup must contain your current account as an active security admin.')
  }
  if (activeSecurityAdmins.length === 0) {
    throw new ApiError(400, 'Backup must contain at least one active security admin.')
  }

  const importedCounts: Record<string, number> = {}
  const prepared: Record<string, Record<string, unknown>[]> = {}
  let sessionsRevoked = 0
  const codesDiscarded = (snapshot.data.VerificationCode as unknown[]).length
  const restoreTime = new Date()

  for (const model of models) {
    if (TRANSIENT_MODELS.has(model.name)) {
      prepared[model.name] = []
      importedCounts[model.name] = 0
      continue
    }
    const records = (snapshot.data[model.name] as unknown[]).map((record) => normalizeRecord(model, record))
    if (model.name === 'Session') {
      sessionsRevoked = records.length
      for (const session of records) {
        session.revokedAt = restoreTime
        session.revokeReason = 'BACKUP_RESTORE'
      }
    }
    prepared[model.name] = records
    importedCounts[model.name] = records.length
  }

  const totalRecords = Object.values(importedCounts).reduce((total, count) => total + count, 0)
  if (totalRecords === 0) throw new ApiError(400, 'Cannot restore an empty backup.')

  try {
    await prisma.$transaction(async (tx) => {
      const delegates = tx as unknown as Record<string, {
        deleteMany: (args: { where: Record<string, never> }) => Promise<unknown>
        createMany: (args: { data: Record<string, unknown>[] }) => Promise<unknown>
      }>
      for (const model of [...models].reverse()) {
        await delegates[delegateName(model.name)].deleteMany({ where: {} })
      }
      for (const model of models) {
        const records = prepared[model.name]
        if (records.length) {
          await delegates[delegateName(model.name)].createMany({ data: records })
        }
      }
      await tx.auditLog.create({
        data: {
          userId: actor.id,
          actorId: actor.id,
          actorEmail: actor.email ?? null,
          actorRole: 'SECURITY_ADMIN',
          action: 'DATABASE_BACKUP_RESTORED',
          category: 'SECURITY',
          severity: 'CRITICAL',
          outcome: 'SUCCESS',
          entityType: 'DatabaseBackup',
          metadata: {
            backupCreatedAt: snapshot.createdAt,
            importedCounts,
            sessionsRevoked,
            verificationCodesDiscarded: codesDiscarded,
          },
        },
      })
    }, { maxWait: 10_000, timeout: 120_000 })
  } catch (error) {
    if (error instanceof ApiError) throw error
    console.error('[database-backup] restore rolled back:', error)
    throw new ApiError(400, 'Backup restore failed validation; the database was not changed.')
  }

  return { importedCounts, sessionsRevoked, codesDiscarded }
}
