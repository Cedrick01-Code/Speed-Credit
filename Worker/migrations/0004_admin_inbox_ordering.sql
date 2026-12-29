-- Match the admin inbox's mixed read/createdAt sort order without a temp sort.
DROP INDEX IF EXISTS ClientMessage_read_createdAt_idx;
CREATE INDEX IF NOT EXISTS ClientMessage_read_createdAt_idx
  ON ClientMessage(read ASC, createdAt DESC);
