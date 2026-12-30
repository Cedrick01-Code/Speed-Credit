CREATE TABLE IF NOT EXISTS PushSubscription (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  expirationTime INTEGER,
  userAgent TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  FOREIGN KEY (userId) REFERENCES User(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS PushSubscription_userId_idx ON PushSubscription(userId);
CREATE INDEX IF NOT EXISTS PushSubscription_endpoint_idx ON PushSubscription(endpoint);
