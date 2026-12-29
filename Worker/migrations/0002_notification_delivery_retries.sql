-- Notification delivery retries and provider status timestamps.
ALTER TABLE NotificationDelivery ADD COLUMN nextAttemptAt TEXT;
ALTER TABLE NotificationDelivery ADD COLUMN lastAttemptAt TEXT;
ALTER TABLE NotificationDelivery ADD COLUMN deliveredAt TEXT;
ALTER TABLE NotificationDelivery ADD COLUMN readAt TEXT;
CREATE INDEX IF NOT EXISTS NotificationDelivery_retry_idx ON NotificationDelivery(status,nextAttemptAt,createdAt);
