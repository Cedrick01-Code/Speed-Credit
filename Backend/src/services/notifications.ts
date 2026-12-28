import { prisma } from '../prisma.js'
import type { Role } from '@prisma/client'
import { send, type Channel } from './messaging.js'

type NotifyInput = {
  userId: string
  title: string
  message: string
  type?: string
  loanId?: string
  entityType?: string
  entityId?: string
  /** Also push out over email/whatsapp; defaults to in-app only. */
  push?: boolean
}

/**
 * Creates the in-app notification, then records one delivery row per channel so
 * the admin can see exactly what left the system and what failed.
 */
export async function notify(input: NotifyInput) {
  const notification = await prisma.notification.create({
    data: {
      userId: input.userId,
      title: input.title,
      message: input.message,
      type: input.type ?? 'INFO',
      loanId: input.loanId,
      entityType: input.entityType,
      entityId: input.entityId,
    },
  })

  if (!input.push) return notification

  const user = await prisma.user.findUnique({ where: { id: input.userId } })
  if (!user) return notification

  const targets: Array<{ channel: Channel; to: string; name: 'EMAIL' | 'SMS' | 'WHATSAPP' }> = []
  if (user.email) targets.push({ channel: 'EMAIL', to: user.email, name: 'EMAIL' })
  if (user.phone) targets.push({ channel: 'WHATSAPP', to: user.phone, name: 'WHATSAPP' })

  for (const target of targets) {
    const result = await send(target.channel, {
      to: target.to,
      subject: input.title,
      body: input.message,
      requestId: `${notification.id}:${target.name}`,
    })
    await prisma.notificationDelivery.create({
      data: {
        notificationId: notification.id,
        channel: target.channel,
        target: target.to,
        provider: result.provider,
        status: result.ok ? 'SENT' : result.skipped ? 'SKIPPED' : 'FAILED',
        attempts: 1,
        error: result.error,
        providerRef: result.reference,
        sentAt: result.ok ? new Date() : null,
      },
    })
  }

  return notification
}

export async function notifyAllAdmins(roles: Role[], input: Omit<NotifyInput, 'userId'>) {
  const admins = await prisma.user.findMany({ where: { role: { in: roles }, status: 'ACTIVE' } })
  return Promise.all(admins.map((admin) => notify({ userId: admin.id, ...input })))
}
