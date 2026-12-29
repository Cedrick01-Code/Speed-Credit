-- Add composite indexes for high-volume payment, overdue, inbox and delivery queries.
CREATE INDEX IF NOT EXISTS PaymentSubmission_scheduleId_status_createdAt_idx
  ON PaymentSubmission(scheduleId, status, createdAt);
CREATE INDEX IF NOT EXISTS LoanSchedule_status_dueDate_idx
  ON LoanSchedule(status, dueDate);
CREATE INDEX IF NOT EXISTS ClientMessage_read_createdAt_idx
  ON ClientMessage(read, createdAt);
CREATE INDEX IF NOT EXISTS NotificationDelivery_whatsapp_status_sentAt_idx
  ON NotificationDelivery(channel, provider, status, sentAt);
