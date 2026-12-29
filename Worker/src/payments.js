import { authenticate, requireRoles } from "./auth.js";
import { getSecurityPolicy, recordAudit } from "./security-db.js";
import { uploadCloudinaryFile, cloudinaryDownloadUrl, deleteCloudinaryFile, hasAllowedFileSignature } from "./cloudinary.js";
import { queueNotificationDeliveries } from "./delivery.js";

const uid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();
export function nextVersionTimestamp(previous,nowMs=Date.now()){
  const previousMs=Date.parse(previous??"");
  return new Date(Number.isFinite(previousMs)?Math.max(nowMs,previousMs+1):nowMs).toISOString();
}
class PaymentError extends Error { constructor(status,message){super(message);this.status=status;} }
const json = (data,status=200) => new Response(JSON.stringify({status:"success",data},(_k,v)=>typeof v==="bigint"?Number(v):v),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const errorResponse = (e) => { const status=Number.isInteger(e?.status)?e.status:500; return new Response(JSON.stringify({status:"error",message:status===500?"Payment service failed.":e.message}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}}); };
const text = (v,name,min=1,max=1000) => {if(typeof v!=="string"||v.trim().length<min||v.length>max)throw new PaymentError(400,name+" is invalid.");return v.trim();};
function amountOf(value){const n=Number(value);if(!Number.isFinite(n)||n<=0||!Number.isSafeInteger(Math.round(n)))throw new PaymentError(400,"Amount must be a positive whole number of Rwandan francs.");return BigInt(Math.round(n));}
async function digest(value){const input=value instanceof Uint8Array?value:new TextEncoder().encode(String(value));return [...new Uint8Array(await crypto.subtle.digest("SHA-256",input))].map(x=>x.toString(16).padStart(2,"0")).join("");}
export async function paymentEvidenceFingerprint({loanId,scheduleId,amount,paymentDate,method,carrier,reference,notes,fileName,mimeType,bytes}){
  return digest(JSON.stringify({loanId,scheduleId,amount:String(amount),paymentDate,method,carrier:carrier??null,reference:reference??null,notes:notes??null,fileName:fileName??"evidence",mimeType,fileSize:bytes.byteLength,fileDigest:await digest(bytes)}));
}
async function claimIdempotency(db,{key,userId,scope,payload}){
  const requestHash=await digest(JSON.stringify(payload));
  await db.prepare("DELETE FROM IdempotencyKey WHERE key=? AND expiresAt<=?").bind(key,nowIso()).run();
  const existing=await db.prepare("SELECT * FROM IdempotencyKey WHERE key=? LIMIT 1").bind(key).first();
  if(existing){
    if(existing.userId!==userId||existing.scope!==scope||existing.requestHash!==requestHash)throw new PaymentError(409,"Idempotency key was already used with a different request.");
    if(existing.completedAt&&existing.responseJson)return {cached:JSON.parse(existing.responseJson),id:existing.id};
    throw new PaymentError(409,"A previous request with this key is still processing.");
  }
  const id=uid();
  try{
    await db.prepare("INSERT INTO IdempotencyKey (id,key,userId,scope,requestHash,responseJson,completedAt,createdAt,expiresAt) VALUES (?,?,?,?,?,NULL,NULL,?,?)")
      .bind(id,key,userId,scope,requestHash,nowIso(),new Date(Date.now()+86400000).toISOString()).run();
  }catch{
    const raced=await db.prepare("SELECT * FROM IdempotencyKey WHERE key=? LIMIT 1").bind(key).first();
    if(raced?.completedAt&&raced.responseJson&&raced.requestHash===requestHash&&raced.userId===userId&&raced.scope===scope)return {cached:JSON.parse(raced.responseJson),id:raced.id};
    throw new PaymentError(409,"A request with this idempotency key is already being processed.");
  }
  return {id,requestHash};
}
async function releaseClaim(db,id){await db.prepare("DELETE FROM IdempotencyKey WHERE id=? AND completedAt IS NULL").bind(id).run();}
async function completeClaim(db,id,result){await db.prepare("UPDATE IdempotencyKey SET responseJson=?,completedAt=? WHERE id=? AND completedAt IS NULL").bind(JSON.stringify(result,(_k,v)=>typeof v==="bigint"?Number(v):v),nowIso(),id).run();}
export async function compensateFailedEvidenceUpload(db,env,{uploaded,ownerId,fileName,mimeType,sizeBytes}){
  if(!uploaded?.key)return "no-upload";
  try{
    await deleteCloudinaryFile(env,uploaded.key);
    return "deleted";
  }catch{
    try{
      await db.prepare("INSERT OR IGNORE INTO FileRecord (id,ownerId,fileName,storageKey,mimeType,sizeBytes,createdAt) VALUES (?,?,?,?,?,?,?)")
        .bind(uid(),ownerId,fileName||"evidence",uploaded.key,mimeType,Number(uploaded.sizeBytes??sizeBytes??0),nowIso()).run();
      return "tracked-for-cleanup";
    }catch{
      return "cleanup-and-tracking-failed";
    }
  }
}
async function notifyUser(db,userId,title,message,type,loanId=null,entityType=null,entityId=null,timestamp=nowIso()){
  const notificationId=uid();
  await db.prepare("INSERT INTO Notification (id,userId,title,message,type,read,loanId,entityType,entityId,createdAt) VALUES (?,?,?,?,?,0,?,?,?,?)")
    .bind(notificationId,userId,title,message,type,loanId,entityType,entityId,timestamp).run();
  await queueNotificationDeliveries(db,notificationId,userId);
}
async function notifyRole(db,role,title,message,type,loanId,entityType,entityId){
  const admins=await db.prepare("SELECT id FROM User WHERE role=? AND status='ACTIVE'").bind(role).all();
  for(const admin of admins.results??[])await notifyUser(db,admin.id,title,message,type,loanId,entityType,entityId);
}
async function clientPaymentRoute(request,env,path){
  const auth=await authenticate(request,env),db=env.DB;
  if(env.API_RATE_LIMITER){const {success}=await env.API_RATE_LIMITER.limit({key:`user:${auth.user.id}`});if(!success)throw new PaymentError(429,"Too many requests. Please slow down.");}
  if(auth.user.role!=="CLIENT")throw new PaymentError(403,"Client portal only.");
  if(request.method==="POST"&&path==="/payment-evidence"){
    const form=await request.formData(),file=form.get("evidence");
    if(!file||typeof file.arrayBuffer!=="function")throw new PaymentError(400,"Evidence file is required.");
    const policy=await getSecurityPolicy(db),mimeType=file.type;
    if(!policy.allowedUploadMimeTypes.includes(mimeType))throw new PaymentError(400,"This evidence file type is not allowed.");
    const maxBytes=Math.min(Number(env.MAX_UPLOAD_BYTES??5242880),policy.maxUploadSizeMb*1024*1024);
    if(file.size<=0||file.size>maxBytes)throw new PaymentError(413,"Evidence file exceeds the permitted size.");
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(!hasAllowedFileSignature(bytes,mimeType))throw new PaymentError(400,"The uploaded file content does not match an allowed evidence type.");
    const loanId=text(form.get("loanId"),"Loan ID",1,100),scheduleId=text(form.get("scheduleId"),"Installment ID",1,100);
    const amount=amountOf(form.get("amount")),paymentDate=new Date(text(form.get("paymentDate"),"Payment date",8,60));
    if(!Number.isFinite(paymentDate.getTime()))throw new PaymentError(400,"Payment date is invalid.");
    const method=text(form.get("method"),"Payment method",1,40);
    if(!["CASH","BANK_TRANSFER","MOBILE_MONEY","OTHER"].includes(method))throw new PaymentError(400,"Payment method is invalid.");
    const carrier=form.get("carrier")?text(form.get("carrier"),"Carrier",1,100):null;
    const reference=form.get("reference")?text(form.get("reference"),"Reference",1,120):null;
    const notes=form.get("notes")?text(form.get("notes"),"Notes",1,1000):null;
    const payload={fingerprint:await paymentEvidenceFingerprint({loanId,scheduleId,amount,paymentDate:paymentDate.toISOString(),method,carrier,reference,notes,fileName:file.name||"evidence",mimeType,bytes})};
    const key=request.headers.get("Idempotency-Key")||`${auth.user.id}:${uid()}`;
    const claim=await claimIdempotency(db,{key,userId:auth.user.id,scope:"payment-evidence",payload});
    if(claim.cached)return json(claim.cached,201);
    let uploaded=null,committed=false;
    try{
      const schedule=await db.prepare(`SELECT s.*,l.clientId,l.loanNumber FROM LoanSchedule s JOIN Loan l ON l.id=s.loanId WHERE s.id=? AND s.loanId=? AND l.clientId=?`).bind(scheduleId,loanId,auth.user.id).first();
      if(!schedule)throw new PaymentError(403,"That installment does not belong to you.");
      if(!["DUE","OVERDUE","UPCOMING","PARTIALLY_PAID","PAYMENT_UNDER_REVIEW"].includes(schedule.status))throw new PaymentError(400,"This installment is not open for payment evidence.");
      const pending=await db.prepare("SELECT COALESCE(SUM(amount),0) AS reserved FROM PaymentSubmission WHERE scheduleId=? AND status IN ('PENDING_REVIEW','RESUBMITTED')").bind(scheduleId).first();
      const available=BigInt(schedule.remainingBalance)-BigInt(pending?.reserved??0);
      if(amount>available)throw new PaymentError(400,`Amount exceeds the RWF ${Number(available>0n?available:0n).toLocaleString()} currently available for evidence on this installment.`);
      uploaded=await uploadCloudinaryFile(env,{ownerId:auth.user.id,fileName:file.name||"evidence",mimeType,bytes});
      const fileId=uid(),submissionId=uid(),timestamp=nowIso(),storageKey=uploaded.key;
      const evidenceUrl=`/api/v1/client/payment-evidence/file/${storageKey}`;
      const submission={
        id:submissionId,loanId,scheduleId,clientId:auth.user.id,amount:Number(amount),paymentDate:paymentDate.toISOString(),method,carrier,
        reference,evidenceUrl,evidenceFileName:file.name||"evidence",evidenceMimeType:mimeType,notes,status:"PENDING_REVIEW",createdAt:timestamp,updatedAt:timestamp,
      };
      const statements=[
        db.prepare(`INSERT INTO PaymentSubmission (id,loanId,scheduleId,clientId,amount,paymentDate,method,carrier,reference,evidenceUrl,evidenceFileName,evidenceMimeType,notes,status,createdAt,updatedAt)
          SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?, 'PENDING_REVIEW',?,? WHERE EXISTS (
            SELECT 1 FROM LoanSchedule s JOIN Loan l ON l.id=s.loanId
            WHERE s.id=? AND s.loanId=? AND l.clientId=? AND s.status IN ('DUE','OVERDUE','UPCOMING','PARTIALLY_PAID','PAYMENT_UNDER_REVIEW')
            AND ? <= (s.remainingBalance - COALESCE((SELECT SUM(p.amount) FROM PaymentSubmission p WHERE p.scheduleId=s.id AND p.status IN ('PENDING_REVIEW','RESUBMITTED')),0))
          )`)
          .bind(submissionId,loanId,scheduleId,auth.user.id,amount.toString(),paymentDate.toISOString(),method,carrier,reference,evidenceUrl,file.name||"evidence",mimeType,notes,timestamp,timestamp,scheduleId,loanId,auth.user.id,Number(amount)),
        db.prepare("INSERT INTO FileRecord (id,ownerId,fileName,storageKey,mimeType,sizeBytes,createdAt) SELECT ?,?,?,?,?,?,? WHERE changes()=1")
          .bind(fileId,auth.user.id,file.name||"evidence",storageKey,mimeType,file.size,timestamp),
        ...(paymentDate.getTime()<=Date.parse(schedule.dueDate)?[db.prepare("UPDATE LoanSchedule SET status='PAYMENT_UNDER_REVIEW',updatedAt=? WHERE id=? AND status IN ('DUE','OVERDUE','UPCOMING','PARTIALLY_PAID') AND EXISTS (SELECT 1 FROM PaymentSubmission WHERE id=?)").bind(timestamp,scheduleId,submissionId)]:[]),
        db.prepare("UPDATE IdempotencyKey SET responseJson=?,completedAt=? WHERE id=? AND EXISTS (SELECT 1 FROM PaymentSubmission WHERE id=?)")
          .bind(JSON.stringify(submission),timestamp,claim.id,submissionId),
      ];
      const results=await db.batch(statements);
      if(Number(results?.[0]?.meta?.changes??0)!==1)throw new PaymentError(409,"The installment balance changed. Refresh the installment and submit again.");
      committed=true;
      await notifyRole(db,"LOAN_ADMIN","Payment evidence submitted",`${auth.user.email??auth.user.phone} submitted RWF ${Number(amount).toLocaleString()} for ${schedule.loanNumber} installment #${schedule.installmentNumber}.`,"PAYMENT_DUE",loanId,"PaymentSubmission",submissionId);
      await recordAudit(db,{userId:auth.user.id,actorId:auth.user.id,action:"PAYMENT_EVIDENCE_SUBMITTED",entityType:"PaymentSubmission",entityId:submissionId,ipAddress:auth.context.ipAddress,userAgent:auth.context.userAgent,metadata:{amount:String(amount),scheduleId}});
      return json(submission,201);
    }catch(error){
      if(!committed){
        if(uploaded)await compensateFailedEvidenceUpload(db,env,{uploaded,ownerId:auth.user.id,fileName:file.name||"evidence",mimeType,sizeBytes:file.size});
        await releaseClaim(db,claim.id);
      }
      throw error;
    }
  }
  if(request.method==="GET"&&path==="/payment-evidence"){
    const loanId=new URL(request.url).searchParams.get("loanId");
    const rows=await db.prepare(`SELECT p.*,l.loanNumber,s.installmentNumber,s.dueDate,s.amountDue,s.status AS installmentStatus
      FROM PaymentSubmission p JOIN Loan l ON l.id=p.loanId JOIN LoanSchedule s ON s.id=p.scheduleId
      WHERE p.clientId=? AND (? IS NULL OR p.loanId=?) ORDER BY p.createdAt DESC`).bind(auth.user.id,loanId,loanId).all();
    return json((rows.results??[]).map((row)=>{
      const {loanNumber,installmentNumber,dueDate,amountDue,installmentStatus,...submission}=row;
      return {...submission,loan:{loanNumber},schedule:{installmentNumber,dueDate,amountDue:Number(amountDue),status:installmentStatus}};
    }));
  }
  const file=path.match(/^\/payment-evidence\/file\/([^/]+)$/);
  if(request.method==="GET"&&file){
    const storageKey=decodeURIComponent(file[1]);
    const record=await db.prepare("SELECT * FROM FileRecord WHERE storageKey=? AND ownerId=?").bind(storageKey,auth.user.id).first();
    if(!record)throw new PaymentError(404,"File not found.");
    const linked=await db.prepare("SELECT id FROM PaymentSubmission WHERE clientId=? AND evidenceUrl=? LIMIT 1").bind(auth.user.id,`/api/v1/client/payment-evidence/file/${storageKey}`).first();
    if(!linked)throw new PaymentError(404,"File is not attached to a payment.");
    return Response.redirect(await cloudinaryDownloadUrl(env,storageKey,60),302);
  }
  throw new PaymentError(404,"Endpoint not found.");
}
async function allocatePayment(db,{submission,loan,schedule,actorId,context}){
  const amount=BigInt(submission.amount),remaining=BigInt(schedule.remainingBalance),paid=BigInt(schedule.amountPaid);
  if(amount<=0n||amount>remaining)throw new PaymentError(409,"Installment balance changed before approval.");
  const applied=amount,after=remaining-applied,newPaid=paid+applied,token=nextVersionTimestamp(loan.updatedAt),transactionId=uid();
  const newLoanOutstanding=BigInt(loan.outstandingBalance)-applied,newLoanPaid=BigInt(loan.totalPaid)+applied;
  if(newLoanOutstanding<0n)throw new PaymentError(409,"Payment exceeds the loan's outstanding balance.");
  const complete=newLoanOutstanding===0n;
  const statements=[
    db.prepare(`UPDATE Loan SET updatedAt=? WHERE id=? AND updatedAt=? AND outstandingBalance>=?
      AND EXISTS (SELECT 1 FROM PaymentSubmission WHERE id=? AND status IN ('PENDING_REVIEW','RESUBMITTED'))`)
      .bind(token,loan.id,loan.updatedAt,amount.toString(),submission.id),
    db.prepare(`UPDATE LoanSchedule SET amountPaid=?,remainingBalance=?,status=?,paidAt=?,updatedAt=?
      WHERE id=? AND loanId=? AND remainingBalance=? AND amountPaid=? AND status IN ('DUE','OVERDUE','UPCOMING','PARTIALLY_PAID','PAYMENT_UNDER_REVIEW')
      AND EXISTS (SELECT 1 FROM Loan WHERE id=? AND updatedAt=?)`)
      .bind(newPaid.toString(),after.toString(),after===0n?"PAID":"PARTIALLY_PAID",after===0n?token:schedule.paidAt,token,schedule.id,loan.id,remaining.toString(),paid.toString(),loan.id,token),
    db.prepare(`INSERT INTO LoanTransaction (id,loanId,scheduleId,type,amount,reference,reason,idempotencyKey,createdBy,createdAt)
      SELECT ?,?,?, 'REPAYMENT',?,?,?,?,?,? WHERE changes()=1`)
      .bind(transactionId,loan.id,schedule.id,amount.toString(),submission.id,`Payment approved from evidence ${submission.id}`,`payment:${submission.id}:${schedule.id}`,actorId,token),
    db.prepare(`UPDATE Loan SET totalPaid=?,outstandingBalance=?,status=?,updatedAt=?
      WHERE id=? AND updatedAt=? AND EXISTS (SELECT 1 FROM LoanTransaction WHERE id=?)`)
      .bind(newLoanPaid.toString(),newLoanOutstanding.toString(),complete?"COMPLETED":loan.status,token,loan.id,token,transactionId),
    db.prepare("UPDATE PaymentSubmission SET status='APPROVED',reviewedAt=?,reviewedBy=?,updatedAt=? WHERE id=? AND status IN ('PENDING_REVIEW','RESUBMITTED') AND EXISTS (SELECT 1 FROM LoanTransaction WHERE id=?)")
      .bind(token,actorId,token,submission.id,transactionId),
  ];
  const results=await db.batch(statements);
  if(results.some((r)=>Number(r?.meta?.changes??0)!==1))throw new PaymentError(409,"Payment was changed by another review. Refresh and try again.");
  await recordAudit(db,{userId:submission.clientId,actorId,action:"PAYMENT_EVIDENCE_APPROVED",entityType:"PaymentSubmission",entityId:submission.id,ipAddress:context.ipAddress,userAgent:context.userAgent,metadata:{amount:String(amount)}});
  return {appliedTotal:applied,surplus:0n,touched:[{id:schedule.id,number:schedule.installmentNumber,applied}],completed:complete};
}
async function adminPaymentRoute(request,env,path){
  const auth=await requireRoles(request,env,["LOAN_ADMIN"]),db=env.DB;
  if(env.API_RATE_LIMITER){const {success}=await env.API_RATE_LIMITER.limit({key:`user:${auth.user.id}`});if(!success)throw new PaymentError(429,"Too many requests. Please slow down.");}
  if(request.method==="GET"&&path==="/payment-evidence"){
    const params=new URL(request.url).searchParams;
    const pageRaw=Number(params.get("page")??1),limitRaw=Number(params.get("limit")??20);
    const page=Number.isInteger(pageRaw)&&pageRaw>0?pageRaw:1,limit=Number.isInteger(limitRaw)?Math.min(100,Math.max(1,limitRaw)):20;
    const status=params.get("status"),loanId=params.get("loanId"),clientId=params.get("clientId");
    const where="(? IS NULL OR p.status=?) AND (? IS NULL OR p.loanId=?) AND (? IS NULL OR p.clientId=?)";
    const values=[status,status,loanId,loanId,clientId,clientId];
    const rows=await db.prepare(`SELECT p.*,l.loanNumber,u.fullName AS clientFullName,u.email AS clientEmail,u.phone AS clientPhone,
      s.installmentNumber,s.dueDate,s.amountDue,s.remainingBalance,s.status AS installmentStatus
      FROM PaymentSubmission p JOIN Loan l ON l.id=p.loanId JOIN User u ON u.id=p.clientId JOIN LoanSchedule s ON s.id=p.scheduleId
      WHERE ${where} ORDER BY p.createdAt DESC LIMIT ? OFFSET ?`).bind(...values,limit,(page-1)*limit).all();
    return json((rows.results??[]).map((row)=>{
      const {loanNumber,clientFullName,clientEmail,clientPhone,installmentNumber,dueDate,amountDue,remainingBalance,installmentStatus,...submission}=row;
      return {...submission,loan:{loanNumber},client:{fullName:clientFullName,email:clientEmail,phone:clientPhone},schedule:{installmentNumber,dueDate,amountDue:Number(amountDue),remainingBalance:Number(remainingBalance),status:installmentStatus}};
    }));
  }
  const file=path.match(/^\/payment-evidence\/file\/([^/]+)$/);
  if(request.method==="GET"&&file){
    const storageKey=decodeURIComponent(file[1]),record=await db.prepare("SELECT * FROM FileRecord WHERE storageKey=?").bind(storageKey).first();
    if(!record)throw new PaymentError(404,"Evidence file not found.");
    const linked=await db.prepare("SELECT id FROM PaymentSubmission WHERE evidenceUrl=? LIMIT 1").bind(`/api/v1/client/payment-evidence/file/${storageKey}`).first();
    if(!linked)throw new PaymentError(404,"Evidence file is not attached to a payment.");
    return Response.redirect(await cloudinaryDownloadUrl(env,storageKey,60),302);
  }
  const deleteEvidence=path.match(/^\/payment-evidence\/([^/]+)\/file$/);
  if(request.method==="DELETE"&&deleteEvidence){
    const id=decodeURIComponent(deleteEvidence[1]);
    const submission=await db.prepare("SELECT * FROM PaymentSubmission WHERE id=?").bind(id).first();
    if(!submission)throw new PaymentError(404,"Submission not found.");
    if(submission.status!=="REJECTED")throw new PaymentError(409,"Evidence can only be deleted after its submission is rejected.");
    const match=String(submission.evidenceUrl??"").match(/^\/api\/v1\/client\/payment-evidence\/file\/(cld_[A-Za-z0-9_-]+)$/);
    if(!match)throw new PaymentError(404,"No managed evidence file is attached to this submission.");
    const storageKey=match[1],record=await db.prepare("SELECT * FROM FileRecord WHERE storageKey=? AND ownerId=?").bind(storageKey,submission.clientId).first();
    if(!record)throw new PaymentError(404,"Evidence file record not found.");
    await deleteCloudinaryFile(env,storageKey);
    const timestamp=nowIso();
    const updated=await db.prepare("UPDATE PaymentSubmission SET evidenceUrl=NULL,evidenceFileName=NULL,evidenceMimeType=NULL,updatedAt=? WHERE id=? AND status='REJECTED' AND evidenceUrl=?")
      .bind(timestamp,id,submission.evidenceUrl).run();
    if(Number(updated.meta?.changes??0)!==1)throw new PaymentError(409,"Evidence record changed during deletion. Retry safely.");
    await db.prepare("DELETE FROM FileRecord WHERE id=? AND storageKey=? AND NOT EXISTS (SELECT 1 FROM PaymentSubmission WHERE evidenceUrl=?)")
      .bind(record.id,storageKey,submission.evidenceUrl).run();
    await recordAudit(db,{userId:submission.clientId,actorId:auth.user.id,action:"REJECTED_PAYMENT_EVIDENCE_DELETED",entityType:"PaymentSubmission",entityId:id,ipAddress:auth.context.ipAddress,userAgent:auth.context.userAgent,metadata:{fileName:record.fileName}});
    return json({deleted:true});
  }
  const approve=path.match(/^\/payment-evidence\/([^/]+)\/approve$/);
  if(request.method==="POST"&&approve){
    const id=decodeURIComponent(approve[1]),submission=await db.prepare("SELECT * FROM PaymentSubmission WHERE id=?").bind(id).first();
    if(!submission)throw new PaymentError(404,"Submission not found.");
    if(!["PENDING_REVIEW","RESUBMITTED"].includes(submission.status))throw new PaymentError(400,"That submission is not awaiting review.");
    const [loan,schedule]=await Promise.all([
      db.prepare("SELECT * FROM Loan WHERE id=?").bind(submission.loanId).first(),
      db.prepare("SELECT * FROM LoanSchedule WHERE id=? AND loanId=?").bind(submission.scheduleId,submission.loanId).first(),
    ]);
    if(!loan||!schedule)throw new PaymentError(404,"Loan installment not found.");
    const applied=await allocatePayment(db,{submission,loan,schedule,actorId:auth.user.id,context:auth.context});
    await notifyUser(db,submission.clientId,"Payment evidence approved",`RWF ${Number(applied.appliedTotal).toLocaleString()} was recorded against loan ${loan.loanNumber}.`,"PAYMENT_RECEIVED",loan.id,"PaymentSubmission",id);
    if(applied.completed)await notifyUser(db,submission.clientId,"Loan fully repaid",`Loan ${loan.loanNumber} is now fully settled. Thank you.`,"LOAN_COMPLETED",loan.id,"Loan",loan.id);
    return json({appliedTotal:applied.appliedTotal,surplus:applied.surplus,touched:applied.touched.map((r)=>({...r,applied:Number(r.applied)})),submissionId:id,amount:Number(submission.amount)});
  }
  const reject=path.match(/^\/payment-evidence\/([^/]+)\/reject$/);
  if(request.method==="POST"&&reject){
    let data;try{data=await request.json();}catch{throw new PaymentError(400,"Invalid JSON body.");}
    const reason=text(data.reason,"Reason",3,2000),id=decodeURIComponent(reject[1]);
    const submission=await db.prepare("SELECT * FROM PaymentSubmission WHERE id=?").bind(id).first();
    if(!submission)throw new PaymentError(404,"Submission not found.");
    if(!["PENDING_REVIEW","RESUBMITTED"].includes(submission.status))throw new PaymentError(400,"That submission is not awaiting review.");
    const schedule=await db.prepare("SELECT * FROM LoanSchedule WHERE id=?").bind(submission.scheduleId).first();
    if(!schedule)throw new PaymentError(404,"Installment not found.");
    const timestamp=nowIso(),otherPending=await db.prepare("SELECT id FROM PaymentSubmission WHERE scheduleId=? AND id!=? AND status IN ('PENDING_REVIEW','RESUBMITTED') LIMIT 1").bind(schedule.id,id).first();
    const restore= !otherPending && schedule.status==="PAYMENT_UNDER_REVIEW";
    const overdue=Date.parse(schedule.dueDate)<Date.now()&&BigInt(schedule.remainingBalance)>0n;
    const nextStatus=overdue?"OVERDUE":BigInt(schedule.amountPaid)>0n?"PARTIALLY_PAID":"DUE";
    const statements=[
      db.prepare("UPDATE PaymentSubmission SET status='REJECTED',reviewedAt=?,reviewedBy=?,rejectionReason=?,updatedAt=? WHERE id=? AND status IN ('PENDING_REVIEW','RESUBMITTED')").bind(timestamp,auth.user.id,reason,timestamp,id),
      ...(restore?[db.prepare("UPDATE LoanSchedule SET status=?,updatedAt=? WHERE id=? AND status='PAYMENT_UNDER_REVIEW' AND NOT EXISTS (SELECT 1 FROM PaymentSubmission WHERE scheduleId=? AND id!=? AND status IN ('PENDING_REVIEW','RESUBMITTED'))").bind(nextStatus,timestamp,schedule.id,schedule.id,id)]:[]),
    ];
    const results=await db.batch(statements);
    if(Number(results[0]?.meta?.changes??0)!==1)throw new PaymentError(409,"Submission was already reviewed.");
    await notifyUser(db,submission.clientId,"Payment evidence rejected",`Evidence for installment #${schedule.installmentNumber} was rejected. Reason: ${reason}`,"INFO",submission.loanId,"PaymentSubmission",id,timestamp);
    await recordAudit(db,{userId:submission.clientId,actorId:auth.user.id,action:"PAYMENT_EVIDENCE_REJECTED",entityType:"PaymentSubmission",entityId:id,ipAddress:auth.context.ipAddress,userAgent:auth.context.userAgent,metadata:{reason}});
    return json({rejected:true});
  }
  if(request.method==="GET"&&path==="/repayments"){
    const rows=await db.prepare(`SELECT t.*,l.loanNumber,l.clientId FROM LoanTransaction t JOIN Loan l ON l.id=t.loanId ORDER BY t.createdAt DESC LIMIT 200`).all();
    return json((rows.results??[]).map((row)=>{const {loanNumber,clientId,...transaction}=row;return {...transaction,loan:{loanNumber,clientId}};}));
  }
  if(request.method==="GET"&&path==="/overdue"){
    const rows=await db.prepare(`SELECT s.*,l.loanNumber,l.clientId,u.fullName AS clientName,u.email AS clientEmail,u.phone AS clientPhone,
      (SELECT p.paymentDate FROM PaymentSubmission p WHERE p.scheduleId=s.id AND p.status IN ('PENDING_REVIEW','RESUBMITTED') ORDER BY p.createdAt DESC LIMIT 1) AS pendingPaymentDate
      FROM LoanSchedule s JOIN Loan l ON l.id=s.loanId JOIN User u ON u.id=l.clientId
      WHERE s.status IN ('OVERDUE','DUE','PARTIALLY_PAID') AND s.dueDate<? AND l.status IN ('ACTIVE','OVERDUE','DEFAULTED')
      ORDER BY s.dueDate ASC`).bind(nowIso()).all();
    return json((rows.results??[]).filter((s)=>!s.pendingPaymentDate||Date.parse(s.pendingPaymentDate)>Date.parse(s.dueDate)).map((s)=>({...s,daysOverdue:Math.floor((Date.now()-Date.parse(s.dueDate))/86400000),hasPendingReview:Boolean(s.pendingPaymentDate)})));
  }
  if(request.method==="POST"&&path==="/repayments/adjust"){
    let data;try{data=await request.json();}catch{throw new PaymentError(400,"Invalid JSON body.");}
    const loanId=text(data.loanId,"Loan ID"),reason=text(data.reason,"Reason",3,2000),type=data.type??"ADJUSTMENT",amount=amountOf(data.amount);
    if(!["ADJUSTMENT","REVERSAL"].includes(type))throw new PaymentError(400,"Adjustment type is invalid.");
    const loan=await db.prepare("SELECT * FROM Loan WHERE id=?").bind(loanId).first();
    if(!loan)throw new PaymentError(404,"Loan not found.");
    const direction=type==="REVERSAL"?"DESC":"ASC";
    const schedulesResult=await db.prepare("SELECT * FROM LoanSchedule WHERE loanId=? ORDER BY dueDate "+direction+",installmentNumber "+direction).bind(loanId).all();
    const schedules=schedulesResult.results??[];
    let left=amount;
    const allocations=[];
    for(const schedule of schedules){
      const capacity=BigInt(type==="REVERSAL"?schedule.amountPaid:schedule.remainingBalance);
      if(capacity<=0n)continue;
      const applied=left<capacity?left:capacity;
      allocations.push({schedule,applied});
      left-=applied;
      if(left===0n)break;
    }
    if(left>0n)throw new PaymentError(409,type==="REVERSAL"?"Reversal exceeds the amount actually allocated to installments.":"Adjustment exceeds the remaining scheduled balance.");
    const currentOutstanding=BigInt(loan.outstandingBalance),currentPaid=BigInt(loan.totalPaid);
    const outstanding=type==="REVERSAL"?currentOutstanding+amount:currentOutstanding-amount;
    const totalPaid=type==="REVERSAL"?currentPaid-amount:currentPaid+amount;
    if(outstanding<0n||totalPaid<0n)throw new PaymentError(409,"Adjustment conflicts with the loan-level balance.");
    const token=nextVersionTimestamp(loan.updatedAt),transactionIds=allocations.map(()=>uid());
    const statements=[db.prepare("UPDATE Loan SET updatedAt=? WHERE id=? AND updatedAt=?").bind(token,loanId,loan.updatedAt)];
    for(let i=0;i<allocations.length;i++){
      const {schedule,applied}=allocations[i],transactionId=transactionIds[i];
      const oldPaid=BigInt(schedule.amountPaid),oldRemaining=BigInt(schedule.remainingBalance);
      const newPaid=type==="REVERSAL"?oldPaid-applied:oldPaid+applied;
      const newRemaining=type==="REVERSAL"?oldRemaining+applied:oldRemaining-applied;
      const newStatus=newRemaining===0n?"PAID":newPaid>0n?"PARTIALLY_PAID":(Date.parse(schedule.dueDate)<Date.now()?"OVERDUE":"DUE");
      statements.push(
        db.prepare("UPDATE LoanSchedule SET amountPaid=?,remainingBalance=?,status=?,paidAt=?,updatedAt=? WHERE id=? AND loanId=? AND amountPaid=? AND remainingBalance=? AND EXISTS (SELECT 1 FROM Loan WHERE id=? AND updatedAt=?)")
          .bind(newPaid.toString(),newRemaining.toString(),newStatus,newRemaining===0n?token:null,token,schedule.id,loanId,oldPaid.toString(),oldRemaining.toString(),loanId,token),
        db.prepare(`INSERT INTO LoanTransaction (id,loanId,scheduleId,type,amount,reference,reason,idempotencyKey,createdBy,createdAt)
          SELECT ?,?,?,?,?,?,?,?,?,? WHERE changes()=1`)
          .bind(transactionId,loanId,schedule.id,type,applied.toString(),`ADJ-${token}-${i+1}`,reason,`adjust:${transactionId}`,auth.user.id,token),
        db.prepare("INSERT INTO LoanTransaction (id,loanId,type,amount,createdBy,createdAt) SELECT ?,NULL,'ADJUSTMENT',0,'system',? WHERE changes()!=1")
          .bind(uid(),token),
      );
    }
    statements.push(db.prepare("UPDATE Loan SET outstandingBalance=?,totalPaid=?,status=?,updatedAt=? WHERE id=? AND updatedAt=?")
      .bind(outstanding.toString(),totalPaid.toString(),outstanding===0n?"COMPLETED":(loan.status==="COMPLETED"?"ACTIVE":loan.status),token,loanId,token));
    const results=await db.batch(statements);
    if(results.some((r)=>Number(r?.meta?.changes??0)!==1))throw new PaymentError(409,"Loan or installment changed during adjustment. No changes were committed; refresh and try again.");
    await recordAudit(db,{userId:loan.clientId,actorId:auth.user.id,action:"LEDGER_ADJUSTMENT",entityType:"Loan",entityId:loanId,ipAddress:auth.context.ipAddress,userAgent:auth.context.userAgent,metadata:{amount:String(amount),reason,type,allocations:allocations.map(({schedule,applied})=>({scheduleId:schedule.id,amount:String(applied)}))}});
    return json({loanId,type,amount:Number(amount),allocations:allocations.map(({schedule,applied},i)=>({transactionId:transactionIds[i],scheduleId:schedule.id,installmentNumber:schedule.installmentNumber,amount:Number(applied)}))},201);
  }
  throw new PaymentError(404,"Endpoint not found.");
}
export async function handlePaymentRequest(request,env,prefix){
  try{
    const path=new URL(request.url).pathname.slice(prefix.length)||"/";
    return prefix==="/api/v1/client"?await clientPaymentRoute(request,env,path):await adminPaymentRoute(request,env,path);
  }catch(error){return errorResponse(error);}
}
