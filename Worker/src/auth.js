import { queueNotificationDeliveries } from "./delivery.js";
import bcrypt from "bcryptjs";
import {
  findUserById, findUserByIdentifier, createClientUser, recordFailedLogin,
  recordSuccessfulLogin, createSessionRecord, findSessionByRefreshHash,
  revokeSession, revokeUserSessions,
} from "./db.js";
import {
  getSecurityPolicy, recordSecurityEvent, recordAudit, findRecoveryContact,
  replaceVerificationCode, findVerificationCode, incrementVerificationAttempts,
  consumeVerificationCode, createPasswordChangeRequest, findPendingPasswordChangeRequest,
} from "./security-db.js";

const encoder = new TextEncoder();
const jsonHeaders = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const nowIso = () => new Date().toISOString();
const newId = () => crypto.randomUUID();
const isEmail = (value) => value.includes("@");
const normalizeIdentifier = (value) => isEmail(value) ? value.trim().toLowerCase() : value.trim();

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function response(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: jsonHeaders });
}
function success(data, status = 200) { return response({ status: "success", data }, status); }
function failure(error) {
  const status = error instanceof HttpError ? error.status : 500;
  return response({ status: "error", message: status === 500 ? "Internal server error." : error.message }, status);
}
async function bodyOf(request) {
  try { return await request.json(); } catch { throw new HttpError(400, "Invalid JSON request body."); }
}
function requiredString(value, name, min = 1, max = 500) {
  if (typeof value !== "string" || value.trim().length < min || value.length > max) throw new HttpError(400, `${name} is invalid.`);
  return value.trim();
}
function contextOf(request) {
  const cf = request.cf ?? {};
  return {
    ipAddress: request.headers.get("CF-Connecting-IP") ?? "0.0.0.0",
    country: typeof cf.country === "string" ? cf.country : null,
    region: typeof cf.regionCode === "string" ? cf.regionCode : null,
    city: typeof cf.city === "string" ? cf.city : null,
    latitude: Number.isFinite(Number(cf.latitude)) ? Number(cf.latitude) : null,
    longitude: Number.isFinite(Number(cf.longitude)) ? Number(cf.longitude) : null,
    timezone: typeof cf.timezone === "string" ? cf.timezone : null,
    userAgent: (request.headers.get("user-agent") ?? "Unknown").slice(0, 500),
    deviceInfo: (request.headers.get("user-agent") ?? "Unknown").slice(0, 200),
    isPwaInstalled: request.headers.get("X-PWA-Installed") === "true",
  };
}
function verifiedLocationOf(data) {
  const value = data?.verifiedLocation
  const lat = value?.lat, lng = value?.lng
  if (!value || typeof lat !== "number" || !Number.isFinite(lat) || lat < -90 || lat > 90 ||
      typeof lng !== "number" || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new HttpError(403, "Precise GPS location is required. Enable location access and retry.")
  }
  return {
    lat, lng,
    district: typeof value.district === "string" ? value.district.trim().slice(0, 120) : "",
    sector: typeof value.sector === "string" ? value.sector.trim().slice(0, 120) : "",
  }
}
async function saveVerifiedLocation(db, userId, location) {
  const timestamp = nowIso()
  await db.prepare("UPDATE User SET district=?,sector=?,lat=?,lng=?,lastLocationVerifiedAt=?,updatedAt=? WHERE id=?")
    .bind(location.district, location.sector, location.lat, location.lng, timestamp, timestamp, userId).run()
}
function publicUser(user) {
  return {
    id: user.id, email: user.email, phone: user.phone, fullName: user.fullName,
    nationalId: user.nationalId ?? null, address: user.address ?? null,
    district: user.district ?? null, sector: user.sector ?? null, lat: user.lat ?? null, lng: user.lng ?? null, lastLocationVerifiedAt: user.lastLocationVerifiedAt ?? null,
    role: user.role, status: user.status, mfaEnabled: user.mfaEnabled,
    emailVerified: user.emailVerified, phoneVerified: user.phoneVerified,
    firstLoginAt: user.firstLoginAt, lastLoginAt: user.lastLoginAt, createdAt: user.createdAt,
  };
}
function hashHex(bytes) { return [...new Uint8Array(bytes)].map((x) => x.toString(16).padStart(2, "0")).join(""); }
async function sha256(value) { return hashHex(await crypto.subtle.digest("SHA-256", encoder.encode(value))); }
function base64url(value) {
  const bytes = typeof value === "string" ? encoder.encode(value) : new Uint8Array(value);
  let binary = ""; for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function decodeBase64url(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}
async function jwtKey(secret) {
  if (!secret || secret.length < 32) throw new HttpError(503, "API authentication secrets are not configured securely.");
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
async function signJwt(payload, secret, ttlSeconds) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64url(JSON.stringify({ ...payload, iat: now, exp: now + ttlSeconds }));
  const input = `${header}.${body}`;
  const signature = await crypto.subtle.sign("HMAC", await jwtKey(secret), encoder.encode(input));
  return `${input}.${base64url(signature)}`;
}
async function verifyJwt(token, secret) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new HttpError(401, "Invalid or expired token.");
  const input = `${parts[0]}.${parts[1]}`;
  const valid = await crypto.subtle.verify("HMAC", await jwtKey(secret), decodeBase64url(parts[2]), encoder.encode(input));
  if (!valid) throw new HttpError(401, "Invalid or expired token.");
  let payload;
  try { payload = JSON.parse(new TextDecoder().decode(decodeBase64url(parts[1]))); } catch { throw new HttpError(401, "Invalid or expired token."); }
  if (!payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) throw new HttpError(401, "Invalid or expired token.");
  return payload;
}
function randomCode() {
  const bytes = new Uint32Array(1); crypto.getRandomValues(bytes);
  return String(bytes[0] % 1_000_000).padStart(6, "0");
}
async function assertPasswordPolicy(password, policy) {
  if (password.length < policy.passwordMinLength) throw new HttpError(400, `Password must be at least ${policy.passwordMinLength} characters.`);
  if (policy.passwordRequireSpecialChar && !/[^A-Za-z0-9]/.test(password)) throw new HttpError(400, "Password must include a special character.");
}
async function ipPolicyDenial(db, role, context, policy) {
  const result = await db.prepare("SELECT * FROM IpAccessRule WHERE expiresAt IS NULL OR expiresAt > ?").bind(nowIso()).all();
  const rules = result.results ?? [];
  const applies = (r) => { let roles = []; try { roles = JSON.parse(r.appliesTo ?? "[]"); } catch {} return !roles.length || roles.includes(role); };
  const ip = context.ipAddress;
  const blocked = rules.find((r) => r.type === "BLOCK" && applies(r) && ipMatches(ip, r.ipOrCidr));
  if (blocked) return blocked.reason;
  if (role === "LOAN_ADMIN" || role === "SECURITY_ADMIN") {
    if (policy.allowedCountries.length && (!context.country || !policy.allowedCountries.includes(context.country))) return "This country is not allowed for admin access.";
    if (policy.enforceAdminIpAllowlist && !rules.some((r) => r.type === "ALLOW" && applies(r) && ipMatches(ip, r.ipOrCidr))) return "This IP address is not on the admin allowlist.";
  }
  return null;
}
function ipAsBigInt(value) {
  let ip = String(value).replace(/^::ffff:/i, "").split("%")[0];
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    return { bits: 32, value: parts.reduce((a, n) => (a << 8n) | BigInt(n), 0n) };
  }
  if (ip.includes(".")) {
    const i = ip.lastIndexOf(":"), v4 = ip.slice(i + 1).split(".").map(Number);
    if (v4.length !== 4 || v4.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    ip = ip.slice(0, i + 1) + ((v4[0] << 8) | v4[1]).toString(16) + ":" + ((v4[2] << 8) | v4[3]).toString(16);
  }
  const parts = ip.toLowerCase().split("::");
  if (parts.length > 2) return null;
  const left = parts[0] ? parts[0].split(":") : [], right = parts.length === 2 && parts[1] ? parts[1].split(":") : [];
  const expanded = parts.length === 2 ? [...left, ...Array(8 - left.length - right.length).fill("0"), ...right] : left;
  if (expanded.length !== 8 || expanded.some((x) => !/^[0-9a-f]{1,4}$/.test(x))) return null;
  return { bits: 128, value: expanded.reduce((a, x) => (a << 16n) | BigInt("0x" + x), 0n) };
}
function ipMatches(ip, cidr) {
  const [network, prefixText] = String(cidr).split("/");
  const address = ipAsBigInt(ip), base = ipAsBigInt(network);
  if (!address || !base || address.bits !== base.bits) return false;
  if (prefixText === undefined) return address.value === base.value;
  const prefix = Number(prefixText);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > address.bits) return false;
  const shift = BigInt(address.bits - prefix);
  return (address.value >> shift) === (base.value >> shift);
}
async function sendCode(env, channel, target, code, label, ttlMs) {
  const body = `Your Speed Credit ${label} code is ${code}. It expires in ${Math.round(ttlMs / 60000)} minutes.`;
  if (channel === "EMAIL") {
    if (!env.EMAIL_API_URL || !env.EMAIL_API_KEY || !env.EMAIL_FROM) return { ok: false, provider: "email-http", error: "Email gateway is not configured." };
    try {
      const res = await fetch(env.EMAIL_API_URL, {
        method: "POST", headers: { authorization: `Bearer ${env.EMAIL_API_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({ from: env.EMAIL_FROM, to: target, subject: "Speed Credit verification code", text: body }),
        signal: AbortSignal.timeout(12000),
      });
      const payload = await res.json().catch(() => ({}));
      return { ok: res.ok, provider: "email-http", reference: payload.id ?? payload.messageId, error: res.ok ? undefined : "Email delivery failed." };
    } catch { return { ok: false, provider: "email-http", error: "Email gateway is unavailable." }; }
  }
  if (channel === "WHATSAPP") {
    if (!env.WHATSAPP_SERVICE_URL || !env.WHATSAPP_SERVICE_SECRET) return { ok: false, provider: "whatsapp-web-service", error: "WhatsApp service is not configured." };
    try {
      const res = await fetch(`${env.WHATSAPP_SERVICE_URL.replace(/\/$/, "")}/send-message`, {
        method: "POST", headers: { authorization: `Bearer ${env.WHATSAPP_SERVICE_SECRET}`, "content-type": "application/json" },
        body: JSON.stringify({ to: target, message: body, requestId: newId() }),
        signal: AbortSignal.timeout(12000),
      });
      const payload = await res.json().catch(() => ({}));
      return { ok: res.ok, provider: "whatsapp-web-service", reference: payload.data?.messageId ?? payload.messageId, error: res.ok ? undefined : "WhatsApp delivery failed." };
    } catch { return { ok: false, provider: "whatsapp-web-service", error: "WhatsApp service is unavailable." }; }
  }
  return { ok: false, provider: "unsupported", error: "This verification channel is not enabled." };
}
export async function issueCode(db, env, { userId, target, purpose, channel, label }) {
  const policy = await getSecurityPolicy(db);
  const ttlMs = Number(env.VERIFICATION_CODE_TTL_MS ?? 600000);
  const code = randomCode();
  await replaceVerificationCode(db, { userId, target, purpose, codeHash: await bcrypt.hash(code, 10), expiresAt: new Date(Date.now() + ttlMs) });
  return sendCode(env, channel, target, code, label, ttlMs);
}
export async function consumeCode(db, target, purpose, code, expectedUserId = null) {
  const record = await findVerificationCode(db, target, purpose);
  if (!record) throw new HttpError(400, "Code not found. Request a new one.");
  if (expectedUserId && record.userId !== expectedUserId) throw new HttpError(403, "Verification code does not belong to this account.");
  if (record.consumedAt) throw new HttpError(400, "Code already used.");
  if (Date.parse(record.expiresAt) < Date.now()) throw new HttpError(400, "Code expired. Request a new one.");
  if (record.attempts >= record.maxAttempts) throw new HttpError(429, "Too many attempts. Request a new code.");
  if (!(await bcrypt.compare(code, record.codeHash))) {
    await incrementVerificationAttempts(db, record.id);
    await recordSecurityEvent(db, { userId: record.userId, eventType: "CODE_VERIFY_FAILED", severity: "MEDIUM", resource: "VerificationCode", resourceId: target, metadata: { purpose, attempts: record.attempts + 1 } });
    throw new HttpError(400, "Incorrect code.");
  }
  if (!(await consumeVerificationCode(db, record.id))) throw new HttpError(400, "Code expired or already used. Request a new one.");
  return record;
}
async function createSession(db, env, user, context, authMethod = "password") {
  const sessionId = newId(), refreshToken = randomHex(48), expiresAt = new Date(Date.now() + Number(env.REFRESH_TOKEN_TTL ?? 604800) * 1000);
  await createSessionRecord(db, {
    userId: user.id, sessionId, refreshTokenHash: await sha256(refreshToken), expiresAt,
    ipAddress: context.ipAddress, browser: context.userAgent.slice(0, 120), country: context.country,
    region: context.region, city: context.city, latitude: context.latitude, longitude: context.longitude,
    timezone: context.timezone, deviceInfo: context.deviceInfo, os: context.deviceInfo.split(" on ").at(-1),
    isPwaInstalled: context.isPwaInstalled,
    authMethod,
  });
  const token = await signJwt({ sub: user.id, role: user.role, email: user.email ?? user.phone ?? "", sid: sessionId }, env.JWT_ACCESS_SECRET, Number(env.ACCESS_TOKEN_TTL ?? 900));
  return { token, refreshToken, sessionId };
}
function randomHex(size) {
  const bytes = new Uint8Array(size); crypto.getRandomValues(bytes);
  return hashHex(bytes);
}
export async function authenticate(request, env, touch = true) {
  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) throw new HttpError(401, "Authentication required.");
  const payload = await verifyJwt(header.slice(7), env.JWT_ACCESS_SECRET);
  if (!payload.sub || !payload.sid) throw new HttpError(401, "Invalid or expired token.");
  const db = env.DB, context = contextOf(request), now = new Date();
  const session = await db.prepare("SELECT * FROM Session WHERE sessionId = ? LIMIT 1").bind(payload.sid).first();
  if (!session) throw new HttpError(401, "Session not found. Please sign in again.");
  if (session.revokedAt) throw new HttpError(401, "Session revoked. Please sign in again.");
  if (Date.parse(session.expiresAt) < Date.now()) throw new HttpError(401, "Session expired. Please sign in again.");
  const policy = await getSecurityPolicy(db);
  const idleMs = Date.now() - Date.parse(session.lastActivity);
  if (idleMs > policy.sessionTimeoutMinutes * 60000) {
    await revokeSession(db, session.sessionId, "IDLE_TIMEOUT");
    await recordSecurityEvent(db, { userId: session.userId, eventType: "SESSION_IDLE_TIMEOUT", severity: "LOW", ipAddress: session.ipAddress, resource: "Session", resourceId: session.sessionId, metadata: { idleMinutes: Math.round(idleMs / 60000) } });
    throw new HttpError(401, "Inactive session terminated after 5 minutes.");
  }
  const user = await findUserById(db, payload.sub);
  if (!user) throw new HttpError(401, "Account no longer exists.");
  if (user.status === "SUSPENDED" || user.status === "LOCKED") {
    await revokeSession(db, session.sessionId, "ACCOUNT_" + user.status);
    throw new HttpError(403, `Account is ${user.status.toLowerCase()}.`);
  }
  const denial = await ipPolicyDenial(db, user.role, context, policy);
  if (denial) {
    await recordSecurityEvent(db, { userId: user.id, eventType: "ADMIN_IP_POLICY_DENIED", severity: "HIGH", ipAddress: context.ipAddress, userAgent: context.userAgent, resource: new URL(request.url).pathname, metadata: { reason: denial } });
    throw new HttpError(403, denial);
  }
  if (touch) await db.prepare("UPDATE Session SET lastActivity = ? WHERE id = ?").bind(now.toISOString(), session.id).run();
  return { user, session, context };
}
async function recordLoginSession(db, user, context, env, authMethod) {
  await recordSuccessfulLogin(db, user.id);
  const session = await createSession(db, env, user, context, authMethod);
  await recordAudit(db, { userId: user.id, actorId: user.id, action: "LOGIN", entityType: "Session", entityId: session.sessionId, ipAddress: context.ipAddress, country: context.country, region: context.region, city: context.city, latitude: context.latitude, longitude: context.longitude, timezone: context.timezone, deviceInfo: context.deviceInfo, userAgent: context.userAgent, metadata: { locationSource: "device_gps", district: context.region, sector: context.city } });
  return session;
}
async function notifySecurityAdmins(db, user) {
  const admins = await db.prepare("SELECT id FROM User WHERE role = 'SECURITY_ADMIN' AND status = 'ACTIVE'").all();
  const timestamp = nowIso();
  for (const admin of admins.results ?? []) {
    const notificationId = newId();
    await db.prepare("INSERT INTO Notification (id,userId,title,message,type,read,createdAt) VALUES (?,?,?,?,?,0,?)")
      .bind(notificationId, admin.id, "Loan admin requested a password change", `${user.fullName ?? user.email ?? user.phone} asked to change their password. Review it in the security portal.`, "INFO", timestamp).run();
    await queueNotificationDeliveries(db, notificationId, admin.id);
  }
}
async function routeAuth(request, env, path) {
  const db = env.DB, context = contextOf(request);
  if (!db) throw new HttpError(503, "Database is unavailable.");
  if (request.method === "POST" && path === "/register") {
    const data = await bodyOf(request), verifiedLocation = verifiedLocationOf(data);
    const email = data.email ? requiredString(data.email, "Email", 3, 254).toLowerCase() : null;
    const phone = data.phone ? requiredString(data.phone, "Phone", 7, 20) : null;
    const password = requiredString(data.password, "Password", 8, 200);
    const fullName = requiredString(data.fullName, "Full name", 2, 200);
    if (!email && !phone) throw new HttpError(400, "Email or phone is required.");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Email is invalid.");
    const policy = await getSecurityPolicy(db); await assertPasswordPolicy(password, policy);
    const clash = await db.prepare("SELECT id FROM User WHERE (? IS NOT NULL AND email = ?) OR (? IS NOT NULL AND phone = ?) LIMIT 1").bind(email,email,phone,phone).first();
    if (clash) throw new HttpError(409, "An account already exists for that email or phone.");
    const user = await createClientUser(db, { email, phone, fullName, passwordHash: await bcrypt.hash(password, 10) });
    await saveVerifiedLocation(db, user.id, verifiedLocation);
    Object.assign(user, verifiedLocation, { lastLocationVerifiedAt: nowIso() });
    await recordAudit(db, { userId: user.id, actorId: user.id, action: "ACCOUNT_REGISTERED", entityType: "User", entityId: user.id, ipAddress: context.ipAddress, userAgent: context.userAgent });
    return success({ user: publicUser(user), verificationRequired: false }, 201);
  }
  if (request.method === "POST" && path === "/verify") {
    const data = await bodyOf(request), target = requiredString(data.target, "Target", 3, 200), code = requiredString(data.code, "Code", 4, 10);
    const record = await consumeCode(db, target, "SIGNUP_VERIFICATION", code);
    if (!record.userId) throw new HttpError(400, "This code is not linked to an account.");
    const field = isEmail(target) ? "emailVerified" : "phoneVerified";
    await db.prepare(`UPDATE User SET status = 'ACTIVE', ${field} = 1, updatedAt = ? WHERE id = ?`).bind(nowIso(), record.userId).run();
    const user = await findUserById(db, record.userId);
    await recordAudit(db, { userId: user.id, actorId: user.id, action: "ACCOUNT_VERIFIED", entityType: "User", entityId: user.id, ipAddress: context.ipAddress, userAgent: context.userAgent });
    return success({ user: publicUser(user) });
  }
  if (request.method === "POST" && path === "/login") {
    const data = await bodyOf(request), verifiedLocation = verifiedLocationOf(data), identifier = normalizeIdentifier(requiredString(data.identifier, "Identifier", 3, 200));
    const password = requiredString(data.password, "Password", 1, 200);
    const portal = requiredString(data.portal, "Portal", 1, 32);
    const expectedRole = ({ client: "CLIENT", "loan-admin": "LOAN_ADMIN", "security-admin": "SECURITY_ADMIN" })[portal];
    if (!expectedRole) throw new HttpError(400, "Portal is invalid.");
    const user = await findUserByIdentifier(db, identifier);
    if (!user) {
      await recordSecurityEvent(db, { eventType: "LOGIN_UNKNOWN_USER", ipAddress: context.ipAddress, userAgent: context.userAgent, metadata: { identifierHint: isEmail(identifier) ? "email" : "phone" } });
      throw new HttpError(401, "Invalid credentials.");
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) throw new HttpError(423, "Account temporarily locked after repeated failures. Try again later.");
    if (!(await bcrypt.compare(password, user.passwordHash))) {
      const policy = await getSecurityPolicy(db), failed = await recordFailedLogin(db, user, policy.maxFailedLoginAttempts, policy.lockoutDurationMinutes);
      await recordSecurityEvent(db, { userId: user.id, eventType: failed.locked ? "ACCOUNT_LOCKED" : "LOGIN_FAILED", severity: failed.locked ? "HIGH" : "MEDIUM", ipAddress: context.ipAddress, userAgent: context.userAgent, metadata: { attempts: failed.attempts } });
      throw new HttpError(401, "Invalid credentials.");
    }
    if (user.role !== expectedRole) {
      await recordSecurityEvent(db, { userId: user.id, eventType: "LOGIN_PORTAL_DENIED", severity: "MEDIUM", ipAddress: context.ipAddress, userAgent: context.userAgent, metadata: { requestedPortal: portal, actualRole: user.role } });
      throw new HttpError(403, "This account must sign in through its assigned portal.");
    }
    if (user.status === "PENDING") throw new HttpError(403, "Verify your account before signing in.");
    if (user.status === "SUSPENDED") throw new HttpError(403, "Your account has been suspended. Contact support.");
    if (user.status === "LOCKED") throw new HttpError(423, "Your account is locked. Contact support.");
    if (user.forcePasswordReset) throw new HttpError(403, "A security administrator requires a password reset. Use Forgot Password before signing in.");
    const policy = await getSecurityPolicy(db), denial = await ipPolicyDenial(db, user.role, context, policy);
    if (denial) { await recordSecurityEvent(db, { userId: user.id, eventType: "ADMIN_IP_POLICY_DENIED", severity: "HIGH", ipAddress: context.ipAddress, metadata: { reason: denial } }); throw new HttpError(403, denial); }
    if (user.role !== "CLIENT" && policy.passwordExpiryDays > 0 && Date.now() - user.passwordChangedAt.getTime() > policy.passwordExpiryDays * 86400000) throw new HttpError(403, "Your admin password has expired. Reset it before signing in.");
    // MFA is temporarily paused for LOAN_ADMIN accounts at the owner's request.
    // This intentionally overrides both the global policy flag and per-user mfaEnabled.
    const mfaRequired = user.role === "LOAN_ADMIN"
      ? false
      : user.role === "SECURITY_ADMIN"
        ? policy.requireMfaForSecurityAdmins
        : false;
    if (user.role !== "CLIENT" && user.role !== "LOAN_ADMIN" && (user.mfaEnabled || mfaRequired)) {
      const mfaContact = user.phone && user.phoneVerified ? { target: user.phone, channel: "WHATSAPP" } : user.email && user.emailVerified ? { target: user.email, channel: "EMAIL" } : null;
      if (!mfaContact) throw new HttpError(403, "Admin MFA requires a verified email address or phone number. Contact support to update your account.");
      const { target, channel } = mfaContact;
      const issued = await issueCode(db, env, { userId: user.id, target, purpose: "ADMIN_MFA", channel, label: "admin sign-in" });
      await recordSecurityEvent(db, { userId: user.id, eventType: "ADMIN_MFA_SENT", severity: "LOW", ipAddress: context.ipAddress, userAgent: context.userAgent, metadata: { delivered: issued.ok } });
      return success({ mfaRequired: true, challenge: await signJwt({ sub: user.id, purpose: "MFA_PENDING", role: user.role, ipHash: await sha256(context.ipAddress) }, env.JWT_ACCESS_SECRET, 300), channel, delivered: issued.ok });
    }
    await saveVerifiedLocation(db, user.id, verifiedLocation);
    Object.assign(user, verifiedLocation, { lastLocationVerifiedAt: nowIso() });
    // Audit location comes from the device GPS fix, not approximate IP geolocation.
    Object.assign(context, { latitude: verifiedLocation.lat, longitude: verifiedLocation.lng, city: verifiedLocation.sector || null, region: verifiedLocation.district || null, country: "RW" });
    const session = await recordLoginSession(db, user, context, env);
    return success({ token: session.token, refreshToken: session.refreshToken, user: publicUser(user) });
  }
  if (request.method === "POST" && path === "/login-mfa") {
    const data = await bodyOf(request), verifiedLocation = verifiedLocationOf(data), challenge = await verifyJwt(requiredString(data.challenge, "Challenge", 20, 5000), env.JWT_ACCESS_SECRET);
    if (challenge.purpose !== "MFA_PENDING" || !challenge.sub || challenge.ipHash !== await sha256(context.ipAddress)) throw new HttpError(400, "MFA challenge is invalid, expired, or from another device. Sign in again.");
    const portal = requiredString(data.portal, "Portal", 1, 32);
    const expectedRole = ({ client: "CLIENT", "loan-admin": "LOAN_ADMIN", "security-admin": "SECURITY_ADMIN" })[portal];
    if (!expectedRole || challenge.role !== expectedRole) throw new HttpError(403, "This account must sign in through its assigned portal.");
    const code = requiredString(data.code, "Code", 4, 10), user = await findUserById(db, challenge.sub);
    if (!user) throw new HttpError(401, "Account no longer exists.");
    if (user.role !== expectedRole) throw new HttpError(403, "This account must sign in through its assigned portal.");
    if (user.status !== "ACTIVE") throw new HttpError(403, `Account is ${user.status.toLowerCase()}.`);
    await consumeCode(db, (user.phone && user.phoneVerified ? user.phone : user.email) ?? "", "ADMIN_MFA", code, user.id);
    const policy = await getSecurityPolicy(db), denial = await ipPolicyDenial(db, user.role, context, policy);
    if (denial) throw new HttpError(403, denial);
    await saveVerifiedLocation(db, user.id, verifiedLocation);
    Object.assign(user, verifiedLocation, { lastLocationVerifiedAt: nowIso() });
    Object.assign(context, { latitude: verifiedLocation.lat, longitude: verifiedLocation.lng, city: verifiedLocation.sector || null, region: verifiedLocation.district || null, country: "RW" });
    const session = await recordLoginSession(db, user, context, env);
    await recordAudit(db, { userId: user.id, actorId: user.id, action: "LOGIN_MFA", entityType: "Session", entityId: session.sessionId, ipAddress: context.ipAddress, country: context.country, region: context.region, city: context.city, latitude: context.latitude, longitude: context.longitude, timezone: context.timezone, deviceInfo: context.deviceInfo, userAgent: context.userAgent, metadata: { locationSource: "device_gps", district: context.region, sector: context.city } });
    return success({ token: session.token, refreshToken: session.refreshToken, user: publicUser(user) });
  }
  if (request.method === "POST" && path === "/refresh") {
    const data = await bodyOf(request), refreshToken = requiredString(data.refreshToken, "Refresh token", 10, 500);
    const session = await findSessionByRefreshHash(db, await sha256(refreshToken));
    if (!session) throw new HttpError(401, "Invalid refresh token.");
    if (session.revokedAt || session.refreshTokenConsumedAt) {
      await revokeUserSessions(db, session.userId, "REFRESH_REUSE");
      await recordSecurityEvent(db, { userId: session.userId, eventType: "REFRESH_TOKEN_REUSE", severity: "HIGH", ipAddress: context.ipAddress, userAgent: context.userAgent });
      throw new HttpError(401, "Session revoked. Please sign in again.");
    }
    if (session.expiresAt < new Date()) throw new HttpError(401, "Session expired. Please sign in again.");
    const user = await findUserById(db, session.userId);
    if (!user || user.status !== "ACTIVE") throw new HttpError(401, "Account is not active.");
    const policy = await getSecurityPolicy(db);
    if (Date.now() - session.lastActivity.getTime() > policy.sessionTimeoutMinutes * 60000) {
      await revokeSession(db, session.sessionId, "IDLE_TIMEOUT"); throw new HttpError(401, "Session expired due to inactivity. Please sign in again.");
    }
    const denial = await ipPolicyDenial(db, user.role, context, policy);
    if (denial) { await revokeSession(db, session.sessionId, "IP_POLICY"); throw new HttpError(403, denial); }
    const next = randomHex(48), nextHash = await sha256(next), timestamp = nowIso(), nextId = crypto.randomUUID();
    const rotated = await db.batch([
      db.prepare("UPDATE RefreshToken SET consumedAt=?,replacedByHash=? WHERE id=? AND consumedAt IS NULL")
        .bind(timestamp,nextHash,session.refreshTokenId),
      db.prepare("INSERT INTO RefreshToken (id,sessionId,tokenHash,createdAt) SELECT ?,?,?,? WHERE changes()=1")
        .bind(nextId,session.sessionId,nextHash,timestamp),
      db.prepare("UPDATE Session SET refreshTokenHash=?,lastActivity=? WHERE id=? AND revokedAt IS NULL AND EXISTS (SELECT 1 FROM RefreshToken WHERE id=? AND consumedAt=? AND replacedByHash=?)")
        .bind(nextHash,timestamp,session.id,session.refreshTokenId,timestamp,nextHash),
    ]);
    if (rotated.some((result) => Number(result?.meta?.changes ?? 0) !== 1)) {
      await revokeUserSessions(db, session.userId, "REFRESH_REUSE");
      await recordSecurityEvent(db, { userId: session.userId, eventType: "REFRESH_TOKEN_REUSE", severity: "HIGH", ipAddress: context.ipAddress, userAgent: context.userAgent });
      throw new HttpError(401, "Refresh token was already used. Please sign in again.");
    }
    const token = await signJwt({ sub: user.id, role: user.role, email: user.email ?? user.phone ?? "", sid: session.sessionId }, env.JWT_ACCESS_SECRET, Number(env.ACCESS_TOKEN_TTL ?? 900));
    return success({ token, refreshToken: next });
  }
  if (request.method === "POST" && path === "/logout") {
    const auth = await authenticate(request, env, false);
    await revokeSession(db, auth.session.sessionId, "LOGOUT");
    await recordAudit(db, { userId: auth.user.id, actorId: auth.user.id, action: "LOGOUT", entityType: "Session", entityId: auth.session.sessionId, ipAddress: context.ipAddress, userAgent: context.userAgent });
    return success({ loggedOut: true });
  }
  if (request.method === "GET" && path === "/me") {
    const auth = await authenticate(request, env);
    const policy = await getSecurityPolicy(db);
    return success({ user: publicUser(auth.user), idleTimeoutMs: policy.sessionTimeoutMinutes * 60000 });
  }
  if (request.method === "POST" && path === "/forgot-password") {
    const data = await bodyOf(request), target = normalizeIdentifier(requiredString(data.target, "Target", 3, 200));
    const generic = { requested: true, message: "If that contact is registered, a recovery code has been sent." };
    const user = await findUserByIdentifier(db, target);
    if (!user) return success(generic);
    const loginContact = user.email === target || user.phone === target;
    const recovery = await findRecoveryContact(db, user.id, target);
    if (!loginContact && !recovery) {
      await recordSecurityEvent(db, { userId: user.id, eventType: "RECOVERY_UNKNOWN_TARGET", severity: "MEDIUM", ipAddress: context.ipAddress, metadata: { targetHint: isEmail(target) ? "email" : "phone" } });
      return success(generic);
    }
    const channel = isEmail(target) ? "EMAIL" : "WHATSAPP";
    await issueCode(db, env, { userId: user.id, target, purpose: "PASSWORD_RECOVERY", channel, label: "password recovery" });
    await recordSecurityEvent(db, { userId: user.id, eventType: "RECOVERY_CODE_SENT", severity: "LOW", ipAddress: context.ipAddress });
    return success(generic);
  }
  if (request.method === "POST" && path === "/reset-password") {
    const data = await bodyOf(request), target = normalizeIdentifier(requiredString(data.target, "Target", 3, 200));
    const code = requiredString(data.code, "Code", 4, 10), password = requiredString(data.newPassword, "New password", 8, 200);
    const policy = await getSecurityPolicy(db); await assertPasswordPolicy(password, policy);
    const record = await consumeCode(db, target, "PASSWORD_RECOVERY", code);
    const user = record.userId ? await findUserById(db, record.userId) : null;
    if (!user) throw new HttpError(400, "Recovery code is not linked to an account.");
    await db.prepare("UPDATE User SET passwordHash = ?, passwordChangedAt = ?, forcePasswordReset = 0, failedLoginCount = 0, lockedUntil = NULL, updatedAt = ? WHERE id = ?")
      .bind(await bcrypt.hash(password, 10), nowIso(), nowIso(), user.id).run();
    await revokeUserSessions(db, user.id, "PASSWORD_RESET");
    await recordSecurityEvent(db, { userId: user.id, eventType: "PASSWORD_RESET", severity: "HIGH", ipAddress: context.ipAddress, userAgent: context.userAgent });
    const notifId = newId();
    await db.prepare("INSERT INTO Notification (id,userId,title,message,type,read,createdAt) VALUES (?,?,?,?,?,0,?)")
      .bind(notifId, user.id, "Password changed", "Your Speed Credit password was reset. If this was not you, contact support immediately.", "INFO", nowIso()).run();
    await queueNotificationDeliveries(db, notifId, user.id);
    return success({ reset: true });
  }
  if (request.method === "POST" && path === "/change-password") {
    const auth = await authenticate(request, env), data = await bodyOf(request);
    const currentPassword = requiredString(data.currentPassword, "Current password", 1, 200), password = requiredString(data.newPassword, "New password", 8, 200);
    const policy = await getSecurityPolicy(db); await assertPasswordPolicy(password, policy);
    if (!(await bcrypt.compare(currentPassword, auth.user.passwordHash))) {
      await recordSecurityEvent(db, { userId: auth.user.id, eventType: "PASSWORD_CHANGE_FAILED", severity: "MEDIUM", ipAddress: context.ipAddress });
      throw new HttpError(401, "Current password is incorrect.");
    }
    if (auth.user.role === "LOAN_ADMIN") {
      if (await findPendingPasswordChangeRequest(db, auth.user.id)) throw new HttpError(409, "A password change request is already awaiting security approval.");
      const created = await createPasswordChangeRequest(db, auth.user.id, auth.user.id, "Loan admin self-service change requires security approval.");
      await notifySecurityAdmins(db, auth.user);
      await recordAudit(db, { userId: auth.user.id, actorId: auth.user.id, action: "PASSWORD_CHANGE_REQUESTED", entityType: "PasswordChangeRequest", entityId: created.id, ipAddress: context.ipAddress, userAgent: context.userAgent });
      return success({ pendingApproval: true, requestId: created.id }, 202);
    }
    await db.prepare("UPDATE User SET passwordHash = ?, passwordChangedAt = ?, updatedAt = ? WHERE id = ?")
      .bind(await bcrypt.hash(password, 10), nowIso(), nowIso(), auth.user.id).run();
    await recordAudit(db, { userId: auth.user.id, actorId: auth.user.id, action: "PASSWORD_CHANGED", entityType: "User", entityId: auth.user.id, ipAddress: context.ipAddress, userAgent: context.userAgent });
    return success({ changed: true });
  }
  throw new HttpError(404, "Endpoint not found.");
}

export async function handleAuthRequest(request, env, path) {
  try { return await routeAuth(request, env, path); }
  catch (error) { return failure(error); }
}

/** Reusable server-side authorization guard for the remaining Worker route modules. */
export async function requireRoles(request, env, roles, touch = true) {
  const auth = await authenticate(request, env, touch);
  if (!roles.includes(auth.user.role)) {
    await recordSecurityEvent(env.DB, { userId: auth.user.id, actorId: auth.user.id, eventType: "ROLE_DENIED", severity: "MEDIUM", ipAddress: auth.context.ipAddress, userAgent: auth.context.userAgent, resource: new URL(request.url).pathname, metadata: { needed: roles, has: auth.user.role } });
    throw new HttpError(403, "Insufficient permissions.");
  }
  return auth;
}
