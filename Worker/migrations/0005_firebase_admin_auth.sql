ALTER TABLE Session
  ADD COLUMN authMethod TEXT NOT NULL DEFAULT 'password';

CREATE INDEX IF NOT EXISTS Session_authMethod_idx
  ON Session(authMethod);
