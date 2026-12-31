CREATE TABLE IF NOT EXISTS PublicReport (
  token TEXT PRIMARY KEY,
  dataset TEXT NOT NULL,
  payloadJson TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  expiresAt TEXT NOT NULL,
  createdBy TEXT NOT NULL REFERENCES User(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_PublicReport_expiresAt ON PublicReport(expiresAt);
