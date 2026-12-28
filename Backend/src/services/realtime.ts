import type { Response } from 'express'

type RealtimeTopic = 'business' | 'notifications' | 'security' | 'support'
type Subscriber = { response: Response; close: () => void }

const subscribers = new Set<Subscriber>()

/** Broadcast data invalidations only; clients reload through their own authorized API routes. */
export function publishRealtime(topic: RealtimeTopic): void {
  const payload = `event: invalidate\ndata: ${JSON.stringify({ topic, at: new Date().toISOString() })}\n\n`
  for (const subscriber of subscribers) {
    if (subscriber.response.destroyed || subscriber.response.writableEnded) {
      subscriber.close()
      continue
    }
    subscriber.response.write(payload)
  }
}

export function subscribeRealtime(response: Response): () => void {
  const subscriber: Subscriber = { response, close: () => subscribers.delete(subscriber) }
  subscribers.add(subscriber)
  return subscriber.close
}
