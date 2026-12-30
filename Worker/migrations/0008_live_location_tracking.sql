CREATE TABLE IF NOT EXISTS UserLiveLocation (
  userId TEXT PRIMARY KEY REFERENCES User(id) ON DELETE CASCADE,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  accuracy REAL,
  district TEXT,
  sector TEXT,
  sharingEnabled INTEGER NOT NULL DEFAULT 1,
  updatedAt TEXT NOT NULL,
  expiresAt TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_UserLiveLocation_expiresAt ON UserLiveLocation(expiresAt);
