import { PrismaClient } from '@prisma/client'
import { publishRealtime } from './services/realtime.js'

export const prisma = new PrismaClient()

// Publish lightweight invalidations after successful writes. Sensitive records
// are never placed on the event stream; each browser reloads via its own API.
prisma.$use(async (params, next) => {
  const result = await next(params)
  const model = params.model
  if (!model || !['create', 'update', 'upsert', 'delete', 'createMany', 'updateMany', 'deleteMany'].includes(params.action)) {
    return result
  }

  const topics = new Set<'business' | 'notifications' | 'security' | 'support'>()
  if (['LoanApplication', 'Loan', 'LoanSchedule', 'PaymentSubmission', 'LoanTransaction', 'User'].includes(model)) topics.add('business')
  if (model === 'Notification') topics.add('notifications')
  if (model === 'ClientMessage' || model === 'ClientMessageReply') topics.add('support')
  if (['SecurityEvent', 'AuditLog', 'SecurityPolicy', 'IpAccessRule', 'PasswordChangeRequest'].includes(model)) topics.add('security')
  if (model === 'Session' && params.action !== 'update' && params.action !== 'upsert') {
    topics.add('security')
  }
  if (model === 'Session' && params.action === 'update' && params.args?.data &&
      ('revokedAt' in params.args.data || 'revokeReason' in params.args.data)) {
    topics.add('security')
  }
  // Transaction middleware runs before the outer commit. Delay its signal so
  // browsers fetch the committed state instead of racing the transaction.
  for (const topic of topics) {
    if (params.runInTransaction) setTimeout(() => publishRealtime(topic), 500)
    else publishRealtime(topic)
  }
  return result
})
