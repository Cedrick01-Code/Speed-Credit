-- Reproducible pre-migration baseline for Speed Credit D1.
-- Apply this once to a brand-new local/remote database before running
-- Wrangler migrations 0001-0004. Do not apply to an already initialized DB.
PRAGMA foreign_keys = ON;

CREATE TABLE User (
  id TEXT PRIMARY KEY, email TEXT UNIQUE, phone TEXT UNIQUE, passwordHash TEXT NOT NULL,
  fullName TEXT, nationalId TEXT, address TEXT, role TEXT NOT NULL DEFAULT 'CLIENT',
  status TEXT NOT NULL DEFAULT 'PENDING', mfaEnabled INTEGER NOT NULL DEFAULT 0,
  forcePasswordReset INTEGER NOT NULL DEFAULT 0, emailVerified INTEGER NOT NULL DEFAULT 0,
  phoneVerified INTEGER NOT NULL DEFAULT 0, failedLoginCount INTEGER NOT NULL DEFAULT 0,
  lockedUntil TEXT, passwordChangedAt TEXT NOT NULL, suspensionReason TEXT, suspendedAt TEXT,
  firstLoginAt TEXT, lastLoginAt TEXT, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL
);
CREATE TABLE LoanApplication (
  id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE, clientId TEXT NOT NULL,
  fullName TEXT NOT NULL, nationalId TEXT NOT NULL, phone TEXT, email TEXT, address TEXT,
  principalAmount INTEGER NOT NULL, repaymentPeriod INTEGER NOT NULL,
  paymentFrequency TEXT NOT NULL DEFAULT 'MONTHLY', purpose TEXT,
  status TEXT NOT NULL DEFAULT 'SUBMITTED', kycStatus TEXT NOT NULL DEFAULT 'NOT_STARTED',
  kycProvider TEXT, kycReference TEXT, kycMessage TEXT, reviewNote TEXT, reviewedBy TEXT,
  reviewedAt TEXT, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
  FOREIGN KEY(clientId) REFERENCES User(id) ON DELETE CASCADE
);
CREATE TABLE Loan (
  id TEXT PRIMARY KEY, loanNumber TEXT NOT NULL UNIQUE, clientId TEXT NOT NULL,
  applicationId TEXT NOT NULL UNIQUE, principalAmount INTEGER NOT NULL, interestRate REAL NOT NULL,
  interestMethod TEXT NOT NULL DEFAULT 'REDUCING_BALANCE', repaymentPeriod INTEGER NOT NULL,
  paymentFrequency TEXT NOT NULL DEFAULT 'MONTHLY', penaltyRate REAL NOT NULL DEFAULT 0,
  startDate TEXT NOT NULL, endDate TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'APPROVED',
  totalInterest INTEGER NOT NULL DEFAULT 0, totalPenalties INTEGER NOT NULL DEFAULT 0,
  totalPaid INTEGER NOT NULL DEFAULT 0, outstandingBalance INTEGER NOT NULL, approvedBy TEXT,
  approvedAt TEXT, disbursedAt TEXT, disbursedBy TEXT, defaultedAt TEXT, notes TEXT,
  createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
  FOREIGN KEY(clientId) REFERENCES User(id) ON DELETE CASCADE,
  FOREIGN KEY(applicationId) REFERENCES LoanApplication(id)
);
CREATE TABLE LoanSchedule (
  id TEXT PRIMARY KEY, loanId TEXT NOT NULL, installmentNumber INTEGER NOT NULL,
  dueDate TEXT NOT NULL, amountDue INTEGER NOT NULL, principalAmount INTEGER NOT NULL,
  interestAmount INTEGER NOT NULL, penaltyAmount INTEGER NOT NULL DEFAULT 0,
  amountPaid INTEGER NOT NULL DEFAULT 0, remainingBalance INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'UPCOMING', paidAt TEXT, createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL, FOREIGN KEY(loanId) REFERENCES Loan(id) ON DELETE CASCADE,
  UNIQUE(loanId,installmentNumber)
);
CREATE TABLE LoanTransaction (
  id TEXT PRIMARY KEY, loanId TEXT NOT NULL, scheduleId TEXT, type TEXT NOT NULL,
  amount INTEGER NOT NULL, reference TEXT, reason TEXT, idempotencyKey TEXT,
  createdBy TEXT, createdAt TEXT NOT NULL,
  FOREIGN KEY(loanId) REFERENCES Loan(id) ON DELETE CASCADE,
  FOREIGN KEY(scheduleId) REFERENCES LoanSchedule(id) ON DELETE SET NULL
);
CREATE TABLE PaymentSubmission (
  id TEXT PRIMARY KEY, loanId TEXT NOT NULL, scheduleId TEXT NOT NULL, clientId TEXT NOT NULL,
  amount INTEGER NOT NULL, paymentDate TEXT NOT NULL, method TEXT NOT NULL, carrier TEXT,
  reference TEXT, evidenceUrl TEXT, evidenceFileName TEXT, evidenceMimeType TEXT, notes TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING_REVIEW', reviewedBy TEXT, reviewedAt TEXT,
  rejectionReason TEXT, previousSubmissionId TEXT, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
  FOREIGN KEY(loanId) REFERENCES Loan(id) ON DELETE CASCADE,
  FOREIGN KEY(scheduleId) REFERENCES LoanSchedule(id) ON DELETE CASCADE,
  FOREIGN KEY(clientId) REFERENCES User(id) ON DELETE CASCADE
);
CREATE TABLE Session (
  id TEXT PRIMARY KEY, userId TEXT NOT NULL, sessionId TEXT NOT NULL UNIQUE,
  refreshTokenHash TEXT, device TEXT, browser TEXT, ipAddress TEXT, country TEXT, region TEXT,
  city TEXT, latitude REAL, longitude REAL, timezone TEXT, lastActivity TEXT NOT NULL,
  deviceInfo TEXT, os TEXT, isPwaInstalled INTEGER NOT NULL DEFAULT 0, expiresAt TEXT NOT NULL,
  revokedAt TEXT, revokeReason TEXT, createdAt TEXT NOT NULL,
  FOREIGN KEY(userId) REFERENCES User(id) ON DELETE CASCADE
);
CREATE TABLE Notification (
  id TEXT PRIMARY KEY, userId TEXT NOT NULL, title TEXT NOT NULL, message TEXT NOT NULL,
  type TEXT NOT NULL, read INTEGER NOT NULL DEFAULT 0, loanId TEXT, entityType TEXT,
  entityId TEXT, createdAt TEXT NOT NULL,
  FOREIGN KEY(userId) REFERENCES User(id) ON DELETE CASCADE,
  FOREIGN KEY(loanId) REFERENCES Loan(id) ON DELETE SET NULL
);
CREATE TABLE NotificationDelivery (
  id TEXT PRIMARY KEY, notificationId TEXT NOT NULL, channel TEXT NOT NULL,
  target TEXT NOT NULL, provider TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'QUEUED',
  attempts INTEGER NOT NULL DEFAULT 0, error TEXT, providerRef TEXT, sentAt TEXT,
  createdAt TEXT NOT NULL,
  FOREIGN KEY(notificationId) REFERENCES Notification(id) ON DELETE CASCADE
);
CREATE TABLE ClientMessage (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT, phone TEXT, subject TEXT,
  message TEXT NOT NULL, read INTEGER NOT NULL DEFAULT 0, createdAt TEXT NOT NULL
);
CREATE TABLE ClientMessageReply (
  id TEXT PRIMARY KEY, messageId TEXT NOT NULL, actorId TEXT NOT NULL, channel TEXT NOT NULL,
  body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'QUEUED', provider TEXT, providerRef TEXT,
  deliveryError TEXT, sentAt TEXT, deliveredAt TEXT, readAt TEXT, createdAt TEXT NOT NULL,
  FOREIGN KEY(messageId) REFERENCES ClientMessage(id) ON DELETE CASCADE
);
CREATE TABLE FileRecord (
  id TEXT PRIMARY KEY, ownerId TEXT, fileName TEXT NOT NULL, storageKey TEXT NOT NULL UNIQUE,
  mimeType TEXT NOT NULL, sizeBytes INTEGER NOT NULL, createdAt TEXT NOT NULL
);
CREATE TABLE IdempotencyKey (
  id TEXT PRIMARY KEY, key TEXT NOT NULL UNIQUE, userId TEXT, scope TEXT NOT NULL,
  requestHash TEXT NOT NULL, responseJson TEXT, completedAt TEXT, createdAt TEXT NOT NULL,
  expiresAt TEXT NOT NULL
);
CREATE TABLE IpAccessRule (
  id TEXT PRIMARY KEY, ipOrCidr TEXT NOT NULL UNIQUE, type TEXT NOT NULL,
  appliesTo TEXT NOT NULL DEFAULT '[]', reason TEXT NOT NULL, createdBy TEXT NOT NULL,
  expiresAt TEXT, createdAt TEXT NOT NULL
);
CREATE TABLE PasswordChangeRequest (
  id TEXT PRIMARY KEY, userId TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'PENDING',
  reason TEXT, requestedBy TEXT NOT NULL, resolvedBy TEXT, resolvedAt TEXT, createdAt TEXT NOT NULL,
  FOREIGN KEY(userId) REFERENCES User(id) ON DELETE CASCADE
);
CREATE TABLE RecoveryContact (
  id TEXT PRIMARY KEY, userId TEXT NOT NULL, type TEXT NOT NULL, value TEXT NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0, createdAt TEXT NOT NULL,
  FOREIGN KEY(userId) REFERENCES User(id) ON DELETE CASCADE, UNIQUE(userId,type,value)
);
CREATE TABLE ReminderLog (
  id TEXT PRIMARY KEY, scheduleId TEXT NOT NULL, userId TEXT NOT NULL,
  kind TEXT NOT NULL, sentOn TEXT NOT NULL, createdAt TEXT NOT NULL,
  FOREIGN KEY(scheduleId) REFERENCES LoanSchedule(id) ON DELETE CASCADE,
  UNIQUE(scheduleId,kind,sentOn)
);
CREATE TABLE SecurityEvent (
  id TEXT PRIMARY KEY, userId TEXT, actorId TEXT, eventType TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'MEDIUM', ipAddress TEXT, userAgent TEXT,
  deviceFingerprint TEXT, resource TEXT, resourceId TEXT, metadata TEXT, resolvedAt TEXT,
  createdAt TEXT NOT NULL, FOREIGN KEY(userId) REFERENCES User(id) ON DELETE SET NULL
);
CREATE TABLE SecurityPolicy (
  id TEXT PRIMARY KEY DEFAULT 'GLOBAL_POLICY',
  maxFailedLoginAttempts INTEGER NOT NULL DEFAULT 5,
  lockoutDurationMinutes INTEGER NOT NULL DEFAULT 15,
  sessionTimeoutMinutes INTEGER NOT NULL DEFAULT 5,
  pwaOfflineTokenMaxHours INTEGER NOT NULL DEFAULT 24,
  requireMfaForLoanAdmins INTEGER NOT NULL DEFAULT 1,
  requireMfaForSecurityAdmins INTEGER NOT NULL DEFAULT 1,
  passwordMinLength INTEGER NOT NULL DEFAULT 8,
  passwordRequireSpecialChar INTEGER NOT NULL DEFAULT 0,
  passwordExpiryDays INTEGER NOT NULL DEFAULT 0,
  enforceAdminIpAllowlist INTEGER NOT NULL DEFAULT 0,
  allowedCountries TEXT NOT NULL DEFAULT '[]',
  maxUploadSizeMb INTEGER NOT NULL DEFAULT 5,
  allowedUploadMimeTypes TEXT NOT NULL DEFAULT '["application/pdf","image/jpeg","image/png"]',
  auditLogRetentionDays INTEGER NOT NULL DEFAULT 365, updatedBy TEXT, updatedAt TEXT NOT NULL
);
CREATE TABLE AuditLog (
  id TEXT PRIMARY KEY, userId TEXT, actorId TEXT, actorEmail TEXT, actorRole TEXT,
  action TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'SYSTEM',
  severity TEXT NOT NULL DEFAULT 'INFO', outcome TEXT NOT NULL DEFAULT 'SUCCESS',
  entityType TEXT, entityId TEXT, targetType TEXT, targetId TEXT, metadata TEXT,
  previousData TEXT, newData TEXT, ipAddress TEXT, country TEXT, region TEXT, city TEXT,
  latitude REAL, longitude REAL, timezone TEXT, isp TEXT, asn TEXT, userAgent TEXT,
  deviceInfo TEXT, isOfflineSync INTEGER NOT NULL DEFAULT 0, createdAt TEXT NOT NULL,
  FOREIGN KEY(userId) REFERENCES User(id) ON DELETE SET NULL
);
CREATE TABLE VerificationCode (
  id TEXT PRIMARY KEY, userId TEXT, target TEXT NOT NULL, codeHash TEXT NOT NULL,
  purpose TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, maxAttempts INTEGER NOT NULL DEFAULT 5,
  consumedAt TEXT, expiresAt TEXT NOT NULL, createdAt TEXT NOT NULL, UNIQUE(target,purpose)
);
CREATE TABLE schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL);

CREATE INDEX User_nationalId_idx ON User(nationalId);
CREATE INDEX User_role_idx ON User(role);
CREATE INDEX User_status_idx ON User(status);
CREATE INDEX LoanApplication_clientId_idx ON LoanApplication(clientId);
CREATE INDEX LoanApplication_nationalId_idx ON LoanApplication(nationalId);
CREATE INDEX LoanApplication_status_idx ON LoanApplication(status);
CREATE INDEX Loan_clientId_idx ON Loan(clientId);
CREATE INDEX Loan_status_idx ON Loan(status);
CREATE INDEX LoanSchedule_dueDate_idx ON LoanSchedule(dueDate);
CREATE INDEX LoanSchedule_status_idx ON LoanSchedule(status);
CREATE INDEX LoanTransaction_createdAt_idx ON LoanTransaction(createdAt);
CREATE INDEX LoanTransaction_idempotencyKey_idx ON LoanTransaction(idempotencyKey);
CREATE INDEX LoanTransaction_loanId_idx ON LoanTransaction(loanId);
CREATE INDEX LoanTransaction_type_idx ON LoanTransaction(type);
CREATE INDEX PaymentSubmission_clientId_idx ON PaymentSubmission(clientId);
CREATE INDEX PaymentSubmission_loanId_idx ON PaymentSubmission(loanId);
CREATE INDEX PaymentSubmission_scheduleId_idx ON PaymentSubmission(scheduleId);
CREATE INDEX PaymentSubmission_status_idx ON PaymentSubmission(status);
CREATE INDEX Session_expiresAt_idx ON Session(expiresAt);
CREATE INDEX Session_ipAddress_idx ON Session(ipAddress);
CREATE INDEX Session_userId_idx ON Session(userId);
CREATE INDEX Notification_createdAt_idx ON Notification(createdAt);
CREATE INDEX Notification_entity_idx ON Notification(entityType,entityId);
CREATE INDEX Notification_user_read_idx ON Notification(userId,read);
CREATE INDEX NotificationDelivery_notificationId_idx ON NotificationDelivery(notificationId);
CREATE INDEX NotificationDelivery_status_idx ON NotificationDelivery(status);
CREATE INDEX ClientMessage_createdAt_idx ON ClientMessage(createdAt);
CREATE INDEX ClientMessageReply_actorId_idx ON ClientMessageReply(actorId);
CREATE INDEX ClientMessageReply_message_created_idx ON ClientMessageReply(messageId,createdAt);
CREATE INDEX FileRecord_ownerId_idx ON FileRecord(ownerId);
CREATE INDEX IdempotencyKey_expiresAt_idx ON IdempotencyKey(expiresAt);
CREATE INDEX IdempotencyKey_userId_idx ON IdempotencyKey(userId);
CREATE INDEX IpAccessRule_expiresAt_idx ON IpAccessRule(expiresAt);
CREATE INDEX IpAccessRule_type_idx ON IpAccessRule(type);
CREATE INDEX PasswordChangeRequest_status_idx ON PasswordChangeRequest(status);
CREATE INDEX RecoveryContact_value_idx ON RecoveryContact(value);
CREATE INDEX ReminderLog_userId_idx ON ReminderLog(userId);
CREATE INDEX SecurityEvent_createdAt_idx ON SecurityEvent(createdAt);
CREATE INDEX SecurityEvent_eventType_idx ON SecurityEvent(eventType);
CREATE INDEX SecurityEvent_severity_idx ON SecurityEvent(severity);
CREATE INDEX SecurityEvent_userId_idx ON SecurityEvent(userId);
CREATE INDEX AuditLog_action_idx ON AuditLog(action);
CREATE INDEX AuditLog_actorId_idx ON AuditLog(actorId);
CREATE INDEX AuditLog_category_idx ON AuditLog(category);
CREATE INDEX AuditLog_country_idx ON AuditLog(country);
CREATE INDEX AuditLog_createdAt_idx ON AuditLog(createdAt);
CREATE INDEX AuditLog_ipAddress_idx ON AuditLog(ipAddress);
CREATE INDEX AuditLog_severity_idx ON AuditLog(severity);
CREATE INDEX AuditLog_userId_idx ON AuditLog(userId);
CREATE INDEX VerificationCode_expiresAt_idx ON VerificationCode(expiresAt);
CREATE INDEX VerificationCode_userId_idx ON VerificationCode(userId);
