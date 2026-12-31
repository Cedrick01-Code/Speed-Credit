import { authenticate, requireRoles, issueCode, consumeCode } from "./auth.js";
import { toPdf } from "./reports.js";
import { recordAudit } from "./security-db.js";
import { queueNotificationDeliveries } from "./delivery.js";

const enc = new TextEncoder();
const iso = (v = new Date()) => v instanceof Date ? v.toISOString() : v;
const uid = () => crypto.randomUUID();
class RouteError extends Error { constructor(status, message) { super(message); this.status = status; } }
const safe = (value) => JSON.stringify(value, (_k, v) => typeof v === "bigint" ? Number(v) : v instanceof Date ? v.toISOString() : v);
function ok(data, status = 200) { return new Response(safe({ status: "success", data }), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } }); }
function fail(error) { const status = Number.isInteger(error?.status) ? error.status : 500; return new Response(JSON.stringify({ status: "error", message: status === 500 ? "Internal server error." : error.message }), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } }); }
async function readBody(request) { try { return await request.json(); } catch { throw new RouteError(400, "Invalid JSON request body."); } }
function str(v, name, min = 1, max = 500) { if (typeof v !== "string" || v.trim().length < min || v.length > max) throw new RouteError(400, name + " is invalid."); return v.trim(); }
function positiveMoney(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0 || !Number.isSafeInteger(Math.round(n))) throw new RouteError(400, "Amount must be a positive number of Rwandan francs.");
  return BigInt(Math.round(n));
}
function daysBetween(a, b) { return Math.floor((new Date(b).getTime() - new Date(a).getTime()) / 86400000); }
function addPeriods(date, frequency, count) {
  const d = new Date(date);
  if (frequency === "WEEKLY") d.setDate(d.getDate() + count * 7);
  else if (frequency === "BIWEEKLY") d.setDate(d.getDate() + count * 14);
  else d.setMonth(d.getMonth() + count);
  return d;
}
export function installmentsForTerm(months, frequency) {
  const perYear = frequency === "WEEKLY" ? 52 : frequency === "BIWEEKLY" ? 26 : 12;
  return Math.max(1, Math.round(months * perYear / 12));
}
export function buildSchedule({ principal, interestRate, interestMethod, periods, frequency, startDate }) {
  const perYear = frequency === "WEEKLY" ? 52 : frequency === "BIWEEKLY" ? 26 : 12;
  const rate = interestRate / 100 / perYear;
  const base = principal / BigInt(periods);
  const rows = [];
  let allocated = 0n, totalInterest = 0n;
  for (let i = 1; i <= periods; i++) {
    const principalPart = i === periods ? principal - allocated : base;
    const opening = principal - allocated;
    allocated += principalPart;
    const interestPart = BigInt(Math.round(Number(interestMethod === "FLAT" ? principal : opening) * rate));
    totalInterest += interestPart;
    rows.push({
      installmentNumber: i, dueDate: addPeriods(startDate, frequency, i),
      amountDue: principalPart + interestPart, principalAmount: principalPart,
      interestAmount: interestPart, remainingBalance: principalPart + interestPart,
    });
  }
  const expected = principal + totalInterest;
  const sum = rows.reduce((a, r) => a + r.amountDue, 0n);
  if (rows.length && sum !== expected) { const last = rows[rows.length - 1]; const delta = expected - sum; last.amountDue += delta; last.interestAmount += delta; last.remainingBalance += delta; }
  return { rows, totalInterest };
}
function localKyc(input, user) {
  const normalize = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  const digits = (s) => String(s ?? "").replace(/\D/g, "");
  if (!normalize(user.fullName)) return { verified: false, provider: "mock", reference: "LOCAL-MISMATCH", message: "No name on the registered account to verify against." };
  if (normalize(user.fullName) !== normalize(input.fullName)) return { verified: false, provider: "mock", reference: "LOCAL-MISMATCH", message: "Name on the application does not match the registered account." };
  const contactMatches = (input.phone && user.phone && digits(input.phone).endsWith(digits(user.phone).slice(-8))) || (input.email && user.email && input.email.toLowerCase() === user.email.toLowerCase());
  if (!contactMatches) return { verified: false, provider: "mock", reference: "LOCAL-MISMATCH", message: "Contact details do not match the registered account." };
  if (digits(input.nationalId).length < 7) return { verified: false, provider: "mock", reference: "LOCAL-MISMATCH", message: "National ID is not a valid length." };
  return { verified: true, provider: "mock", reference: "MOCK-" + uid(), message: "Applicant identity matches the registered account." };
}
async function runKyc(input, user, env) {
  const local = localKyc(input, user);
  const provider = env.KYC_PROVIDER ?? "mock";
  if (provider === "mock" || !local.verified) return { ...local, provider };
  if (provider !== "smileid") return { verified: false, provider, reference: "UNSUPPORTED", message: "Configured KYC provider is not supported by the Worker." };
  if (!env.KYC_API_URL || !env.KYC_API_KEY) return { verified: false, provider, reference: "CONFIG-MISSING", message: "KYC provider is not configured." };
  try {
    const res = await fetch(env.KYC_API_URL, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + env.KYC_API_KEY }, body: JSON.stringify({ country: env.KYC_COUNTRY ?? "RW", id_number: input.nationalId, full_name: input.fullName }) });
    const payload = await res.json().catch(() => ({}));
    return { verified: Boolean(payload.success) && res.ok, provider, reference: payload.entry_id ?? "SMILE-" + uid(), message: payload.message ?? (res.ok ? local.message : "KYC provider responded " + res.status + ".") };
  } catch { return { verified: false, provider, reference: "SMILE-" + uid(), message: "KYC provider unreachable." }; }
}
async function insertNotification(db, userId, title, message, type = "INFO", loanId = null, entityType = null, entityId = null) {
  const notificationId = uid();
  await db.prepare("INSERT INTO Notification (id,userId,title,message,type,read,loanId,entityType,entityId,createdAt) VALUES (?,?,?,?,?,0,?,?,?,?)")
    .bind(notificationId, userId, title, message, type, loanId, entityType, entityId, iso()).run();
  await queueNotificationDeliveries(db, notificationId, userId);
}
async function notifyRole(db, role, title, message, type, entityType, entityId, loanId = null) {
  const rows = await db.prepare("SELECT id FROM User WHERE role = ? AND status = 'ACTIVE'").bind(role).all();
  for (const user of rows.results ?? []) await insertNotification(db, user.id, title, message, type, loanId, entityType, entityId);
}
function ctxMeta(auth) { return { ipAddress: auth.context.ipAddress, userAgent: auth.context.userAgent, country: auth.context.country, region: auth.context.region, city: auth.context.city, latitude: auth.context.latitude, longitude: auth.context.longitude, timezone: auth.context.timezone, deviceInfo: auth.context.deviceInfo }; }

async function handlePushRoute(request, env, path, userId) {
  const db = env.DB, method = request.method;
  if (method === "GET" && path === "/push/public-key") {
    if (!env.VAPID_PUBLIC_KEY) throw new RouteError(503, "Browser notifications are not configured yet.");
    return ok({ publicKey: env.VAPID_PUBLIC_KEY });
  }
  if (method === "GET" && path === "/push/status") {
    const row = await db.prepare("SELECT COUNT(*) AS total FROM PushSubscription WHERE userId=?").bind(userId).first();
    return ok({ enabled: Number(row?.total ?? 0) > 0, devices: Number(row?.total ?? 0) });
  }
  if (method === "POST" && path === "/push/subscribe") {
    const data = await readBody(request);
    const endpoint = str(data.endpoint, "Push endpoint", 20, 2048);
    let parsed;
    try { parsed = new URL(endpoint); } catch { throw new RouteError(400, "Push endpoint is invalid."); }
    const host = parsed.hostname.toLowerCase();
    const allowedHost = host === "fcm.googleapis.com" || host.endsWith(".push.services.mozilla.com") ||
      host === "push.services.mozilla.com" || host === "web.push.apple.com" ||
      host.endsWith(".notify.windows.com") || host.endsWith(".push.apple.com");
    if (parsed.protocol !== "https:" || !allowedHost || parsed.username || parsed.password) {
      throw new RouteError(400, "Push endpoint provider is not supported.");
    }
    const p256dh = str(data.keys?.p256dh, "Push encryption key", 40, 200);
    const auth = str(data.keys?.auth, "Push authentication key", 16, 100);
    const expirationTime = data.expirationTime == null ? null : Number(data.expirationTime);
    if (expirationTime !== null && !Number.isFinite(expirationTime)) throw new RouteError(400, "Push expiration time is invalid.");
    const timestamp = iso();
    await db.prepare(`INSERT INTO PushSubscription (id,userId,endpoint,p256dh,auth,expirationTime,userAgent,createdAt,updatedAt)
      VALUES (?,?,?,?,?,?,?,?,?)
      ON CONFLICT(endpoint) DO UPDATE SET userId=excluded.userId,p256dh=excluded.p256dh,auth=excluded.auth,
        expirationTime=excluded.expirationTime,userAgent=excluded.userAgent,updatedAt=excluded.updatedAt`)
      .bind(uid(),userId,endpoint,p256dh,auth,expirationTime,data.userAgent ? String(data.userAgent).slice(0,500) : null,timestamp,timestamp).run();
    return ok({ subscribed: true });
  }
  if (method === "DELETE" && path === "/push/subscribe") {
    const data = await readBody(request);
    const endpoint = str(data.endpoint, "Push endpoint", 20, 2048);
    const result = await db.prepare("DELETE FROM PushSubscription WHERE userId=? AND endpoint=?").bind(userId,endpoint).run();
    return ok({ unsubscribed: Number(result.meta?.changes ?? 0) > 0 });
  }
  return null;
}

async function clientRoute(request, env, path) {
  const auth = await authenticate(request, env);
  if (env.API_RATE_LIMITER) { const { success } = await env.API_RATE_LIMITER.limit({ key: `user:${auth.user.id}` }); if (!success) throw new RouteError(429, "Too many requests. Please slow down."); }
  if (auth.user.role !== "CLIENT") throw new RouteError(403, "Client portal only.");
  const db = env.DB, userId = auth.user.id, method = request.method;
  const pushResponse = await handlePushRoute(request, env, path, userId);
  if (pushResponse) return pushResponse;
  if (method === "GET" && path === "/profile") {
    const contacts = await db.prepare("SELECT id,type,value,verified,createdAt FROM RecoveryContact WHERE userId = ? ORDER BY createdAt").bind(userId).all();
    return ok({ id: auth.user.id, fullName: auth.user.fullName, email: auth.user.email, phone: auth.user.phone, nationalId: auth.user.nationalId, address: auth.user.address, status: auth.user.status, role: auth.user.role, emailVerified: auth.user.emailVerified, phoneVerified: auth.user.phoneVerified, createdAt: auth.user.createdAt, lastLoginAt: auth.user.lastLoginAt, firstLoginAt: auth.user.firstLoginAt, recoveryContacts: contacts.results ?? [] });
  }
  if (method === "PUT" && path === "/profile") {
    const data = await readBody(request), fields = [];
    for (const key of ["fullName", "nationalId", "address"]) if (data[key] !== undefined) fields.push([key, str(data[key], key, key === "address" ? 3 : key === "nationalId" ? 5 : 2, 300)]);
    if (!fields.length) throw new RouteError(400, "No profile fields were provided.");
    const sets = fields.map(([key]) => `${key} = ?`).join(", ");
    await db.prepare(`UPDATE User SET ${sets}, updatedAt = ? WHERE id = ?`).bind(...fields.map((x) => x[1]), iso(), userId).run();
    await recordAudit(db, { userId, actorId: userId, action: "PROFILE_UPDATED", entityType: "User", entityId: userId, ...ctxMeta(auth), metadata: { changedFields: fields.map((x) => x[0]) } });
    const updated = await db.prepare("SELECT id,fullName,email,phone,nationalId,address FROM User WHERE id = ?").bind(userId).first();
    return ok(updated);
  }
  if (method === "GET" && path === "/activity/export") {
    const rows = await db.prepare("SELECT action,category,severity,outcome,ipAddress,deviceInfo,userAgent,createdAt FROM AuditLog WHERE userId=? OR actorId=? ORDER BY createdAt DESC LIMIT 250").bind(userId,userId).all();
    const table = {
      title: "My account activity", subtitle: "Recent account security and activity events", generatedAt: iso(),
      columns: [{key:"createdAt",label:"Date"},{key:"action",label:"Activity"},{key:"outcome",label:"Result"},{key:"ipAddress",label:"IP address"},{key:"device",label:"Device"}],
      rows: (rows.results??[]).map(({userAgent,...row})=>({...row,device:row.deviceInfo||userAgent||"Device unavailable"})),
    };
    const pdf = await toPdf(table);
    return new Response(pdf,{status:200,headers:{"content-type":"application/pdf","content-disposition":'attachment; filename="my-account-activity.pdf"',"cache-control":"no-store"}});
  }
  if (method === "GET" && path === "/activity") {
    const rows = await db.prepare("SELECT action,category,severity,outcome,ipAddress,deviceInfo,userAgent,createdAt FROM AuditLog WHERE userId = ? OR actorId = ? ORDER BY createdAt DESC LIMIT 250").bind(userId,userId).all();
    return ok((rows.results ?? []).map(({ userAgent, ...row }) => ({ ...row, deviceInfo: row.deviceInfo || (userAgent ? userAgent.slice(0,180) : "Device unavailable") })));
  }
  if (method === "POST" && path === "/profile/recovery-contact") {
    const data = await readBody(request), type = data.type;
    if (!["EMAIL","PHONE"].includes(type)) throw new RouteError(400,"Contact type is invalid.");
    const value = str(data.value,"Contact value",5,254);
    if (type === "EMAIL" && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(value)) throw new RouteError(400,"Enter a valid email address.");
    if (type === "PHONE" && !/^\\+?[0-9 ()-]{7,20}$/.test(value)) throw new RouteError(400,"Enter a valid phone number.");
    const exists = await db.prepare("SELECT id FROM RecoveryContact WHERE userId = ? AND type = ? AND value = ?").bind(userId,type,value).first();
    const contactId = exists?.id ?? uid();
    if (!exists) await db.prepare("INSERT INTO RecoveryContact (id,userId,type,value,verified,createdAt) VALUES (?,?,?,?,0,?)").bind(contactId,userId,type,value,iso()).run();
    const issued = await issueCode(db,env,{userId,target:value,purpose:"SIGNUP_VERIFICATION",channel:type === "EMAIL" ? "EMAIL" : "WHATSAPP",label:"recovery contact verification"});
    const contact = await db.prepare("SELECT id,type,value,verified,createdAt FROM RecoveryContact WHERE id = ?").bind(contactId).first();
    return ok({ contact, delivered: issued.ok },201);
  }
  if (method === "POST" && path === "/recovery-contact/verify") {
    const data = await readBody(request), value = str(data.value,"Contact value",5,254), code = str(data.code,"Code",4,10);
    const record = await consumeCode(db,value,"SIGNUP_VERIFICATION",code,userId);
    if (record.userId !== userId) throw new RouteError(403,"Verification code does not belong to this account.");
    const updated = await db.prepare("UPDATE RecoveryContact SET verified=1 WHERE userId=? AND value=?").bind(userId,value).run();
    return ok({ verified: Number(updated.meta?.changes ?? 0) > 0 });
  }
  if (method === "POST" && path === "/profile/contact-change/request") {
    const data = await readBody(request), type = data.type, value = str(data.value,"Contact value",5,254);
    if (!["EMAIL","PHONE"].includes(type)) throw new RouteError(400,"Contact type is invalid.");
    if (type === "EMAIL" && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(value)) throw new RouteError(400,"Enter a valid email address.");
    if (type === "PHONE" && !/^\\+?[0-9 ()-]{7,20}$/.test(value)) throw new RouteError(400,"Enter a valid phone number.");
    const current = type === "EMAIL" ? auth.user.phone : auth.user.email;
    const currentVerified = type === "EMAIL" ? auth.user.phoneVerified : auth.user.emailVerified;
    if (!current || !currentVerified) throw new RouteError(400,`A verified ${type === "EMAIL" ? "phone" : "email"} contact is required to change this contact.`);
    const collision = await db.prepare("SELECT id FROM User WHERE id != ? AND " + (type === "EMAIL" ? "email = ?" : "phone = ?") + " LIMIT 1").bind(userId,type === "EMAIL" ? value.toLowerCase() : value).first();
    if (collision) throw new RouteError(409,"That contact is already linked to another account.");
    const issued = await issueCode(db,env,{userId,target:current,purpose:"CONTACT_CHANGE",channel:type === "EMAIL" ? "WHATSAPP" : "EMAIL",label:`${type.toLowerCase()} change verification`});
    return ok({ requested:true, delivered:issued.ok, verifiedVia:type === "EMAIL" ? "existing phone" : "existing email" });
  }
  if (method === "POST" && path === "/profile/contact-change/confirm") {
    const data = await readBody(request), type = data.type, value = str(data.value,"Contact value",5,254), code = str(data.code,"Code",4,10);
    if (!["EMAIL","PHONE"].includes(type)) throw new RouteError(400,"Contact type is invalid.");
    const old = type === "EMAIL" ? auth.user.phone : auth.user.email;
    const verified = type === "EMAIL" ? auth.user.phoneVerified : auth.user.emailVerified;
    if (!old || !verified) throw new RouteError(400,"The existing verification contact is unavailable.");
    const record = await consumeCode(db,old,"CONTACT_CHANGE",code,userId);
    if (record.userId !== userId) throw new RouteError(403,"Verification code does not belong to this account.");
    const collision = await db.prepare("SELECT id FROM User WHERE id != ? AND " + (type === "EMAIL" ? "email = ?" : "phone = ?") + " LIMIT 1").bind(userId,type === "EMAIL" ? value.toLowerCase() : value).first();
    if (collision) throw new RouteError(409,"That contact is already linked to another account.");
    const newValue = type === "EMAIL" ? value.toLowerCase() : value;
    await db.prepare(`UPDATE User SET ${type === "EMAIL" ? "email" : "phone"}=?,${type === "EMAIL" ? "emailVerified" : "phoneVerified"}=0,updatedAt=? WHERE id=?`).bind(newValue,iso(),userId).run();
    await recordAudit(db,{userId,actorId:userId,action:"PRIMARY_CONTACT_CHANGED",entityType:"User",entityId:userId,...ctxMeta(auth),metadata:{type}});
    const issued = await issueCode(db,env,{userId,target:newValue,purpose:"SIGNUP_VERIFICATION",channel:type === "EMAIL" ? "EMAIL" : "WHATSAPP",label:"new contact verification"});
    const updated = await db.prepare("SELECT email,phone FROM User WHERE id=?").bind(userId).first();
    return ok({changed:true,email:updated.email,phone:updated.phone,verificationSent:issued.ok});
  }
  if (method === "POST" && path === "/profile/contact-change/verify-new") {
    const data = await readBody(request), type = data.type, code = str(data.code,"Code",4,10);
    if (!["EMAIL","PHONE"].includes(type)) throw new RouteError(400,"Contact type is invalid.");
    const target = type === "EMAIL" ? auth.user.email : auth.user.phone;
    if (!target) throw new RouteError(400,"There is no contact to verify.");
    const record = await consumeCode(db,target,"SIGNUP_VERIFICATION",code,userId);
    if (record.userId !== userId) throw new RouteError(403,"Verification code does not belong to this account.");
    await db.prepare(`UPDATE User SET ${type === "EMAIL" ? "emailVerified" : "phoneVerified"}=1,updatedAt=? WHERE id=?`).bind(iso(),userId).run();
    return ok({verified:true});
  }
  if (method === "GET" && path === "/dashboard") {
    const [aggregates, clients, overdue, disbursements] = await Promise.all([
      db.prepare("SELECT status,COUNT(*) AS count,SUM(principalAmount) AS principal,SUM(outstandingBalance) AS outstanding,SUM(totalPaid) AS repaid,SUM(totalInterest) AS interest,SUM(totalPenalties) AS penalties FROM Loan GROUP BY status").all(),
      db.prepare("SELECT COUNT(*) AS total FROM User WHERE role='CLIENT'").first(),
      db.prepare("SELECT COUNT(DISTINCT loanId) AS total FROM LoanSchedule WHERE status='OVERDUE'").first(),
      db.prepare("SELECT COALESCE(SUM(amount),0) AS total FROM LoanTransaction WHERE type='DISBURSEMENT'").first(),
    ]);
    const rows = aggregates.results ?? [], sum = (field) => rows.reduce((n,r) => n + Number(r[field] ?? 0),0);
    const byStatus = (status) => rows.find((r) => r.status === status);
    return ok({
      totalClients:Number(clients?.total ?? 0),
      activeLoans:Number(byStatus("ACTIVE")?.count ?? 0),
      pendingLoans:["APPROVED","PENDING_REVIEW","APPLICATION"].reduce((n,s) => n + Number(byStatus(s)?.count ?? 0),0),
      completedLoans:Number(byStatus("COMPLETED")?.count ?? 0),
      overdueLoans:Number(overdue?.total ?? 0),
      totalLoaned:sum("principal"),totalRepaid:sum("repaid"),totalOutstanding:sum("outstanding"),
      totalInterest:sum("interest"),totalPenalties:sum("penalties"),
      disbursements:Number(disbursements?.total ?? 0),
    });
  }
  if (method === "GET" && path === "/clients") {
    const search = new URL(request.url).searchParams.get("search") ?? "", pattern = `%${search}%`;
    const rows = await db.prepare(`SELECT u.id,u.fullName,u.email,u.phone,u.nationalId,u.address,u.status,u.createdAt,u.lastLoginAt,u.firstLoginAt,
      (SELECT COUNT(*) FROM Loan l WHERE l.clientId=u.id) AS loanCount
      FROM User u WHERE u.role='CLIENT' AND (?='' OR u.fullName LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)
      ORDER BY u.createdAt DESC LIMIT 500`).bind(search,pattern,pattern,pattern).all();
    return ok((rows.results ?? []).map((r) => { const {loanCount,...user}=r; return {...user,_count:{loans:Number(loanCount)}}; }));
  }
  const clientDetail = path.match(/^\/clients\/([^/]+)$/);
  if (method === "GET" && clientDetail) {
    const clientId = decodeURIComponent(clientDetail[1]);
    const client = await db.prepare("SELECT id,fullName,email,phone,nationalId,address,status,createdAt,lastLoginAt,suspensionReason,suspendedAt FROM User WHERE id=? AND role='CLIENT'").bind(clientId).first();
    if (!client) throw new RouteError(404,"Client not found.");
    const [loans, payments, applications] = await Promise.all([
      db.prepare("SELECT * FROM Loan WHERE clientId=? ORDER BY createdAt DESC").bind(clientId).all(),
      db.prepare("SELECT * FROM PaymentSubmission WHERE clientId=? ORDER BY createdAt DESC LIMIT 20").bind(clientId).all(),
      db.prepare("SELECT * FROM LoanApplication WHERE clientId=? ORDER BY createdAt DESC").bind(clientId).all(),
    ]);
    const fullLoans=[];
    for (const loan of loans.results ?? []) {
      const schedules=await db.prepare("SELECT * FROM LoanSchedule WHERE loanId=? ORDER BY installmentNumber").bind(loan.id).all();
      fullLoans.push({...loan,schedules:schedules.results ?? []});
    }
    return ok({...client,loans:fullLoans,paymentSubmissions:payments.results ?? [],applications:applications.results ?? []});
  }
  if (method === "GET" && path === "/applications") {
    const rows = await db.prepare(`SELECT a.*, l.id AS loan_id, l.loanNumber AS loan_number, l.status AS loan_status
      FROM LoanApplication a LEFT JOIN Loan l ON l.applicationId = a.id WHERE a.clientId = ? ORDER BY a.createdAt DESC`).bind(userId).all();
    return ok((rows.results ?? []).map((r) => { const loan = r.loan_id ? { id: r.loan_id, loanNumber: r.loan_number, status: r.loan_status } : null; const { loan_id, loan_number, loan_status, ...application } = r; return { ...application, loan }; }));
  }
  if (method === "POST" && path === "/applications") {
    const data = await readBody(request);
    const fullName = str(data.fullName, "Full name", 3, 200), nationalId = str(data.nationalId, "National ID", 16, 16);
    if (!/^\\d{16}$/.test(nationalId)) throw new RouteError(400, "National ID must contain exactly 16 digits.");
    const address = data.address == null ? null : str(data.address, "Address", 3, 300);
    const phone = data.phone == null ? null : str(data.phone, "Phone", 7, 20);
    const email = data.email == null ? null : str(data.email, "Email", 3, 254).toLowerCase();
    const amount = positiveMoney(data.amount), repaymentPeriod = Number(data.repaymentPeriod);
    const frequency = data.paymentFrequency ?? "MONTHLY";
    if (!Number.isInteger(repaymentPeriod) || repaymentPeriod < 1 || repaymentPeriod > 6) throw new RouteError(400, "Maximum repayment period is 6 months.");
    if (!["WEEKLY", "BIWEEKLY", "MONTHLY"].includes(frequency)) throw new RouteError(400, "Payment frequency is invalid.");
    if (!phone && !email) throw new RouteError(400, "Confirm the phone number or email registered on your account.");
    if (data.purpose != null && (typeof data.purpose !== "string" || data.purpose.length > 400)) throw new RouteError(400, "Purpose is too long.");
    if (auth.user.status !== "ACTIVE") throw new RouteError(403, "Verify your account before applying.");
    const kyc = await runKyc({ fullName, nationalId, phone, email }, auth.user, env);
    const open = await db.prepare("SELECT id,kycStatus FROM LoanApplication WHERE clientId = ? AND status IN ('SUBMITTED','UNDER_REVIEW') LIMIT 1").bind(userId).first();
    if (open && open.kycStatus === "VERIFIED") throw new RouteError(409, "You already have an application under review.");
    const id = uid(), reference = "APP-" + Date.now().toString(36).toUpperCase() + "-" + id.slice(0,5).toUpperCase(), timestamp = iso();
    const status = kyc.verified ? "UNDER_REVIEW" : "REJECTED";
    await db.prepare(`INSERT INTO LoanApplication (id,reference,clientId,fullName,nationalId,phone,email,address,principalAmount,repaymentPeriod,paymentFrequency,purpose,status,kycStatus,kycProvider,kycReference,kycMessage,reviewNote,reviewedAt,createdAt,updatedAt)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(id, reference, userId, fullName, nationalId, phone ?? auth.user.phone, email ?? auth.user.email, address ?? auth.user.address, amount.toString(), repaymentPeriod, frequency, data.purpose ?? null, status, kyc.verified ? "VERIFIED" : "FAILED", kyc.provider, kyc.reference, kyc.message, kyc.verified ? null : "Auto-rejected: " + kyc.message, kyc.verified ? null : timestamp, timestamp, timestamp).run();
    if (!auth.user.nationalId) await db.prepare("UPDATE User SET nationalId = ?, address = COALESCE(?,address), updatedAt = ? WHERE id = ?").bind(nationalId, address, timestamp, userId).run();
    await notifyRole(db, "LOAN_ADMIN", "New loan application: " + reference, `${fullName} applied for RWF ${Number(amount).toLocaleString()} over ${repaymentPeriod} months. Status: ${status}; KYC: ${kyc.verified ? "VERIFIED" : "FAILED - " + kyc.message}`, "LOAN_APPLICATION_SUBMITTED", "LoanApplication", id);
    await recordAudit(db, { userId, actorId: userId, action: "LOAN_APPLICATION_SUBMITTED", entityType: "LoanApplication", entityId: id, ...ctxMeta(auth), metadata: { kycVerified: kyc.verified } });
    const application = await db.prepare("SELECT * FROM LoanApplication WHERE id = ?").bind(id).first();
    return ok({ application, kyc }, 201);
  }
  if (method === "GET" && path === "/loans") {
    const loans = await db.prepare("SELECT * FROM Loan WHERE clientId = ? ORDER BY createdAt DESC").bind(userId).all();
    const out = [];
    for (const loan of loans.results ?? []) {
      const schedules = await db.prepare("SELECT * FROM LoanSchedule WHERE loanId = ? ORDER BY installmentNumber").bind(loan.id).all();
      out.push({ ...loan, schedules: schedules.results ?? [] });
    }
    return ok(out);
  }
  const loanDetail = path.match(/^\/loans\/([^/]+)$/);
  if (method === "GET" && loanDetail) {
    const loanId = decodeURIComponent(loanDetail[1]);
    const loan = await db.prepare("SELECT * FROM Loan WHERE id = ? AND clientId = ?").bind(loanId, userId).first();
    if (!loan) throw new RouteError(404, "Loan not found.");
    const [schedules, transactions] = await Promise.all([
      db.prepare("SELECT * FROM LoanSchedule WHERE loanId = ? ORDER BY installmentNumber").bind(loanId).all(),
      db.prepare("SELECT * FROM LoanTransaction WHERE loanId = ? ORDER BY createdAt ASC").bind(loanId).all(),
    ]);
    return ok({ ...loan, schedules: schedules.results ?? [], transactions: transactions.results ?? [] });
  }
  const eligible = path.match(/^\/loans\/([^/]+)\/eligible-installments$/);
  if (method === "GET" && eligible) {
    const loanId = decodeURIComponent(eligible[1]);
    const loan = await db.prepare("SELECT id FROM Loan WHERE id = ? AND clientId = ?").bind(loanId, userId).first();
    if (!loan) throw new RouteError(404, "Loan not found.");
    const [schedules, pending] = await Promise.all([
      db.prepare("SELECT * FROM LoanSchedule WHERE loanId = ? AND status IN ('DUE','OVERDUE','UPCOMING','PARTIALLY_PAID','PAYMENT_UNDER_REVIEW') ORDER BY installmentNumber").bind(loanId).all(),
      db.prepare("SELECT scheduleId, SUM(amount) AS pendingAmount FROM PaymentSubmission WHERE loanId = ? AND clientId = ? AND status IN ('PENDING_REVIEW','RESUBMITTED') GROUP BY scheduleId").bind(loanId, userId).all(),
    ]);
    const reserved = new Map((pending.results ?? []).map((r) => [r.scheduleId, Number(r.pendingAmount ?? 0)]));
    return ok((schedules.results ?? []).map((s) => ({ id: s.id, paymentNumber: s.installmentNumber, dueDate: s.dueDate, amountDue: Number(s.amountDue), principalAmount: Number(s.principalAmount), interestAmount: Number(s.interestAmount), penaltyAmount: Number(s.penaltyAmount), amountPaid: Number(s.amountPaid), remainingBalance: Number(s.remainingBalance), status: s.status, hasPendingSubmission: (reserved.get(s.id) ?? 0) > 0, pendingAmount: reserved.get(s.id) ?? 0, availableAmount: Number(s.remainingBalance) - (reserved.get(s.id) ?? 0) })));
  }
  if (method === "GET" && path === "/overdue-summary") {
    const rows = await db.prepare(`SELECT s.*, l.loanNumber FROM LoanSchedule s JOIN Loan l ON l.id = s.loanId
      WHERE l.clientId = ? AND s.status = 'OVERDUE' ORDER BY s.dueDate`).bind(userId).all();
    const now = new Date();
    return ok((rows.results ?? []).map((s) => ({ id: s.id, loanId: s.loanId, loanNumber: s.loanNumber, installmentNumber: s.installmentNumber, dueDate: s.dueDate, amountDue: Number(s.amountDue), remainingBalance: Number(s.remainingBalance), penaltyAmount: Number(s.penaltyAmount), status: s.status, daysOverdue: daysBetween(s.dueDate, now) })));
  }
  if (method === "GET" && path === "/notifications") {
    const rows = await db.prepare("SELECT * FROM Notification WHERE userId = ? ORDER BY createdAt DESC LIMIT 100").bind(userId).all();
    return ok((rows.results ?? []).map((r) => ({ ...r, read: Boolean(r.read) })));
  }
  const readOne = path.match(/^\/notifications\/([^/]+)\/read$/);
  if (method === "POST" && readOne) {
    const id = decodeURIComponent(readOne[1]);
    const r = await db.prepare("UPDATE Notification SET read = 1 WHERE id = ? AND userId = ?").bind(id, userId).run();
    if (Number(r.meta?.changes ?? 0) === 0) throw new RouteError(404, "Notification not found.");
    return ok({ read: true });
  }
  if (method === "POST" && path === "/notifications/read-all") {
    const r = await db.prepare("UPDATE Notification SET read = 1 WHERE userId = ? AND read = 0").bind(userId).run();
    return ok({ read: Number(r.meta?.changes ?? 0) });
  }
  const deleteOne = path.match(/^\/notifications\/([^/]+)$/);
  if (method === "DELETE" && deleteOne) {
    const r = await db.prepare("DELETE FROM Notification WHERE id = ? AND userId = ?").bind(decodeURIComponent(deleteOne[1]), userId).run();
    if (Number(r.meta?.changes ?? 0) === 0) throw new RouteError(404, "Notification not found.");
    return ok({ deleted: true });
  }
  throw new RouteError(404, "Endpoint not found.");
}
async function adminRoute(request, env, path) {
  const auth = await requireRoles(request, env, ["LOAN_ADMIN"]);
  if (env.API_RATE_LIMITER) { const { success } = await env.API_RATE_LIMITER.limit({ key: `user:${auth.user.id}` }); if (!success) throw new RouteError(429, "Too many requests. Please slow down."); }
  const db = env.DB, actorId = auth.user.id, method = request.method;
  const pushResponse = await handlePushRoute(request, env, path, actorId);
  if (pushResponse) return pushResponse;
  // Admin notification feed: scope every operation to the authenticated Loan Admin.
  if (method === "GET" && path === "/notifications") {
    const rows = await db.prepare("SELECT * FROM Notification WHERE userId = ? ORDER BY createdAt DESC LIMIT 100").bind(actorId).all();
    return ok((rows.results ?? []).map((r) => ({ ...r, read: Boolean(r.read) })));
  }
  const adminReadOne = path.startsWith("/notifications/") && path.endsWith("/read") ? [null, path.slice("/notifications/".length, -"/read".length)] : null;
  if (method === "POST" && adminReadOne) {
    const result = await db.prepare("UPDATE Notification SET read = 1 WHERE id = ? AND userId = ?").bind(decodeURIComponent(adminReadOne[1]), actorId).run();
    if (Number(result.meta?.changes ?? 0) === 0) throw new RouteError(404, "Notification not found.");
    return ok({ read: true });
  }
  if (method === "POST" && path === "/notifications/read-all") {
    const result = await db.prepare("UPDATE Notification SET read = 1 WHERE userId = ? AND read = 0").bind(actorId).run();
    return ok({ read: Number(result.meta?.changes ?? 0) });
  }
  const adminDeleteOne = path.startsWith("/notifications/") && !path.endsWith("/read") ? [null, path.slice("/notifications/".length)] : null;
  if (method === "DELETE" && adminDeleteOne) {
    const result = await db.prepare("DELETE FROM Notification WHERE id = ? AND userId = ?").bind(decodeURIComponent(adminDeleteOne[1]), actorId).run();
    if (Number(result.meta?.changes ?? 0) === 0) throw new RouteError(404, "Notification not found.");
    return ok({ deleted: true });
  }
  // Admin dashboard aggregates are deliberately served from the same D1 database
  // as the rest of the loan workflow. Keep this route behind the LOAN_ADMIN guard.
  if (method === "GET" && path === "/dashboard") {
    const [aggregates, clients, overdue, disbursements] = await Promise.all([
      db.prepare("SELECT status,COUNT(*) AS count,SUM(principalAmount) AS principal,SUM(outstandingBalance) AS outstanding,SUM(totalPaid) AS repaid,SUM(totalInterest) AS interest,SUM(totalPenalties) AS penalties FROM Loan GROUP BY status").all(),
      db.prepare("SELECT COUNT(*) AS total FROM User WHERE role='CLIENT'").first(),
      db.prepare("SELECT COUNT(DISTINCT loanId) AS total FROM LoanSchedule WHERE status='OVERDUE'").first(),
      db.prepare("SELECT COALESCE(SUM(amount),0) AS total FROM LoanTransaction WHERE type='DISBURSEMENT'").first(),
    ]);
    const rows = aggregates.results ?? [];
    const sum = (field) => rows.reduce((total, row) => total + Number(row[field] ?? 0), 0);
    const byStatus = (status) => rows.find((row) => row.status === status);
    return ok({
      totalClients: Number(clients?.total ?? 0),
      activeLoans: Number(byStatus("ACTIVE")?.count ?? 0),
      pendingLoans: ["APPROVED", "PENDING_REVIEW", "APPLICATION"].reduce((total, status) => total + Number(byStatus(status)?.count ?? 0), 0),
      completedLoans: Number(byStatus("COMPLETED")?.count ?? 0),
      overdueLoans: Number(overdue?.total ?? 0),
      totalLoaned: sum("principal"),
      totalRepaid: sum("repaid"),
      totalOutstanding: sum("outstanding"),
      totalInterest: sum("interest"),
      totalPenalties: sum("penalties"),
      disbursements: Number(disbursements?.total ?? 0),
    });
  }
  if (method === "GET" && path === "/clients") {
    const search = new URL(request.url).searchParams.get("search") ?? "";
    const pattern = `%${search}%`;
    const rows = await db.prepare(`SELECT u.id,u.fullName,u.email,u.phone,u.nationalId,u.address,u.status,u.createdAt,u.lastLoginAt,u.firstLoginAt,
      (SELECT COUNT(*) FROM Loan l WHERE l.clientId=u.id) AS loanCount
      FROM User u
      WHERE u.role='CLIENT' AND (?='' OR u.fullName LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)
      ORDER BY u.createdAt DESC LIMIT 500`).bind(search, pattern, pattern, pattern).all();
    return ok((rows.results ?? []).map((row) => {
      const { loanCount, ...user } = row;
      return { ...user, _count: { loans: Number(loanCount ?? 0) } };
    }));
  }
  if (method === "GET" && path === "/applications") {
    const rows = await db.prepare(`SELECT a.*, u.id AS client_id, u.fullName AS client_fullName, u.email AS client_email, u.phone AS client_phone, u.status AS client_status
      FROM LoanApplication a JOIN User u ON u.id = a.clientId WHERE a.status IN ('SUBMITTED','UNDER_REVIEW') ORDER BY a.createdAt DESC`).all();
    return ok((rows.results ?? []).map((r) => { const client = { id:r.client_id,fullName:r.client_fullName,email:r.client_email,phone:r.client_phone,status:r.client_status }; const {client_id,client_fullName,client_email,client_phone,client_status,...application}=r; return {...application,client}; }));
  }
  if (method === "GET" && path === "/applications/rejected") {
    const rows = await db.prepare(`SELECT a.*, u.id AS client_id, u.fullName AS client_fullName, u.email AS client_email, u.phone AS client_phone, u.status AS client_status
      FROM LoanApplication a JOIN User u ON u.id = a.clientId WHERE a.status = 'REJECTED' ORDER BY a.createdAt DESC LIMIT 100`).all();
    return ok((rows.results ?? []).map((r) => { const client = { id:r.client_id,fullName:r.client_fullName,email:r.client_email,phone:r.client_phone,status:r.client_status }; const {client_id,client_fullName,client_email,client_phone,client_status,...application}=r; return {...application,client}; }));
  }
  const reject = path.match(/^\/applications\/([^/]+)\/reject$/);
  if (method === "POST" && reject) {
    const data = await readBody(request), reason = str(data.reason, "Reason", 3, 2000), id = decodeURIComponent(reject[1]);
    const application = await db.prepare("SELECT * FROM LoanApplication WHERE id = ?").bind(id).first();
    if (!application) throw new RouteError(404, "Application not found.");
    if (application.status === "APPROVED") throw new RouteError(400, "Already approved.");
    const timestamp = iso();
    await db.prepare("UPDATE LoanApplication SET status='REJECTED',reviewNote=?,reviewedBy=?,reviewedAt=?,updatedAt=? WHERE id=?").bind(reason, actorId, timestamp, timestamp, id).run();
    await insertNotification(db, application.clientId, "Loan application rejected", `Your application ${application.reference} was not approved. Reason: ${reason}`, "INFO");
    await recordAudit(db, { userId: application.clientId, actorId, action: "APPLICATION_REJECTED", entityType: "LoanApplication", entityId: id, ...ctxMeta(auth), metadata: { reason } });
    return ok(await db.prepare("SELECT * FROM LoanApplication WHERE id = ?").bind(id).first());
  }
  if (method === "GET" && path === "/loans") {
    const rows = await db.prepare(`SELECT l.*,u.id AS client_id,u.fullName AS client_fullName,u.email AS client_email,u.phone AS client_phone
      FROM Loan l JOIN User u ON u.id=l.clientId ORDER BY l.createdAt DESC`).all();
    return ok((rows.results ?? []).map((r) => { const client={id:r.client_id,fullName:r.client_fullName,email:r.client_email,phone:r.client_phone}; const {client_id,client_fullName,client_email,client_phone,...loan}=r; return {...loan,client}; }));
  }
  const loanDetail = path.match(/^\/loans\/([^/]+)$/);
  if (method === "GET" && loanDetail) {
    const loanId = decodeURIComponent(loanDetail[1]);
    const loan = await db.prepare(`SELECT l.*,u.id AS client_id,u.fullName AS client_fullName,u.email AS client_email,u.phone AS client_phone
      FROM Loan l JOIN User u ON u.id=l.clientId WHERE l.id=?`).bind(loanId).first();
    if (!loan) throw new RouteError(404,"Loan not found.");
    const client={id:loan.client_id,fullName:loan.client_fullName,email:loan.client_email,phone:loan.client_phone};
    const {client_id,client_fullName,client_email,client_phone,...record}=loan;
    const [schedules,transactions,payments,application]=await Promise.all([
      db.prepare("SELECT * FROM LoanSchedule WHERE loanId=? ORDER BY installmentNumber").bind(loanId).all(),
      db.prepare("SELECT * FROM LoanTransaction WHERE loanId=? ORDER BY createdAt ASC").bind(loanId).all(),
      db.prepare("SELECT * FROM PaymentSubmission WHERE loanId=? ORDER BY createdAt DESC").bind(loanId).all(),
      db.prepare("SELECT * FROM LoanApplication WHERE id=?").bind(record.applicationId).first(),
    ]);
    return ok({...record,client,schedules:schedules.results ?? [],transactions:transactions.results ?? [],payments:payments.results ?? [],application});
  }
  const approve = path.match(/^\/applications\/([^/]+)\/approve$/);
  if (method === "POST" && approve) {
    const data = await readBody(request), interestRate = Number(data.interestRate), penaltyRate = Number(data.penaltyRate ?? 0);
    const methodOfInterest = data.interestMethod ?? "REDUCING_BALANCE", frequency = data.paymentFrequency ?? "MONTHLY";
    if (!Number.isFinite(interestRate) || interestRate < 0 || interestRate > 100) throw new RouteError(400, "Interest rate must be between 0 and 100.");
    if (!Number.isFinite(penaltyRate) || penaltyRate < 0 || penaltyRate > 100) throw new RouteError(400, "Penalty rate must be between 0 and 100.");
    if (!["FLAT","REDUCING_BALANCE"].includes(methodOfInterest) || !["WEEKLY","BIWEEKLY","MONTHLY"].includes(frequency)) throw new RouteError(400, "Loan terms are invalid.");
    const applicationId = decodeURIComponent(approve[1]), application = await db.prepare("SELECT * FROM LoanApplication WHERE id = ?").bind(applicationId).first();
    if (!application) throw new RouteError(404, "Application not found.");
    if (application.status === "APPROVED") throw new RouteError(409, "Application already approved.");
    if (application.kycStatus !== "VERIFIED") throw new RouteError(400, "KYC must pass before approval. " + (application.kycMessage ?? ""));
    if (Number(application.repaymentPeriod) > 6) throw new RouteError(400, "Maximum repayment period is 6 months.");
    const existing = await db.prepare("SELECT id FROM Loan WHERE applicationId = ?").bind(applicationId).first();
    if (existing) throw new RouteError(409, "A loan was already created from this application.");
    const start = data.startDate ? new Date(data.startDate) : new Date();
    if (!Number.isFinite(start.getTime())) throw new RouteError(400, "Start date is invalid.");
    const principal = BigInt(application.principalAmount), periods = installmentsForTerm(Number(application.repaymentPeriod), frequency);
    const { rows, totalInterest } = buildSchedule({ principal, interestRate, interestMethod: methodOfInterest, periods, frequency, startDate: start });
    const timestamp = iso(), loanId = uid(), year = start.getUTCFullYear();
    const countRow = await db.prepare("SELECT COUNT(*) AS total FROM Loan WHERE createdAt >= ? AND createdAt < ?").bind(`${year}-01-01T00:00:00.000Z`, `${year+1}-01-01T00:00:00.000Z`).first();
    const loanNumber = `SC-${year}-${String(Number(countRow?.total ?? 0)+1).padStart(4,"0")}-${loanId.slice(0,4).toUpperCase()}`;
    const batch = [
      db.prepare("UPDATE LoanApplication SET status='APPROVED',reviewedBy=?,reviewedAt=?,updatedAt=? WHERE id=? AND status!='APPROVED' AND kycStatus='VERIFIED'").bind(actorId,timestamp,timestamp,applicationId),
      db.prepare(`INSERT INTO Loan (id,loanNumber,clientId,applicationId,principalAmount,interestRate,interestMethod,repaymentPeriod,paymentFrequency,penaltyRate,startDate,endDate,status,totalInterest,totalPenalties,totalPaid,outstandingBalance,approvedBy,approvedAt,createdAt,updatedAt)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,?,'APPROVED',?,0,0,?,?,?, ?,? WHERE changes() = 1`)
        .bind(loanId,loanNumber,application.clientId,applicationId,principal.toString(),interestRate,methodOfInterest,application.repaymentPeriod,frequency,penaltyRate,iso(start),iso(rows[rows.length-1].dueDate),totalInterest.toString(),(principal+totalInterest).toString(),actorId,timestamp,timestamp,timestamp),
      ...rows.map((r) => db.prepare(`INSERT INTO LoanSchedule (id,loanId,installmentNumber,dueDate,amountDue,principalAmount,interestAmount,penaltyAmount,amountPaid,remainingBalance,status,createdAt,updatedAt)
        SELECT ?,?,?,?,?,?,?,0,0,?,'UPCOMING',?,? WHERE EXISTS (SELECT 1 FROM Loan WHERE id = ?)`)
        .bind(uid(),loanId,r.installmentNumber,iso(r.dueDate),r.amountDue.toString(),r.principalAmount.toString(),r.interestAmount.toString(),r.amountDue.toString(),timestamp,timestamp,loanId)),
    ];
    const results = await db.batch(batch);
    if (Number(results?.[0]?.meta?.changes ?? 0) !== 1) throw new RouteError(409, "Application changed while approval was being processed. Refresh and try again.");
    await insertNotification(db, application.clientId, "Loan approved", `Loan ${loanNumber} for RWF ${Number(principal).toLocaleString()} is approved at ${interestRate}% over ${application.repaymentPeriod} periods.`, "LOAN_APPROVED", loanId);
    await recordAudit(db, { userId: application.clientId, actorId, action: "LOAN_APPROVED", entityType: "Loan", entityId: loanId, ...ctxMeta(auth), metadata: { interestRate, penaltyRate } });
    const loan = await db.prepare("SELECT * FROM Loan WHERE id = ?").bind(loanId).first();
    const schedules = await db.prepare("SELECT * FROM LoanSchedule WHERE loanId = ? ORDER BY installmentNumber").bind(loanId).all();
    return ok({ ...loan, schedules: schedules.results ?? [] }, 201);
  }
  const disburse = path.match(/^\/loans\/([^/]+)\/disburse$/);
  if (method === "POST" && disburse) {
    const loanId = decodeURIComponent(disburse[1]), loan = await db.prepare("SELECT * FROM Loan WHERE id = ?").bind(loanId).first();
    if (!loan) throw new RouteError(404, "Loan not found.");
    if (loan.status !== "APPROVED") throw new RouteError(400, "Only an approved, undisbursed loan can be disbursed.");
    const timestamp = iso();
    const results = await db.batch([
      db.prepare("UPDATE Loan SET status='ACTIVE',disbursedAt=?,disbursedBy=?,updatedAt=? WHERE id=? AND status='APPROVED'").bind(timestamp,actorId,timestamp,loanId),
      db.prepare(`INSERT INTO LoanTransaction (id,loanId,type,amount,reference,reason,idempotencyKey,createdBy,createdAt)
        SELECT ?,?,'DISBURSEMENT',?,?,?, ?,?,? WHERE changes() = 1`)
        .bind(uid(),loanId,String(loan.principalAmount),`DISB-${loan.loanNumber}`,"Loan funds released",`disburse:${loanId}`,actorId,timestamp),
    ]);
    if (Number(results?.[0]?.meta?.changes ?? 0) !== 1) throw new RouteError(409, "Loan was already disbursed. Refresh and try again.");
    await insertNotification(db, loan.clientId, "Loan disbursed", `RWF ${Number(loan.principalAmount).toLocaleString()} for ${loan.loanNumber} has been released.`, "LOAN_APPROVED", loanId);
    await recordAudit(db, { userId: loan.clientId, actorId, action: "LOAN_DISBURSED", entityType: "Loan", entityId: loanId, ...ctxMeta(auth) });
    return ok(await db.prepare("SELECT * FROM Loan WHERE id = ?").bind(loanId).first());
  }
  throw new RouteError(404, "Endpoint not found.");
}
export async function handleLoanRequest(request, env, prefix) {
  try {
    const path = new URL(request.url).pathname.slice(prefix.length) || "/";
    return prefix === "/api/v1/client" ? await clientRoute(request, env, path) : await adminRoute(request, env, path);
  } catch (error) { return fail(error); }
}
