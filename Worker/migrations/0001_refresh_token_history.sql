CREATE TABLE IF NOT EXISTS RefreshToken (
  id TEXT PRIMARY KEY,
  sessionId TEXT NOT NULL,
  tokenHash TEXT NOT NULL UNIQUE,
  createdAt TEXT NOT NULL,
  consumedAt TEXT,
  replacedByHash TEXT,
  FOREIGN KEY (sessionId) REFERENCES Session(sessionId) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS RefreshToken_sessionId_idx ON RefreshToken(sessionId);
INSERT OR IGNORE INTO RefreshToken (id, sessionId, tokenHash, createdAt)
SELECT lower(hex(randomblob(16))), sessionId, refreshTokenHash, createdAt
FROM Session
WHERE refreshTokenHash IS NOT NULL;
