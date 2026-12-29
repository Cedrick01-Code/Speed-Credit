-- Speed Credit D1 baseline schema.
-- SQLite/D1 representation of Backend/prisma/schema.prisma.
-- Monetary values are integer RWF francs; timestamps are ISO-8601 UTC strings.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, email TEXT, phone TEXT, password_hash TEXT NOT NULL,
  full_name TEXT, national_id TEXT, address TEXT,
  role TEXT NOT NULL DEFAULT 'CLIENT' CHECK(role IN ('CLIENT','LOAN_ADMIN','SECURITY_ADMIN')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('ACTIVE','PENDING','SUSPENDED','LOCKED')),
  mfa_enabled INTEGER NOT NULL DEFAULT 0, force_password_reset INTEGER NOT NULL DEFAULT 0,
  email_verified INTEGER NOT NULL DEFAULT 0, phone_verified INTEGER NOT NULL DEFAULT 0,
  failed_login_count INTEGER NOT NULL DEFAULT 0, locked_until TEXT,
  password_changed_at TEXT NOT NULL, suspension_reason TEXT, suspended_at TEXT,
  first_login_at TEXT, last_login_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users(email) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_phone_unique ON users(phone) WHERE phone IS NOT NULL;
CREATE INDEX IF NOT EXISTS users_status_idx ON users(status);
CREATE INDEX IF NOT EXISTS users_role_idx ON users(role);
CREATE INDEX IF NOT EXISTS users_national_id_idx ON users(national_id);

CREATE TABLE IF NOT EXISTS recovery_contacts (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL, value TEXT NOT NULL, verified INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL,
  UNIQUE(user_id,type,value)
);
CREATE INDEX IF NOT EXISTS recovery_contacts_value_idx ON recovery_contacts(value);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL UNIQUE, refresh_token_hash TEXT, device TEXT, browser TEXT,
  ip_address TEXT, country TEXT, region TEXT, city TEXT, latitude REAL, longitude REAL,
  timezone TEXT, last_activity TEXT NOT NULL, device_info TEXT, os TEXT,
  is_pwa_installed INTEGER NOT NULL DEFAULT 0, expires_at TEXT NOT NULL,
  revoked_at TEXT, revoke_reason TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS sessions_ip_idx ON sessions(ip_address);

CREATE TABLE IF NOT EXISTS verification_codes (
  id TEXT PRIMARY KEY, user_id TEXT, target TEXT NOT NULL, code_hash TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK(purpose IN ('SIGNUP_VERIFICATION','PASSWORD_RECOVERY','ADMIN_MFA','LOGIN_MFA','CONTACT_CHANGE')),
  attempts INTEGER NOT NULL DEFAULT 0, max_attempts INTEGER NOT NULL DEFAULT 5,
  consumed_at TEXT, expires_at TEXT NOT NULL, created_at TEXT NOT NULL,
  UNIQUE(target,purpose)
);
CREATE INDEX IF NOT EXISTS verification_codes_user_idx ON verification_codes(user_id);
CREATE INDEX IF NOT EXISTS verification_codes_expiry_idx ON verification_codes(expires_at);

CREATE TABLE IF NOT EXISTS loan_applications (
  id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE,
  client_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL, national_id TEXT NOT NULL, phone TEXT, email TEXT, address TEXT,
  principal_amount INTEGER NOT NULL CHECK(principal_amount > 0), repayment_period INTEGER NOT NULL,
  payment_frequency TEXT NOT NULL DEFAULT 'MONTHLY', purpose TEXT,
  status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK(status IN ('SUBMITTED','UNDER_REVIEW','APPROVED','REJECTED')),
  kyc_status TEXT NOT NULL DEFAULT 'NOT_STARTED' CHECK(kyc_status IN ('NOT_STARTED','IN_PROGRESS','VERIFIED','FAILED')),
  kyc_provider TEXT, kyc_reference TEXT, kyc_message TEXT, review_note TEXT,
  reviewed_by TEXT, reviewed_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS loan_applications_client_idx ON loan_applications(client_id);
CREATE INDEX IF NOT EXISTS loan_applications_status_idx ON loan_applications(status);
CREATE INDEX IF NOT EXISTS loan_applications_national_id_idx ON loan_applications(national_id);

CREATE TABLE IF NOT EXISTS loans (
  id TEXT PRIMARY KEY, loan_number TEXT NOT NULL UNIQUE,
  client_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  application_id TEXT NOT NULL UNIQUE REFERENCES loan_applications(id),
  principal_amount INTEGER NOT NULL, interest_rate REAL NOT NULL,
  interest_method TEXT NOT NULL DEFAULT 'REDUCING_BALANCE', repayment_period INTEGER NOT NULL,
  payment_frequency TEXT NOT NULL DEFAULT 'MONTHLY', penalty_rate REAL NOT NULL DEFAULT 0,
  start_date TEXT NOT NULL, end_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'APPROVED' CHECK(status IN ('APPLICATION','PENDING_REVIEW','APPROVED','ACTIVE','OVERDUE','COMPLETED','REJECTED','CANCELLED','DEFAULTED')),
  total_interest INTEGER NOT NULL DEFAULT 0, total_penalties INTEGER NOT NULL DEFAULT 0,
  total_paid INTEGER NOT NULL DEFAULT 0, outstanding_balance INTEGER NOT NULL,
  approved_by TEXT, approved_at TEXT, disbursed_at TEXT, disbursed_by TEXT,
  defaulted_at TEXT, notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS loans_client_idx ON loans(client_id);
CREATE INDEX IF NOT EXISTS loans_status_idx ON loans(status);

CREATE TABLE IF NOT EXISTS loan_schedules (
  id TEXT PRIMARY KEY, loan_id TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  installment_number INTEGER NOT NULL, due_date TEXT NOT NULL,
  amount_due INTEGER NOT NULL, principal_amount INTEGER NOT NULL, interest_amount INTEGER NOT NULL,
  penalty_amount INTEGER NOT NULL DEFAULT 0, amount_paid INTEGER NOT NULL DEFAULT 0,
  remaining_balance INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'UPCOMING' CHECK(status IN ('UPCOMING','DUE','PAID','PARTIALLY_PAID','OVERDUE','PAYMENT_UNDER_REVIEW')),
  paid_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE(loan_id,installment_number)
);
CREATE INDEX IF NOT EXISTS loan_schedules_due_date_idx ON loan_schedules(due_date);
CREATE INDEX IF NOT EXISTS loan_schedules_status_idx ON loan_schedules(status);

CREATE TABLE IF NOT EXISTS payment_submissions (
  id TEXT PRIMARY KEY, loan_id TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  schedule_id TEXT NOT NULL REFERENCES loan_schedules(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK(amount > 0), payment_date TEXT NOT NULL,
  method TEXT NOT NULL CHECK(method IN ('CASH','BANK_TRANSFER','MOBILE_MONEY','OTHER')),
  carrier TEXT, reference TEXT, evidence_url TEXT, evidence_file_name TEXT,
  evidence_mime_type TEXT, notes TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK(status IN ('PENDING_REVIEW','APPROVED','REJECTED','RESUBMITTED')),
  reviewed_by TEXT, reviewed_at TEXT, rejection_reason TEXT, previous_submission_id TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS payment_submissions_loan_idx ON payment_submissions(loan_id);
CREATE INDEX IF NOT EXISTS payment_submissions_client_idx ON payment_submissions(client_id);
CREATE INDEX IF NOT EXISTS payment_submissions_status_idx ON payment_submissions(status);

CREATE TABLE IF NOT EXISTS loan_transactions (
  id TEXT PRIMARY KEY, loan_id TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  schedule_id TEXT REFERENCES loan_schedules(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK(type IN ('DISBURSEMENT','REPAYMENT','PENALTY','ADJUSTMENT','REVERSAL')),
  amount INTEGER NOT NULL, reference TEXT, reason TEXT, idempotency_key TEXT,
  created_by TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS loan_transactions_loan_idx ON loan_transactions(loan_id);
CREATE INDEX IF NOT EXISTS loan_transactions_type_idx ON loan_transactions(type);
CREATE INDEX IF NOT EXISTS loan_transactions_created_idx ON loan_transactions(created_at);
CREATE INDEX IF NOT EXISTS loan_transactions_idempotency_idx ON loan_transactions(idempotency_key);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL, message TEXT NOT NULL, type TEXT NOT NULL, read INTEGER NOT NULL DEFAULT 0,
  loan_id TEXT REFERENCES loans(id) ON DELETE SET NULL, entity_type TEXT, entity_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS notifications_user_read_idx ON notifications(user_id,read);
CREATE INDEX IF NOT EXISTS notifications_entity_idx ON notifications(entity_type,entity_id);
CREATE INDEX IF NOT EXISTS notifications_created_idx ON notifications(created_at);

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id TEXT PRIMARY KEY, notification_id TEXT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK(channel IN ('IN_APP','EMAIL','SMS','WHATSAPP')),
  target TEXT NOT NULL, provider TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'QUEUED' CHECK(status IN ('QUEUED','SENT','DELIVERED','READ','FAILED','SKIPPED')),
  attempts INTEGER NOT NULL DEFAULT 0, error TEXT, provider_ref TEXT,
  sent_at TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS notification_deliveries_status_idx ON notification_deliveries(status);
CREATE INDEX IF NOT EXISTS notification_deliveries_notification_idx ON notification_deliveries(notification_id);

CREATE TABLE IF NOT EXISTS reminder_logs (
  id TEXT PRIMARY KEY, schedule_id TEXT NOT NULL REFERENCES loan_schedules(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('PRE_DUE','DUE_TODAY','OVERDUE','DEFAULT_WARNING')),
  sent_on TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(schedule_id,kind,sent_on)
);
CREATE INDEX IF NOT EXISTS reminder_logs_user_idx ON reminder_logs(user_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_id TEXT, actor_email TEXT, actor_role TEXT, action TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'SYSTEM', severity TEXT NOT NULL DEFAULT 'INFO',
  outcome TEXT NOT NULL DEFAULT 'SUCCESS', entity_type TEXT, entity_id TEXT,
  target_type TEXT, target_id TEXT, metadata TEXT, previous_data TEXT, new_data TEXT,
  ip_address TEXT, country TEXT, region TEXT, city TEXT, latitude REAL, longitude REAL,
  timezone TEXT, isp TEXT, asn TEXT, user_agent TEXT, device_info TEXT,
  is_offline_sync INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_logs_user_idx ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS audit_logs_actor_idx ON audit_logs(actor_id);
CREATE INDEX IF NOT EXISTS audit_logs_action_idx ON audit_logs(action);
CREATE INDEX IF NOT EXISTS audit_logs_category_idx ON audit_logs(category);
CREATE INDEX IF NOT EXISTS audit_logs_severity_idx ON audit_logs(severity);
CREATE INDEX IF NOT EXISTS audit_logs_ip_idx ON audit_logs(ip_address);
CREATE INDEX IF NOT EXISTS audit_logs_country_idx ON audit_logs(country);
CREATE INDEX IF NOT EXISTS audit_logs_created_idx ON audit_logs(created_at);

CREATE TABLE IF NOT EXISTS security_policies (
  id TEXT PRIMARY KEY DEFAULT 'GLOBAL_POLICY', max_failed_login_attempts INTEGER NOT NULL DEFAULT 5,
  lockout_duration_minutes INTEGER NOT NULL DEFAULT 15, session_timeout_minutes INTEGER NOT NULL DEFAULT 5,
  pwa_offline_token_max_hours INTEGER NOT NULL DEFAULT 24,
  require_mfa_for_loan_admins INTEGER NOT NULL DEFAULT 1,
  require_mfa_for_security_admins INTEGER NOT NULL DEFAULT 1,
  password_min_length INTEGER NOT NULL DEFAULT 8,
  password_require_special_char INTEGER NOT NULL DEFAULT 0, password_expiry_days INTEGER NOT NULL DEFAULT 0,
  enforce_admin_ip_allowlist INTEGER NOT NULL DEFAULT 0, allowed_countries TEXT NOT NULL DEFAULT '[]',
  max_upload_size_mb INTEGER NOT NULL DEFAULT 5,
  allowed_upload_mime_types TEXT NOT NULL DEFAULT '["application/pdf","image/jpeg","image/png"]',
  audit_log_retention_days INTEGER NOT NULL DEFAULT 365, updated_by TEXT, updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ip_access_rules (
  id TEXT PRIMARY KEY, ip_or_cidr TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL CHECK(type IN ('ALLOW','BLOCK')), applies_to TEXT NOT NULL DEFAULT '[]',
  reason TEXT NOT NULL, created_by TEXT NOT NULL, expires_at TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ip_access_rules_type_idx ON ip_access_rules(type);
CREATE INDEX IF NOT EXISTS ip_access_rules_expiry_idx ON ip_access_rules(expires_at);

CREATE TABLE IF NOT EXISTS security_events (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_id TEXT, event_type TEXT NOT NULL, severity TEXT NOT NULL DEFAULT 'MEDIUM',
  ip_address TEXT, user_agent TEXT, device_fingerprint TEXT, resource TEXT, resource_id TEXT,
  metadata TEXT, resolved_at TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS security_events_type_idx ON security_events(event_type);
CREATE INDEX IF NOT EXISTS security_events_severity_idx ON security_events(severity);
CREATE INDEX IF NOT EXISTS security_events_user_idx ON security_events(user_id);
CREATE INDEX IF NOT EXISTS security_events_created_idx ON security_events(created_at);

CREATE TABLE IF NOT EXISTS password_change_requests (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),
  reason TEXT, requested_by TEXT NOT NULL, resolved_by TEXT, resolved_at TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS password_change_requests_status_idx ON password_change_requests(status);

CREATE TABLE IF NOT EXISTS client_messages (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT, phone TEXT, subject TEXT,
  message TEXT NOT NULL, read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS client_messages_created_idx ON client_messages(created_at);

CREATE TABLE IF NOT EXISTS client_message_replies (
  id TEXT PRIMARY KEY, message_id TEXT NOT NULL REFERENCES client_messages(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL, channel TEXT NOT NULL CHECK(channel IN ('IN_APP','EMAIL','SMS','WHATSAPP')),
  body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'QUEUED' CHECK(status IN ('QUEUED','SENT','DELIVERED','READ','FAILED','SKIPPED')),
  provider TEXT, provider_ref TEXT, delivery_error TEXT, sent_at TEXT, delivered_at TEXT, read_at TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS client_message_replies_message_created_idx ON client_message_replies(message_id,created_at);
CREATE INDEX IF NOT EXISTS client_message_replies_actor_idx ON client_message_replies(actor_id);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  id TEXT PRIMARY KEY, key TEXT NOT NULL UNIQUE, user_id TEXT, scope TEXT NOT NULL,
  request_hash TEXT NOT NULL, response_json TEXT, completed_at TEXT, created_at TEXT NOT NULL, expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idempotency_keys_user_idx ON idempotency_keys(user_id);
CREATE INDEX IF NOT EXISTS idempotency_keys_expiry_idx ON idempotency_keys(expires_at);

CREATE TABLE IF NOT EXISTS file_records (
  id TEXT PRIMARY KEY, owner_id TEXT, file_name TEXT NOT NULL, storage_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL, size_bytes INTEGER NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS file_records_owner_idx ON file_records(owner_id);

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY, applied_at TEXT NOT NULL
);

INSERT INTO schema_migrations(version,applied_at) VALUES ('0001_initial_d1_schema',strftime('%Y-%m-%dT%H:%M:%fZ','now'));
