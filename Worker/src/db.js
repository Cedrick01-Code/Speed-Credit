const USER_COLUMNS = `id,email,phone,passwordHash,fullName,nationalId,address,district,sector,lat,lng,lastLocationVerifiedAt,role,status,mfaEnabled,forcePasswordReset,emailVerified,phoneVerified,failedLoginCount,lockedUntil,passwordChangedAt,suspensionReason,suspendedAt,firstLoginAt,lastLoginAt,createdAt,updatedAt`;

function requiredDb(db) {
  if (!db || typeof db.prepare !== "function") throw new Error("Cloudflare D1 binding DB is required.");
  return db;
}

function mapUser(row) {
  if (!row) return null;
  return {
    ...row,
    mfaEnabled: Boolean(row.mfaEnabled),
    forcePasswordReset: Boolean(row.forcePasswordReset),
    emailVerified: Boolean(row.emailVerified),
    phoneVerified: Boolean(row.phoneVerified),
    failedLoginCount: Number(row.failedLoginCount ?? 0),
    lockedUntil: row.lockedUntil ? new Date(row.lockedUntil) : null,
    passwordChangedAt: new Date(row.passwordChangedAt),
    suspendedAt: row.suspendedAt ? new Date(row.suspendedAt) : null,
    firstLoginAt: row.firstLoginAt ? new Date(row.firstLoginAt) : null,
    lastLoginAt: row.lastLoginAt ? new Date(row.lastLoginAt) : null,
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
  };
}

export async function findUserById(binding, id) {
  const db = requiredDb(binding);
  const row = await db.prepare(`SELECT ${USER_COLUMNS} FROM User WHERE id = ? LIMIT 1`).bind(id).first();
  return mapUser(row);
}

export async function findUserByIdentifier(binding, identifier) {
  const db = requiredDb(binding);
  const normalized = identifier.includes("@") ? identifier.trim().toLowerCase() : identifier.trim();
  const row = await db.prepare(`SELECT ${USER_COLUMNS} FROM User WHERE email = ? OR phone = ? LIMIT 1`)
    .bind(normalized, normalized).first();
  return mapUser(row);
}

export async function createClientUser(binding, input, now = new Date()) {
  const db = requiredDb(binding);
  const id = crypto.randomUUID();
  const timestamp = now.toISOString();
  const email = input.email?.trim().toLowerCase() || null;
  const phone = input.phone?.trim() || null;
  if (!email && !phone) throw new Error("An email address or phone number is required.");
  if (!input.passwordHash || !input.fullName?.trim()) throw new Error("A password hash and full name are required.");

  await db.prepare(`INSERT INTO User
    (id,email,phone,passwordHash,fullName,role,status,mfaEnabled,forcePasswordReset,emailVerified,phoneVerified,failedLoginCount,passwordChangedAt,firstLoginAt,createdAt,updatedAt)
    VALUES (?,?,?,?,?,'CLIENT','ACTIVE',0,0,0,0,0,?,NULL,?,?)`)
    .bind(id, email, phone, input.passwordHash, input.fullName.trim(), timestamp, timestamp, timestamp)
    .run();
  return findUserById(db, id);
}

export async function recordFailedLogin(binding, user, maxAttempts, lockoutMinutes, now = new Date()) {
  const db = requiredDb(binding);
  const attempts = Number(user.failedLoginCount ?? 0) + 1;
  const locked = attempts >= maxAttempts;
  const lockedUntil = locked ? new Date(now.getTime() + lockoutMinutes * 60_000).toISOString() : user.lockedUntil?.toISOString?.() ?? null;
  await db.prepare("UPDATE User SET failedLoginCount = ?, lockedUntil = ?, updatedAt = ? WHERE id = ?")
    .bind(locked ? 0 : attempts, lockedUntil, now.toISOString(), user.id).run();
  return { attempts, locked, lockedUntil: lockedUntil ? new Date(lockedUntil) : null };
}

export async function recordSuccessfulLogin(binding, userId, now = new Date()) {
  const db = requiredDb(binding);
  const timestamp = now.toISOString();
  await db.prepare(`UPDATE User SET failedLoginCount = 0, lockedUntil = NULL,
    lastLoginAt = ?, firstLoginAt = COALESCE(firstLoginAt, ?), updatedAt = ? WHERE id = ?`)
    .bind(timestamp, timestamp, timestamp, userId).run();
}

export async function createSessionRecord(binding, session, now = new Date()) {
  const db = requiredDb(binding);
  const timestamp = now.toISOString();
  const sessionId = session.id ?? crypto.randomUUID();
  const refreshTokenId = crypto.randomUUID();
  const statements = [
    db.prepare(`INSERT INTO Session
      (id,userId,sessionId,refreshTokenHash,device,browser,ipAddress,country,region,city,latitude,longitude,timezone,lastActivity,deviceInfo,os,isPwaInstalled,expiresAt,createdAt,authMethod)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(sessionId, session.userId, session.sessionId, session.refreshTokenHash,
        session.device ?? null, session.browser ?? null, session.ipAddress ?? null, session.country ?? null,
        session.region ?? null, session.city ?? null, session.latitude ?? null, session.longitude ?? null,
        session.timezone ?? null, timestamp, session.deviceInfo ?? null, session.os ?? null,
        session.isPwaInstalled ? 1 : 0, new Date(session.expiresAt).toISOString(), timestamp, session.authMethod ?? "password"),
    db.prepare("INSERT INTO RefreshToken (id,sessionId,tokenHash,createdAt) VALUES (?,?,?,?)")
      .bind(refreshTokenId, session.sessionId, session.refreshTokenHash, timestamp),
  ];
  await db.batch(statements);
}

export async function findSessionByRefreshHash(binding, refreshTokenHash) {
  const db = requiredDb(binding);
  const row = await db.prepare(`SELECT s.*,rt.id AS refreshTokenId,rt.consumedAt AS refreshTokenConsumedAt,rt.replacedByHash AS refreshTokenReplacedByHash
    FROM RefreshToken rt JOIN Session s ON s.sessionId=rt.sessionId
    WHERE rt.tokenHash=? LIMIT 1`).bind(refreshTokenHash).first();
  if (!row) return null;
  return {
    ...row,
    isPwaInstalled: Boolean(row.isPwaInstalled),
    lastActivity: new Date(row.lastActivity),
    expiresAt: new Date(row.expiresAt),
    revokedAt: row.revokedAt ? new Date(row.revokedAt) : null,
    createdAt: new Date(row.createdAt),
    refreshTokenConsumedAt: row.refreshTokenConsumedAt ? new Date(row.refreshTokenConsumedAt) : null,
  };
}

export async function revokeSession(binding, sessionId, reason, now = new Date()) {
  const db = requiredDb(binding);
  await db.prepare("UPDATE Session SET revokedAt = ?, revokeReason = ? WHERE sessionId = ? AND revokedAt IS NULL")
    .bind(now.toISOString(), reason, sessionId).run();
}

export async function revokeUserSessions(binding, userId, reason, now = new Date()) {
  const db = requiredDb(binding);
  await db.prepare("UPDATE Session SET revokedAt = ?, revokeReason = ? WHERE userId = ? AND revokedAt IS NULL")
    .bind(now.toISOString(), reason, userId).run();
}
