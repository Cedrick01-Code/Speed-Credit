import bcrypt from "bcryptjs";
import { requireRoles } from "./auth.js";
import { getSecurityPolicy, recordAudit, recordSecurityEvent } from "./security-db.js";
import { queueNotificationDeliveries } from "./delivery.js";

const uid=()=>crypto.randomUUID(), now=()=>new Date().toISOString();
class SecurityError extends Error{constructor(status,message){super(message);this.status=status;}}
const ok=(data,status=200)=>new Response(JSON.stringify({status:"success",data},(_k,v)=>typeof v==="bigint"?Number(v):v),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const fail=(e)=>{const status=Number.isInteger(e?.status)?e.status:500;return new Response(JSON.stringify({status:"error",message:status===500?"Security service failed.":e.message}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});};
async function body(request){try{return await request.json();}catch{throw new SecurityError(400,"Invalid JSON body.");}}
function str(v,name,min=1,max=1000){if(typeof v!=="string"||v.trim().length<min||v.length>max)throw new SecurityError(400,name+" is invalid.");return v.trim();}
function int(v,name,min,max){const n=Number(v);if(!Number.isInteger(n)||n<min||n>max)throw new SecurityError(400,name+" is invalid.");return n;}
function ipAsBigInt(value){
 let ip=String(value).replace(/^::ffff:/i,"").split("%")[0];
 if(/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)){
  const p=ip.split(".").map(Number);if(p.some(x=>x<0||x>255))return null;
  return {bits:32,value:p.reduce((a,x)=>(a<<8n)|BigInt(x),0n)};
 }
 if(ip.includes(".")){
  const i=ip.lastIndexOf(":");const v4=ip.slice(i+1).split(".").map(Number);
  if(v4.length!==4||v4.some(x=>!Number.isInteger(x)||x<0||x>255))return null;
  const hi=((v4[0]<<8)|v4[1]).toString(16),lo=((v4[2]<<8)|v4[3]).toString(16);
  ip=ip.slice(0,i+1)+hi+":"+lo;
 }
 const parts=ip.toLowerCase().split("::");if(parts.length>2)return null;
 const left=parts[0]?parts[0].split(":"):[],right=parts.length===2&&parts[1]?parts[1].split(":"):[];
 const expanded=parts.length===2?[...left,...Array(8-left.length-right.length).fill("0"),...right]:left;
 if(expanded.length!==8||expanded.some(x=>! /^[0-9a-f]{1,4}$/.test(x)))return null;
 return {bits:128,value:expanded.reduce((a,x)=>(a<<16n)|BigInt("0x"+x),0n)};
}
export function ipMatchesRule(ipAddress,ipOrCidr){
 const [network,prefixText]=String(ipOrCidr).split("/"),ip=ipAsBigInt(ipAddress),base=ipAsBigInt(network);
 if(!ip||!base||ip.bits!==base.bits)return false;
 if(prefixText===undefined)return ip.value===base.value;
 const prefix=Number(prefixText);if(!Number.isInteger(prefix)||prefix<0||prefix>ip.bits)return false;
 const shift=BigInt(ip.bits-prefix);return (ip.value>>shift)===(base.value>>shift);
}
function csvCell(v){return '"'+String(v??"").replace(/"/g,'""')+'"';}
async function notify(db,userId,title,message,type="INFO"){
 const notificationId=uid();
 await db.prepare("INSERT INTO Notification (id,userId,title,message,type,read,createdAt) VALUES (?,?,?,?,?,0,?)").bind(notificationId,userId,title,message,type,now()).run();
 await queueNotificationDeliveries(db,notificationId,userId);
}
async function audit(ctx,db,actorId,action,entityType,entityId,metadata){
 await recordAudit(db,{actorId,action,entityType,entityId,ipAddress:ctx.ipAddress,userAgent:ctx.userAgent,country:ctx.country,region:ctx.region,city:ctx.city,latitude:ctx.latitude,longitude:ctx.longitude,timezone:ctx.timezone,deviceInfo:ctx.deviceInfo,metadata});
}
async function sendWhatsapp(env,path,method="GET"){
 if(!env.WHATSAPP_SERVICE_URL||!env.WHATSAPP_SERVICE_SECRET)throw new SecurityError(503,"WhatsApp service is not configured.");
 const response=await fetch(env.WHATSAPP_SERVICE_URL.replace(/\/$/,"")+path,{method,headers:{authorization:"Bearer "+env.WHATSAPP_SERVICE_SECRET,"content-type":"application/json"},signal:AbortSignal.timeout(12000)});
 const payload=await response.json().catch(()=>({}));
 if(!response.ok)throw new SecurityError(response.status===401?502:response.status,payload.message??"WhatsApp service unavailable.");
 return payload.data??payload;
}
const BACKUP_FORMAT="speed-credit-database-backup";
const BACKUP_VERSION=2;
const BACKUP_SCHEMA_SIGNATURE="speed-credit-d1-schema-v1";
const BACKUP_TABLES=["User","RecoveryContact","Session","VerificationCode","LoanApplication","Loan","LoanSchedule","PaymentSubmission","LoanTransaction","Notification","NotificationDelivery","ReminderLog","AuditLog","SecurityPolicy","IpAccessRule","SecurityEvent","PasswordChangeRequest","ClientMessage","ClientMessageReply","IdempotencyKey","FileRecord"];
const DELETE_ORDER=["ClientMessageReply","ClientMessage","NotificationDelivery","ReminderLog","PaymentSubmission","LoanTransaction","LoanSchedule","Loan","LoanApplication","FileRecord","IdempotencyKey","PasswordChangeRequest","Session","RecoveryContact","VerificationCode","Notification","AuditLog","SecurityEvent","IpAccessRule","SecurityPolicy","User"];
const INSERT_ORDER=["User","RecoveryContact","Session","LoanApplication","Loan","LoanSchedule","PaymentSubmission","LoanTransaction","Notification","NotificationDelivery","ReminderLog","AuditLog","SecurityPolicy","IpAccessRule","SecurityEvent","PasswordChangeRequest","ClientMessage","ClientMessageReply","IdempotencyKey","FileRecord"];
async function createD1Backup(db){
 const data={};
 for(const table of BACKUP_TABLES){
  if(table==="VerificationCode"){data[table]=[];continue;}
  const result=await db.prepare("SELECT * FROM "+table).all();
  data[table]=result.results??[];
 }
 const createdAt=now(),date=createdAt.replace(/[:.]/g,"-").replace(/Z$/,"Z");
 const snapshot={format:BACKUP_FORMAT,version:BACKUP_VERSION,schemaSignature:BACKUP_SCHEMA_SIGNATURE,createdAt,data,notes:["Database records only; Cloudinary file bytes and environment secrets are not included.","One-time verification codes are intentionally omitted."]};
 return {filename:"speed-credit-backup-"+date+".json",body:JSON.stringify(snapshot,(_k,v)=>typeof v==="bigint"?v.toString():v)};
}
async function restoreD1Backup(db,content,actor){
 let snapshot;try{snapshot=JSON.parse(content);}catch{throw new SecurityError(400,"The uploaded file is not valid JSON.");}
 if(!snapshot||snapshot.format!==BACKUP_FORMAT||snapshot.version!==BACKUP_VERSION||snapshot.schemaSignature!==BACKUP_SCHEMA_SIGNATURE||!snapshot.data||typeof snapshot.data!=="object")throw new SecurityError(400,"This backup is invalid or does not match the current D1 schema.");
 const incoming=Object.keys(snapshot.data);
 if(incoming.length!==BACKUP_TABLES.length||incoming.some(name=>!BACKUP_TABLES.includes(name)))throw new SecurityError(400,"Backup is missing database tables or contains unknown tables.");
 for(const table of BACKUP_TABLES)if(!Array.isArray(snapshot.data[table]))throw new SecurityError(400,"Backup table "+table+" is invalid.");
 const users=snapshot.data.User;
 const activeAdmins=users.filter(u=>u.role==="SECURITY_ADMIN"&&u.status==="ACTIVE");
 if(!activeAdmins.some(u=>u.id===actor.id)||activeAdmins.length===0)throw new SecurityError(400,"Backup must contain your current account as an active security administrator.");
 const importedCounts={},normalized={},schemas={};let sessionsRevoked=0,codesDiscarded=snapshot.data.VerificationCode.length;
 for(const table of BACKUP_TABLES){
  if(table==="VerificationCode"){normalized[table]=[];importedCounts[table]=0;continue;}
  const info=await db.prepare("PRAGMA table_info('"+table+"')").all();
  const columns=(info.results??[]).map(row=>row.name);schemas[table]=columns;
  normalized[table]=snapshot.data[table].map((record)=>{
   if(!record||typeof record!=="object"||Array.isArray(record))throw new SecurityError(400,"Backup contains an invalid "+table+" record.");
   for(const key of Object.keys(record))if(!columns.includes(key))throw new SecurityError(400,"Backup has an unsupported field in "+table+".");
   const row={};for(const column of columns)row[column]=record[column]===undefined?null:record[column];
   return row;
  });
  if(table==="Session"){
   sessionsRevoked=normalized[table].length;
   for(const session of normalized[table]){session.revokedAt=now();session.revokeReason="BACKUP_RESTORE";}
  }
  importedCounts[table]=normalized[table].length;
 }
 const total=Object.values(importedCounts).reduce((sum,count)=>sum+count,0);
 if(total===0)throw new SecurityError(400,"Cannot restore an empty backup.");
 const statements=DELETE_ORDER.map(table=>db.prepare("DELETE FROM "+table));
 for(const table of INSERT_ORDER){
  const columns=schemas[table],rows=normalized[table];
  for(let offset=0;offset<rows.length;offset+=20){
   const chunk=rows.slice(offset,offset+20),tuple="("+columns.map(()=>"?").join(",")+")";
   const sql="INSERT INTO "+table+" ("+columns.join(",")+") VALUES "+chunk.map(()=>tuple).join(",");
   const values=[];for(const row of chunk)for(const column of columns)values.push(row[column]);
   statements.push(db.prepare(sql).bind(...values));
  }
 }
 if(statements.length>900)throw new SecurityError(413,"Backup is too large for a single atomic D1 restore. Export a smaller database snapshot or use the managed migration procedure.");
 try{await db.batch(statements);}catch{throw new SecurityError(400,"Backup restore failed validation; the database was not changed.");}
 await recordAudit(db,{userId:actor.id,actorId:actor.id,action:"DATABASE_BACKUP_RESTORED",category:"SECURITY",severity:"CRITICAL",entityType:"DatabaseBackup",metadata:{backupCreatedAt:snapshot.createdAt,importedCounts,sessionsRevoked,verificationCodesDiscarded:codesDiscarded}});
 return {importedCounts,sessionsRevoked,codesDiscarded};
}
async function route(request,env,path){
 const auth=await requireRoles(request,env,["SECURITY_ADMIN"]),db=env.DB,actor=auth.user.id,method=request.method;
 if(env.API_RATE_LIMITER){const {success}=await env.API_RATE_LIMITER.limit({key:"user:"+actor});if(!success)throw new SecurityError(429,"Too many requests. Please slow down.");}
 if(method==="GET"&&path==="/overview"){
  const dayAgo=new Date(Date.now()-86400000).toISOString();
  const [users,sessions,events,pending,failed,locked,critical]=await Promise.all([
   db.prepare("SELECT status,COUNT(*) AS total FROM User GROUP BY status").all(),
   db.prepare("SELECT COUNT(*) AS total FROM Session WHERE revokedAt IS NULL AND expiresAt>?").bind(now()).first(),
   db.prepare("SELECT COUNT(*) AS total FROM SecurityEvent WHERE createdAt>=?").bind(dayAgo).first(),
   db.prepare("SELECT COUNT(*) AS total FROM PasswordChangeRequest WHERE status='PENDING'").first(),
   db.prepare("SELECT COUNT(*) AS total FROM SecurityEvent WHERE createdAt>=? AND eventType IN ('LOGIN_FAILED','LOGIN_UNKNOWN_USER','CODE_VERIFY_FAILED')").bind(dayAgo).first(),
   db.prepare("SELECT COUNT(*) AS total FROM User WHERE status='LOCKED'").first(),
   db.prepare("SELECT COUNT(*) AS total FROM AuditLog WHERE createdAt>=? AND severity='CRITICAL'").bind(dayAgo).first(),
  ]);
  return ok({usersByStatus:Object.fromEntries((users.results??[]).map(r=>[r.status,Number(r.total)])),activeSessions:Number(sessions?.total??0),eventsLast24h:Number(events?.total??0),pendingPasswordRequests:Number(pending?.total??0),failedLogins24h:Number(failed?.total??0),lockedAccounts:Number(locked?.total??0),criticalAuditEvents24h:Number(critical?.total??0)});
 }
 if(method==="GET"&&path==="/policy")return ok(await getSecurityPolicy(db));
 if(method==="PUT"&&path==="/policy"){
  const d=await body(request),maxFailedLoginAttempts=int(d.maxFailedLoginAttempts,"maxFailedLoginAttempts",3,20),lockoutDurationMinutes=int(d.lockoutDurationMinutes,"lockoutDurationMinutes",1,1440),sessionTimeoutMinutes=int(d.sessionTimeoutMinutes,"sessionTimeoutMinutes",1,1440),pwaOfflineTokenMaxHours=int(d.pwaOfflineTokenMaxHours,"pwaOfflineTokenMaxHours",1,168),passwordMinLength=int(d.passwordMinLength,"passwordMinLength",8,128),passwordExpiryDays=int(d.passwordExpiryDays,"passwordExpiryDays",0,365),maxUploadSizeMb=int(d.maxUploadSizeMb,"maxUploadSizeMb",1,20),auditLogRetentionDays=int(d.auditLogRetentionDays,"auditLogRetentionDays",30,3650);
  if(d.requireMfaForLoanAdmins!==true||d.requireMfaForSecurityAdmins!==true)throw new SecurityError(400,"MFA must remain enabled for both admin roles.");
  if(typeof d.passwordRequireSpecialChar!=="boolean"||typeof d.enforceAdminIpAllowlist!=="boolean")throw new SecurityError(400,"Password and IP policy flags are invalid.");
  if(!Array.isArray(d.allowedCountries)||d.allowedCountries.length>100||d.allowedCountries.some(x=>typeof x!=="string"||!/^[A-Za-z]{2}$/.test(x)))throw new SecurityError(400,"Allowed countries must be two-letter country codes.");
  const allowedUploadMimeTypes=d.allowedUploadMimeTypes;
  if(!Array.isArray(allowedUploadMimeTypes)||!allowedUploadMimeTypes.length||allowedUploadMimeTypes.some(x=>!["application/pdf","image/jpeg","image/png"].includes(x)))throw new SecurityError(400,"Allowed upload MIME types are invalid.");
  const countries=JSON.stringify([...new Set(d.allowedCountries.map(x=>x.toUpperCase()))]),mime=JSON.stringify([...new Set(allowedUploadMimeTypes)]);
  const timestamp=now();
  await db.prepare(`INSERT INTO SecurityPolicy (id,maxFailedLoginAttempts,lockoutDurationMinutes,sessionTimeoutMinutes,pwaOfflineTokenMaxHours,requireMfaForLoanAdmins,requireMfaForSecurityAdmins,passwordMinLength,passwordRequireSpecialChar,passwordExpiryDays,enforceAdminIpAllowlist,allowedCountries,maxUploadSizeMb,allowedUploadMimeTypes,auditLogRetentionDays,updatedBy,updatedAt)
    VALUES ('GLOBAL_POLICY',?,?,?,?,1,1,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET maxFailedLoginAttempts=excluded.maxFailedLoginAttempts,lockoutDurationMinutes=excluded.lockoutDurationMinutes,sessionTimeoutMinutes=excluded.sessionTimeoutMinutes,pwaOfflineTokenMaxHours=excluded.pwaOfflineTokenMaxHours,requireMfaForLoanAdmins=1,requireMfaForSecurityAdmins=1,passwordMinLength=excluded.passwordMinLength,passwordRequireSpecialChar=excluded.passwordRequireSpecialChar,passwordExpiryDays=excluded.passwordExpiryDays,enforceAdminIpAllowlist=excluded.enforceAdminIpAllowlist,allowedCountries=excluded.allowedCountries,maxUploadSizeMb=excluded.maxUploadSizeMb,allowedUploadMimeTypes=excluded.allowedUploadMimeTypes,auditLogRetentionDays=excluded.auditLogRetentionDays,updatedBy=excluded.updatedBy,updatedAt=excluded.updatedAt`)
    .bind(maxFailedLoginAttempts,lockoutDurationMinutes,sessionTimeoutMinutes,pwaOfflineTokenMaxHours,passwordMinLength,d.passwordRequireSpecialChar?1:0,passwordExpiryDays,d.enforceAdminIpAllowlist?1:0,countries,maxUploadSizeMb,mime,auditLogRetentionDays,actor,timestamp).run();
  await audit(auth.context,db,actor,"SECURITY_POLICY_UPDATED","SecurityPolicy","GLOBAL_POLICY");
  return ok(await getSecurityPolicy(db));
 }
 if(method==="GET"&&path==="/ip-rules"){
  const rows=await db.prepare("SELECT * FROM IpAccessRule ORDER BY createdAt DESC").all();
  return ok((rows.results??[]).map(r=>({...r,appliesTo:JSON.parse(r.appliesTo??"[]")})));
 }
 if(method==="POST"&&path==="/ip-rules"){
  const d=await body(request),ipOrCidr=str(d.ipOrCidr,"IP or CIDR",3,64),type=d.type,reason=str(d.reason,"Reason",3,300),appliesTo=d.appliesTo??[];
  if(!["ALLOW","BLOCK"].includes(type)||!Array.isArray(appliesTo)||appliesTo.some(x=>!["CLIENT","LOAN_ADMIN","SECURITY_ADMIN"].includes(x)))throw new SecurityError(400,"IP rule type or roles are invalid.");
  const address=ipOrCidr.split("/")[0];if(!ipMatchesRule(address,ipOrCidr))throw new SecurityError(400,"Enter a valid IP address or CIDR range.");
  const expiresAt=d.expiresAt?new Date(d.expiresAt):null;if(expiresAt&&!Number.isFinite(expiresAt.getTime()))throw new SecurityError(400,"Expiry date is invalid.");
  const id=uid();await db.prepare("INSERT INTO IpAccessRule (id,ipOrCidr,type,appliesTo,reason,createdBy,expiresAt,createdAt) VALUES (?,?,?,?,?,?,?,?)").bind(id,ipOrCidr,type,JSON.stringify(appliesTo),reason,actor,expiresAt?.toISOString()??null,now()).run();
  await audit(auth.context,db,actor,"IP_RULE_CREATED","IpAccessRule",id,{type,ipOrCidr,appliesTo});
  const created=await db.prepare("SELECT * FROM IpAccessRule WHERE id=?").bind(id).first();
  return ok({...created,appliesTo:JSON.parse(created.appliesTo??"[]")},201);
 }
 const ipDelete=path.match(/^\/ip-rules\/([^/]+)$/);
 if(method==="DELETE"&&ipDelete){
  const id=decodeURIComponent(ipDelete[1]),result=await db.prepare("DELETE FROM IpAccessRule WHERE id=?").bind(id).run();
  if(Number(result.meta?.changes??0)===0)throw new SecurityError(404,"IP rule not found.");
  await audit(auth.context,db,actor,"IP_RULE_DELETED","IpAccessRule",id);
  return ok({deleted:true});
 }
 if(method==="GET"&&path==="/locations/live"){
  const rows=await db.prepare(`SELECT l.userId,l.lat,l.lng,l.accuracy,l.district,l.sector,l.updatedAt,u.fullName,u.email,u.phone,u.role
   FROM UserLiveLocation l JOIN User u ON u.id=l.userId
   WHERE l.sharingEnabled=1 AND l.expiresAt>? AND u.status='ACTIVE'
   ORDER BY l.updatedAt DESC`).bind(now()).all();
  return ok(rows.results??[]);
 }
 if(method==="GET"&&path==="/users"){
  const roles=(new URL(request.url).searchParams.get("role")??"").split(",").filter(Boolean);
  const valid=roles.filter(x=>["CLIENT","LOAN_ADMIN","SECURITY_ADMIN"].includes(x));
  const sql=`SELECT id,fullName,email,phone,role,status,createdAt,lastLoginAt,firstLoginAt,suspendedAt,suspensionReason,failedLoginCount,lockedUntil,mfaEnabled,district,sector,lat,lng,lastLocationVerifiedAt FROM User ${valid.length?"WHERE role IN ("+valid.map(()=>"?").join(",")+")":""} ORDER BY createdAt DESC`;
  const rows=await db.prepare(sql).bind(...valid).all();
  return ok(rows.results??[]);
 }
 const suspend=path.match(/^\/users\/([^/]+)\/suspend$/);
 if(method==="POST"&&suspend){
  const d=await body(request),reason=str(d.reason,"Reason",3,1000),id=decodeURIComponent(suspend[1]);
  if(id===actor)throw new SecurityError(400,"You cannot suspend your own account.");
  const target=await db.prepare("SELECT id FROM User WHERE id=?").bind(id).first();if(!target)throw new SecurityError(404,"User not found.");
  const timestamp=now();
  const results=await db.batch([
   db.prepare("UPDATE User SET status='SUSPENDED',suspendedAt=?,suspensionReason=?,updatedAt=? WHERE id=?").bind(timestamp,reason,timestamp,id),
   db.prepare("UPDATE Session SET revokedAt=?,revokeReason='SECURITY_SUSPENSION' WHERE userId=? AND revokedAt IS NULL").bind(timestamp,id),
  ]);
  const revoked=Number(results[1]?.meta?.changes??0);
  await recordSecurityEvent(db,{userId:id,actorId:actor,eventType:"ACCOUNT_SUSPENDED",severity:"HIGH",ipAddress:auth.context.ipAddress,resource:"User",resourceId:id,metadata:{reason}});
  await notify(db,id,"Account suspended",`Your account was suspended. Reason: ${reason}`);
  return ok({suspended:true,sessionsRevoked:revoked});
 }
 const reactivate=path.match(/^\/users\/([^/]+)\/reactivate$/);
 if(method==="POST"&&reactivate){
  const id=decodeURIComponent(reactivate[1]),target=await db.prepare("SELECT id,firstLoginAt FROM User WHERE id=?").bind(id).first();
  if(!target)throw new SecurityError(404,"User not found.");
  const status=target.firstLoginAt?"ACTIVE":"PENDING";
  await db.prepare("UPDATE User SET status=?,suspendedAt=NULL,suspensionReason=NULL,lockedUntil=NULL,failedLoginCount=0,updatedAt=? WHERE id=?").bind(status,now(),id).run();
  await recordSecurityEvent(db,{userId:id,actorId:actor,eventType:"ACCOUNT_REACTIVATED",severity:"MEDIUM",ipAddress:auth.context.ipAddress,resource:"User",resourceId:id});
  await notify(db,id,"Account reactivated","Your Speed Credit account is active again.");
  return ok({reactivated:true,status});
 }
 const force=path.match(/^\/users\/([^/]+)\/force-password-reset$/);
 if(method==="POST"&&force){
  const d=await body(request),reason=str(d.reason,"Reason",3,500),id=decodeURIComponent(force[1]);
  if(id===actor)throw new SecurityError(400,"You cannot force a reset on your own account.");
  const target=await db.prepare("SELECT id FROM User WHERE id=?").bind(id).first();if(!target)throw new SecurityError(404,"User not found.");
  const timestamp=now(),results=await db.batch([
   db.prepare("UPDATE User SET forcePasswordReset=1,updatedAt=? WHERE id=?").bind(timestamp,id),
   db.prepare("UPDATE Session SET revokedAt=?,revokeReason='FORCED_PASSWORD_RESET' WHERE userId=? AND revokedAt IS NULL").bind(timestamp,id),
  ]);
  await recordSecurityEvent(db,{userId:id,actorId:actor,eventType:"PASSWORD_RESET_FORCED",severity:"HIGH",ipAddress:auth.context.ipAddress,resource:"User",resourceId:id,metadata:{reason}});
  await notify(db,id,"Password reset required","A security administrator requires a password reset. Use Forgot Password before signing in again.");
  return ok({resetRequired:true,sessionsRevoked:Number(results[1]?.meta?.changes??0)});
 }
 const deleteUser=path.match(/^\/users\/([^/]+)$/);
 if(method==="DELETE"&&deleteUser){
  const d=await body(request),reason=str(d.reason,"Reason",3,1000),id=decodeURIComponent(deleteUser[1]);
  if(id===actor)throw new SecurityError(400,"You cannot delete your own account.");
  const target=await db.prepare("SELECT id,role FROM User WHERE id=?").bind(id).first();if(!target)throw new SecurityError(404,"User not found.");
  const [loans,apps,files,replies,otherSecurityAdmins]=await Promise.all([
   db.prepare("SELECT COUNT(*) AS total FROM Loan WHERE clientId=?").bind(id).first(),
   db.prepare("SELECT COUNT(*) AS total FROM LoanApplication WHERE clientId=?").bind(id).first(),
   db.prepare("SELECT COUNT(*) AS total FROM FileRecord WHERE ownerId=?").bind(id).first(),
   db.prepare("SELECT COUNT(*) AS total FROM ClientMessageReply WHERE actorId=?").bind(id).first(),
   db.prepare("SELECT COUNT(*) AS total FROM User WHERE role='SECURITY_ADMIN' AND status='ACTIVE' AND id!=?").bind(id).first(),
  ]);
  if(Number(loans?.total??0)||Number(apps?.total??0)||Number(files?.total??0)||Number(replies?.total??0))throw new SecurityError(409,"This account owns financial, file, application or message records. Suspend it instead of deleting it.");
  if(target.role==="SECURITY_ADMIN"&&Number(otherSecurityAdmins?.total??0)===0)throw new SecurityError(409,"At least one active security administrator must remain.");
  const timestamp=now();
  await db.batch([
   db.prepare("UPDATE AuditLog SET userId=NULL WHERE userId=?").bind(id),
   db.prepare("UPDATE AuditLog SET actorId=NULL WHERE actorId=?").bind(id),
   db.prepare("UPDATE SecurityEvent SET userId=NULL WHERE userId=?").bind(id),
   db.prepare("UPDATE SecurityEvent SET actorId=NULL WHERE actorId=?").bind(id),
   db.prepare("DELETE FROM Session WHERE userId=?").bind(id),
   db.prepare("DELETE FROM RecoveryContact WHERE userId=?").bind(id),
   db.prepare("DELETE FROM VerificationCode WHERE userId=?").bind(id),
   db.prepare("DELETE FROM Notification WHERE userId=?").bind(id),
   db.prepare("DELETE FROM PasswordChangeRequest WHERE userId=?").bind(id),
   db.prepare("DELETE FROM User WHERE id=?").bind(id),
  ]);
  await recordSecurityEvent(db,{actorId:actor,eventType:"ACCOUNT_DELETED",severity:"CRITICAL",ipAddress:auth.context.ipAddress,resource:"User",resourceId:id,metadata:{reason}});
  return ok({deleted:true});
 }
 if(method==="GET"&&path==="/sessions"){
  const userId=new URL(request.url).searchParams.get("userId"),limit=200;
  const rows=await db.prepare(`SELECT s.*,u.fullName AS userFullName,u.email AS userEmail,u.phone AS userPhone,u.role AS userRole
    FROM Session s JOIN User u ON u.id=s.userId ${userId?"WHERE s.userId=?":""} ORDER BY s.lastActivity DESC LIMIT ${limit}`).bind(...(userId?[userId]:[])).all();
  const current=Date.now(),policy=await getSecurityPolicy(db),idleLimit=policy.sessionTimeoutMinutes*60000;
  return ok((rows.results??[]).map(s=>{const {userFullName,userEmail,userPhone,userRole,...session}=s;const last=Date.parse(s.lastActivity);return {...session,user:{fullName:userFullName,email:userEmail,phone:userPhone,role:userRole},idleMinutes:Math.round((current-last)/60000),idleLimitMinutes:policy.sessionTimeoutMinutes,wouldExpireAt:new Date(last+idleLimit).toISOString()};}));
 }
 const revokeSession=path.match(/^\/sessions\/([^/]+)\/revoke$/);
 if(method==="POST"&&revokeSession){
  const id=decodeURIComponent(revokeSession[1]),timestamp=now(),result=await db.prepare("UPDATE Session SET revokedAt=?,revokeReason='REVOKED_BY_SECURITY_ADMIN' WHERE sessionId=? AND revokedAt IS NULL").bind(timestamp,id).run();
  if(Number(result.meta?.changes??0)===0)throw new SecurityError(404,"Session not found or already revoked.");
  await recordSecurityEvent(db,{actorId:actor,eventType:"SESSION_REVOKED",severity:"MEDIUM",ipAddress:auth.context.ipAddress,resource:"Session",resourceId:id});
  return ok({revoked:true});
 }
 const revokeUser=path.match(/^\/users\/([^/]+)\/revoke-sessions$/);
 if(method==="POST"&&revokeUser){
  const d=await body(request),reason=str(d.reason,"Reason",3,300),id=decodeURIComponent(revokeUser[1]),timestamp=now();
  const exists=await db.prepare("SELECT id FROM User WHERE id=?").bind(id).first();if(!exists)throw new SecurityError(404,"User not found.");
  const result=await db.prepare("UPDATE Session SET revokedAt=?,revokeReason=? WHERE userId=? AND revokedAt IS NULL").bind(timestamp,"SECURITY_ADMIN: "+reason,id).run();
  await recordSecurityEvent(db,{actorId:actor,eventType:"USER_SESSIONS_REVOKED",severity:"HIGH",ipAddress:auth.context.ipAddress,resource:"User",resourceId:id,metadata:{reason,sessions:Number(result.meta?.changes??0)}});
  return ok({revoked:Number(result.meta?.changes??0)});
 }
 if(method==="GET"&&path==="/events"){
  const params=new URL(request.url).searchParams,severity=params.get("severity"),eventType=params.get("eventType");
  const rows=await db.prepare(`SELECT e.*,u.fullName AS userFullName,u.email AS userEmail FROM SecurityEvent e LEFT JOIN User u ON u.id=e.userId
    WHERE (? IS NULL OR e.severity=?) AND (? IS NULL OR e.eventType=?) ORDER BY e.createdAt DESC LIMIT 200`).bind(severity,severity,eventType,eventType).all();
  return ok((rows.results??[]).map(r=>{const {userFullName,userEmail,...event}=r;return {...event,user:userFullName||userEmail?{fullName:userFullName,email:userEmail}:null};}));
 }
 if(method==="GET"&&(path==="/audit-logs"||path==="/audit-logs/export")){
  const p=new URL(request.url).searchParams,clauses=[],values=[];
  const add=(sql,value)=>{clauses.push(sql);values.push(value);};
  if(p.get("action"))add("a.action LIKE ?","%"+p.get("action")+"%");
  if(p.get("ipAddress"))add("a.ipAddress LIKE ?","%"+p.get("ipAddress")+"%");
  if(p.get("country"))add("a.country=?",(p.get("country")??"").toUpperCase());
  if(p.get("city"))add("a.city LIKE ?","%"+p.get("city")+"%");
  if(p.get("actorId"))add("a.actorId=?",p.get("actorId"));
  if(p.get("category"))add("a.category=?",p.get("category"));
  if(p.get("severity"))add("a.severity=?",p.get("severity"));
  if(p.get("from"))add("a.createdAt>=?",p.get("from"));
  if(p.get("to"))add("a.createdAt<=?",p.get("to"));
  const where=clauses.length?"WHERE "+clauses.join(" AND "):"";
  if(path==="/audit-logs/export"){
   const rows=await db.prepare(`SELECT a.* FROM AuditLog a ${where} ORDER BY a.createdAt DESC LIMIT 5000`).bind(...values).all();
   const columns=["createdAt","actorEmail","actorRole","action","category","severity","outcome","ipAddress","country","region","city","targetType","targetId","deviceInfo"];
   const csv=[columns.join(","),...(rows.results??[]).map(row=>columns.map(key=>csvCell(row[key])).join(","))].join("\r\n");
   return new Response(csv,{status:200,headers:{"content-type":"text/csv; charset=utf-8","content-disposition":"attachment; filename=\"security-audit-logs.csv\"","cache-control":"no-store"}});
  }
  const page=int(p.get("page")??1,"Page",1,1000000),limit=int(p.get("limit")??100,"Limit",1,200);
  const [rows,total]=await Promise.all([
   db.prepare(`SELECT a.*,u.email AS userEmail,u.fullName AS userFullName FROM AuditLog a LEFT JOIN User u ON u.id=a.userId ${where} ORDER BY a.createdAt DESC LIMIT ? OFFSET ?`).bind(...values,limit,(page-1)*limit).all(),
   db.prepare(`SELECT COUNT(*) AS total FROM AuditLog a ${where}`).bind(...values).first(),
  ]);
  return ok({rows:(rows.results??[]).map(r=>{const {userEmail,userFullName,...audit}=r;return {...audit,user:userEmail||userFullName?{email:userEmail,fullName:userFullName}:null};}),total:Number(total?.total??0),page,limit});
 }
 if(method==="GET"&&path==="/providers/status"){
  const emailProvider=env.EMAIL_PROVIDER??"resend",whatsappProvider=env.WHATSAPP_PROVIDER??"whatsapp-web",kycProvider=env.KYC_PROVIDER??"mock",fileProvider=env.FILE_STORAGE_PROVIDER??"cloudinary";
  return ok({
   email:{provider:emailProvider,configured:emailProvider==="none"||emailProvider==="off"?false:Boolean(env.RESEND_API_KEY&&env.RESEND_FROM)},
   sms:{provider:env.SMS_PROVIDER??"none",configured:false},
   whatsapp:{provider:whatsappProvider,configured:["whatsapp-web","web-session"].includes(whatsappProvider)?Boolean(env.WHATSAPP_SERVICE_SECRET&&env.WHATSAPP_SERVICE_URL):false},
   kyc:{provider:kycProvider,configured:kycProvider==="mock"||Boolean(env.KYC_API_KEY&&env.KYC_API_URL)},
   fileStorage:{provider:fileProvider,configured:fileProvider==="cloudinary"&&Boolean(env.CLOUDINARY_CLOUD_NAME&&env.CLOUDINARY_API_KEY&&env.CLOUDINARY_API_SECRET)},
  });
 }
 if(path.startsWith("/whatsapp/session")){
  const sub=path.slice("/whatsapp/session".length);
  if(method==="GET"&&sub==="")return ok(await sendWhatsapp(env,"/status"));
  if(method==="GET"&&sub==="/qr")return ok(await sendWhatsapp(env,"/qr"));
  if(method==="POST"&&sub==="/start")return ok(await sendWhatsapp(env,"/connect","POST"));
  if(method==="POST"&&sub==="/disconnect")return ok(await sendWhatsapp(env,"/disconnect","POST"));
 }
 if(method==="GET"&&path==="/password-requests"){
  const rows=await db.prepare(`SELECT p.*,u.fullName AS userFullName,u.email AS userEmail,u.role AS userRole FROM PasswordChangeRequest p JOIN User u ON u.id=p.userId ORDER BY p.createdAt DESC`).all();
  return ok((rows.results??[]).map(r=>{const {userFullName,userEmail,userRole,...request}=r;return {...request,user:{fullName:userFullName,email:userEmail,role:userRole}};}));
 }
 const approve=path.match(/^\/password-requests\/([^/]+)\/approve$/);
 if(method==="POST"&&approve){
  const d=await body(request),password=str(d.newPassword,"New password",8,128),policy=await getSecurityPolicy(db);
  if(password.length<policy.passwordMinLength||(policy.passwordRequireSpecialChar&&!/[^A-Za-z0-9]/.test(password)))throw new SecurityError(400,"New password does not meet the security policy.");
  const id=decodeURIComponent(approve[1]),req=await db.prepare("SELECT * FROM PasswordChangeRequest WHERE id=?").bind(id).first();
  if(!req)throw new SecurityError(404,"Request not found.");if(req.status!=="PENDING")throw new SecurityError(409,"Request already resolved.");
  const user=await db.prepare("SELECT id FROM User WHERE id=?").bind(req.userId).first();if(!user)throw new SecurityError(404,"Account not found.");
  const timestamp=now(),hash=await bcrypt.hash(password,10);
  const results=await db.batch([
   db.prepare("UPDATE PasswordChangeRequest SET status='APPROVED',resolvedBy=?,resolvedAt=? WHERE id=? AND status='PENDING'").bind(actor,timestamp,id),
   db.prepare("UPDATE User SET passwordHash=?,passwordChangedAt=?,forcePasswordReset=0,updatedAt=? WHERE id=? AND EXISTS (SELECT 1 FROM PasswordChangeRequest WHERE id=? AND status='APPROVED' AND resolvedBy=? AND resolvedAt=?)").bind(hash,timestamp,timestamp,req.userId,id,actor,timestamp),
   db.prepare("UPDATE Session SET revokedAt=?,revokeReason='PASSWORD_CHANGED_BY_SECURITY' WHERE userId=? AND revokedAt IS NULL AND EXISTS (SELECT 1 FROM PasswordChangeRequest WHERE id=? AND status='APPROVED' AND resolvedBy=? AND resolvedAt=?)").bind(timestamp,req.userId,id,actor,timestamp),
  ]);
  if(Number(results[0]?.meta?.changes??0)!==1||Number(results[1]?.meta?.changes??0)!==1)throw new SecurityError(409,"Request was already resolved.");
  await notify(db,req.userId,"Password change approved","Your password was updated by the security administrator. All other sessions were signed out.");
  await audit(auth.context,db,actor,"PASSWORD_CHANGE_APPROVED","PasswordChangeRequest",id);
  return ok({approved:true});
 }
 const reject=path.match(/^\/password-requests\/([^/]+)\/reject$/);
 if(method==="POST"&&reject){
  const d=await body(request),reason=str(d.reason,"Reason",3,1000),id=decodeURIComponent(reject[1]),req=await db.prepare("SELECT * FROM PasswordChangeRequest WHERE id=?").bind(id).first();
  if(!req)throw new SecurityError(404,"Request not found.");if(req.status!=="PENDING")throw new SecurityError(409,"Request already resolved.");
  const timestamp=now(),result=await db.prepare("UPDATE PasswordChangeRequest SET status='REJECTED',resolvedBy=?,resolvedAt=?,reason=? WHERE id=? AND status='PENDING'").bind(actor,timestamp,reason,id).run();
  if(Number(result.meta?.changes??0)!==1)throw new SecurityError(409,"Request was already resolved.");
  await notify(db,req.userId,"Password change rejected",reason);await audit(auth.context,db,actor,"PASSWORD_CHANGE_REJECTED","PasswordChangeRequest",id,{reason});
  return ok(await db.prepare("SELECT * FROM PasswordChangeRequest WHERE id=?").bind(id).first());
 }
 if(method==="POST"&&(path==="/loan-admins"||path==="/admins")){
  const d=await body(request),fullName=str(d.fullName,"Full name",2,200),email=str(d.email,"Email",5,254).toLowerCase(),phone=d.phone?str(d.phone,"Phone",7,20):null;
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new SecurityError(400,"Email is invalid.");
  const role=path==="/loan-admins"?"LOAN_ADMIN":d.role;
  if(!["LOAN_ADMIN","SECURITY_ADMIN"].includes(role))throw new SecurityError(400,"Admin role is invalid.");
  const clash=await db.prepare("SELECT id FROM User WHERE email=? OR (? IS NOT NULL AND phone=?) LIMIT 1").bind(email,phone,phone).first();
  if(clash)throw new SecurityError(409,"That email or phone is already registered.");
  const policy=await getSecurityPolicy(db);
  let temporary=d.password?str(d.password,"Password",8,128):`SC-${randomToken()}-9!`;
  if(temporary.length<policy.passwordMinLength||(policy.passwordRequireSpecialChar&&!/[^A-Za-z0-9]/.test(temporary)))throw new SecurityError(400,"Password does not meet the security policy.");
  const passwordHash=await bcrypt.hash(temporary,10),id=uid(),timestamp=now();
  await db.prepare(`INSERT INTO User (id,email,phone,passwordHash,fullName,role,status,mfaEnabled,forcePasswordReset,emailVerified,phoneVerified,failedLoginCount,passwordChangedAt,createdAt,updatedAt)
    VALUES (?,?,?,?,?,?,'ACTIVE',1,0,1,?,0,?,?,?)`).bind(id,email,phone,passwordHash,fullName,role,0,timestamp,timestamp,timestamp).run();
  await recordSecurityEvent(db,{actorId:actor,eventType:path==="/loan-admins"?"LOAN_ADMIN_CREATED":"ADMIN_CREATED",severity:"HIGH",ipAddress:auth.context.ipAddress,resource:"User",resourceId:id,metadata:{role}});
  await notify(db,id,"Your Speed Credit admin account",role==="LOAN_ADMIN"?"A loan-admin account was created for you. Sign in and change your password through a security-approved request.":"A security administrator account was created for you. Sign in and change your temporary password.");
  await audit(auth.context,db,actor,"ADMIN_CREATED","User",id,{role});
  return ok({admin:{id,email,fullName,role,status:"ACTIVE"},temporaryPassword:temporary},201);
 }
 if(method==="GET"&&path==="/backups/export"){
  const backup=await createD1Backup(db);
  return new Response(backup.body,{status:200,headers:{"content-type":"application/json; charset=utf-8","content-disposition":`attachment; filename="${backup.filename}"`,"cache-control":"no-store"}});
 }
 if(method==="POST"&&path==="/backups/import"){
  const form=await request.formData();
  if(form.get("confirmation")!=="REPLACE ALL DATA")throw new SecurityError(400,"Type REPLACE ALL DATA to confirm this restore.");
  const file=form.get("backup");
  if(!file||typeof file.text!=="function")throw new SecurityError(400,"Select a database backup file first.");
  if(file.size>25*1024*1024)throw new SecurityError(413,"Backup file exceeds the 25 MB restore limit.");
  const result=await restoreD1Backup(db,await file.text(),{id:actor,email:auth.user.email});
  return ok({...result,reauthenticate:true});
 }
 throw new SecurityError(404,"Endpoint not found.");
}
function randomToken(){const bytes=new Uint8Array(18);crypto.getRandomValues(bytes);let s="";for(const b of bytes)s+=String.fromCharCode(b);return btoa(s).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");}
export async function handleSecurityRequest(request,env,path){try{return await route(request,env,path);}catch(error){return fail(error);}}
