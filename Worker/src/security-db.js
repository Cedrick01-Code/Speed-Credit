const REQUIRED = ["prepare"];
function dbOf(db) {
  if (!db || REQUIRED.some((key) => typeof db[key] !== "function")) throw new Error("Cloudflare D1 binding DB is required.");
  return db;
}
const iso = (value) => value instanceof Date ? value.toISOString() : value;
const id = () => crypto.randomUUID();

export async function getSecurityPolicy(binding) {
  const db = dbOf(binding);
  const row = await db.prepare("SELECT * FROM SecurityPolicy WHERE id = 'GLOBAL_POLICY' LIMIT 1").first();
  const defaults = {
    id: "GLOBAL_POLICY", maxFailedLoginAttempts: 5, lockoutDurationMinutes: 15,
    sessionTimeoutMinutes: 5, pwaOfflineTokenMaxHours: 24,
    requireMfaForLoanAdmins: true, requireMfaForSecurityAdmins: true,
    passwordMinLength: 8, passwordRequireSpecialChar: false, passwordExpiryDays: 0,
    enforceAdminIpAllowlist: false, allowedCountries: [],
    maxUploadSizeMb: 5, allowedUploadMimeTypes: ["application/pdf", "image/jpeg", "image/png", "image/gif", "image/webp"],
    auditLogRetentionDays: 365, updatedBy: null, updatedAt: new Date().toISOString(),
  };
  if (!row) return defaults;
  return {
    ...row,
    requireMfaForLoanAdmins: Boolean(row.requireMfaForLoanAdmins),
    requireMfaForSecurityAdmins: Boolean(row.requireMfaForSecurityAdmins),
    passwordRequireSpecialChar: Boolean(row.passwordRequireSpecialChar),
    enforceAdminIpAllowlist: Boolean(row.enforceAdminIpAllowlist),
    allowedCountries: parseJsonArray(row.allowedCountries),
    allowedUploadMimeTypes: parseJsonArray(row.allowedUploadMimeTypes),
  };
}
function parseJsonArray(value) {
  try { const parsed = JSON.parse(value ?? "[]"); return Array.isArray(parsed) ? parsed : []; }
  catch { return []; }
}

export async function recordSecurityEvent(binding, event, now = new Date()) {
  const db = dbOf(binding);
  await db.prepare(`INSERT INTO SecurityEvent
    (id,userId,actorId,eventType,severity,ipAddress,userAgent,resource,resourceId,metadata,createdAt)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(id(), event.userId ?? null, event.actorId ?? event.userId ?? null, event.eventType,
      event.severity ?? "MEDIUM", event.ipAddress ?? null, event.userAgent?.slice(0, 200) ?? null,
      event.resource ?? null, event.resourceId ?? null,
      event.metadata == null ? null : JSON.stringify(event.metadata), iso(now)).run();
}

export async function recordAudit(binding, audit, now = new Date()) {
  const db = dbOf(binding);
  const actorId = audit.actorId ?? audit.userId ?? null;
  const actor = actorId
    ? await db.prepare("SELECT email,role FROM User WHERE id = ? LIMIT 1").bind(actorId).first()
    : null;
  await db.prepare(`INSERT INTO AuditLog
    (id,userId,actorId,actorEmail,actorRole,action,category,severity,outcome,entityType,entityId,targetType,targetId,metadata,previousData,newData,ipAddress,country,region,city,latitude,longitude,timezone,userAgent,deviceInfo,isOfflineSync,createdAt)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(
      id(), audit.userId ?? null, actorId, audit.actorEmail ?? actor?.email ?? null,
      audit.actorRole ?? actor?.role ?? null, audit.action, audit.category ?? "SYSTEM",
      audit.severity ?? "INFO", audit.outcome ?? "SUCCESS", audit.entityType ?? null,
      audit.entityId ?? null, audit.targetType ?? audit.entityType ?? null,
      audit.targetId ?? audit.entityId ?? null,
      audit.metadata == null ? null : JSON.stringify(audit.metadata),
      audit.previousData == null ? null : JSON.stringify(audit.previousData),
      audit.newData == null ? null : JSON.stringify(audit.newData),
      audit.ipAddress ?? null, audit.country ?? null, audit.region ?? null, audit.city ?? null,
      audit.latitude ?? null, audit.longitude ?? null, audit.timezone ?? null,
      audit.userAgent?.slice(0, 500) ?? null, audit.deviceInfo?.slice(0, 200) ?? audit.userAgent?.slice(0, 200) ?? null,
      audit.isOfflineSync ? 1 : 0, iso(now),
    ).run();
}

export async function findRecoveryContact(binding, userId, value) {
  const db = dbOf(binding);
  return db.prepare("SELECT * FROM RecoveryContact WHERE userId = ? AND value = ? AND verified = 1 LIMIT 1")
    .bind(userId, value).first();
}

export async function replaceVerificationCode(binding, code, now = new Date()) {
  const db = dbOf(binding);
  const timestamp = iso(now);
  const statements = [
    db.prepare("DELETE FROM VerificationCode WHERE target = ? AND purpose = ?").bind(code.target, code.purpose),
    db.prepare(`INSERT INTO VerificationCode
      (id,userId,target,codeHash,purpose,attempts,maxAttempts,consumedAt,expiresAt,createdAt)
      VALUES (?,?,?,?,?,0,5,NULL,?,?)`)
      .bind(id(), code.userId ?? null, code.target, code.codeHash, code.purpose, iso(code.expiresAt), timestamp),
  ];
  await db.batch(statements);
}

export async function findVerificationCode(binding, target, purpose) {
  const db = dbOf(binding);
  return db.prepare("SELECT * FROM VerificationCode WHERE target = ? AND purpose = ? LIMIT 1")
    .bind(target, purpose).first();
}

export async function incrementVerificationAttempts(binding, recordId, now = new Date()) {
  const db = dbOf(binding);
  await db.prepare("UPDATE VerificationCode SET attempts = attempts + 1 WHERE id = ? AND consumedAt IS NULL AND expiresAt > ?")
    .bind(recordId, iso(now)).run();
}

export async function consumeVerificationCode(binding, recordId, now = new Date()) {
  const db = dbOf(binding);
  const result = await db.prepare("UPDATE VerificationCode SET consumedAt = ? WHERE id = ? AND consumedAt IS NULL AND expiresAt > ? AND attempts < maxAttempts")
    .bind(iso(now), recordId, iso(now)).run();
  return Number(result?.meta?.changes ?? 0) === 1;
}

export async function createPasswordChangeRequest(binding, userId, requestedBy, reason = null, now = new Date()) {
  const db = dbOf(binding);
  const requestId = id();
  await db.prepare("INSERT INTO PasswordChangeRequest (id,userId,status,reason,requestedBy,createdAt) VALUES (?,?,'PENDING',?,?,?)")
    .bind(requestId, userId, reason, requestedBy, iso(now)).run();
  return { id: requestId, userId, status: "PENDING", requestedBy, reason, createdAt: iso(now) };
}

export async function findPendingPasswordChangeRequest(binding, userId) {
  const db = dbOf(binding);
  return db.prepare("SELECT * FROM PasswordChangeRequest WHERE userId = ? AND status = 'PENDING' LIMIT 1")
    .bind(userId).first();
}
