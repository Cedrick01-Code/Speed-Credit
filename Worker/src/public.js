import { queueNotificationDeliveries } from "./delivery.js";

const uid=()=>crypto.randomUUID(),now=()=>new Date().toISOString();
class PublicError extends Error{constructor(status,message){super(message);this.status=status;}}
const ok=(data,status=200)=>new Response(JSON.stringify({status:"success",data}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const fail=(e)=>{const status=Number.isInteger(e?.status)?e.status:500;return new Response(JSON.stringify({status:"error",message:status===500?"Service unavailable.":e.message}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});};
async function body(request){try{return await request.json();}catch{throw new PublicError(400,"Invalid JSON body.");}}
function str(v,name,min,max){if(typeof v!=="string"||v.trim().length<min||v.length>max)throw new PublicError(400,name+" is invalid.");return v.trim();}
function localSupportReply(question){
 const text=question.toLowerCase();
 if(/status|approved|application|apply|loan request/.test(text))return "To apply, sign in or create an account, complete verification, and submit the loan amount, purpose, and repayment period. The loan team reviews each application; submission does not guarantee approval. For a specific application status, check My Loans or contact the loan team.";
 if(/payment|pay|evidence|partial|installment|receipt|proof/.test(text))return "Open Payment Evidence, select the installment, choose the full available balance or enter a partial amount, select your payment channel, and upload your receipt. You can submit separate evidence items for one installment. Pending amounts are reserved, and the balance updates after the loan team approves the evidence.";
 if(/schedule|due date|countdown|repay/.test(text))return "Your repayment schedule lists each installment, due date, amount, and current balance. An approved partial payment reduces the balance and leaves the installment partially paid until the rest is approved.";
 if(/password|forgot|reset|contact|email|phone|verification/.test(text))return "Use Forgot Password on the sign-in page to request a recovery code through a registered or verified recovery contact. To change your email or phone, open Profile and verify first through your existing contact, then verify the new contact.";
 if(/message|support|contact/.test(text))return "You can send a message from the Contact page or contact the loan team from your account. Never send your password or verification code in a message.";
 return "I can help with loan applications, repayment schedules, payment evidence, and account recovery. What would you like help with? For a private account status, check your portal or contact the loan team.";
}
async function notifyLoanAdmins(db,title,message){
 const admins=await db.prepare("SELECT id FROM User WHERE role='LOAN_ADMIN' AND status='ACTIVE'").all();
 for(const admin of admins.results??[]){
  const notificationId=uid();
  await db.prepare("INSERT INTO Notification (id,userId,title,message,type,read,createdAt) VALUES (?,?,?,?,?,0,?)").bind(notificationId,admin.id,title,message,"INFO",now()).run();
  await queueNotificationDeliveries(db,notificationId,admin.id);
 }
}
async function chat(request,env){
 let data=await body(request),message=str(data.message,"Message",1,1500),history=Array.isArray(data.history)?data.history.slice(-8):[];
 if(history.some(x=>!x||!["user","model"].includes(x.role)||typeof x.text!=="string"||x.text.length>1500))throw new PublicError(400,"Chat history is invalid.");
 if(!env.GEMINI_API_KEY)return ok({reply:localSupportReply(message),source:"local-help"});
 const model=env.GEMINI_MODEL||"gemini-2.5-flash-lite";
 try{
  const response=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,{method:"POST",headers:{"content-type":"application/json"},signal:AbortSignal.timeout(7000),body:JSON.stringify({
   systemInstruction:{parts:[{text:"You are Speed Credit support. Explain loan applications, approval steps, repayment schedules, partial and full payments, and payment evidence in plain language. Never claim guaranteed approval, request passwords or verification codes, reveal private account data, or invent a user account status. Direct account-specific status questions to the authenticated portal or loan administrator."}]},
   contents:[...history,{role:"user",parts:[{text:message}]}].map((item)=>({role:item.role,parts:[{text:item.text}]})),
   generationConfig:{temperature:0.3,maxOutputTokens:500},
  })});
  const payload=await response.json().catch(()=>({}));
  const reply=payload.candidates?.[0]?.content?.parts?.map((part)=>part.text??"").join("").trim();
  if(response.ok&&reply)return ok({reply,source:"gemini"});
 }catch{/* Fall back to deterministic help text. */}
 return ok({reply:localSupportReply(message),source:"local-help"});
}
const GUIDE=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Speed Credit guide</title><style>body{font:16px/1.6 system-ui;max-width:820px;margin:3rem auto;padding:0 1rem;color:#1e293b}h1,h2{color:#0f766e}li{margin:.4rem 0}</style></head><body><h1>Speed Credit system guide</h1><p>This guide explains the customer-facing loan and payment process.</p><h2>Applying</h2><ol><li>Create and verify your account using your contact details.</li><li>Submit a loan application with the requested identity, amount, purpose, and repayment period.</li><li>The loan team reviews the application. Submission does not guarantee approval.</li><li>If approved, the administrator records the loan terms and start date. Your repayment schedule shows the due dates and amounts.</li></ol><h2>Making payments</h2><ol><li>Open Payment Evidence and select an eligible installment.</li><li>Choose the full available balance or enter a partial amount.</li><li>Select the payment channel, optionally add a reference, and attach proof of payment.</li><li>You may submit more than one proof for an installment. Pending submissions reserve their amounts; the installment updates after approval.</li></ol><h2>Account and support</h2><p>Payment History shows submitted evidence and its review status. Notifications show account updates. Use Forgot Password to request a recovery code through a registered contact. Never share your password or verification code.</p><p>For a question about a specific account, sign in or contact the loan team.</p></body></html>`;
function base64Bytes(value) {
 const binary=atob(value);
 return Uint8Array.from(binary,(character)=>character.charCodeAt(0));
}
export async function verifyResendWebhookSignature(rawBody,headers,secret,nowSeconds=Math.floor(Date.now()/1000)) {
 if(!secret||!secret.startsWith("whsec_"))return false;
 const id=headers.get("svix-id"),timestamp=headers.get("svix-timestamp"),signature=headers.get("svix-signature");
 if(!id||!timestamp||!signature)return false;
 const seconds=Number(timestamp);
 if(!Number.isInteger(seconds)||Math.abs(nowSeconds-seconds)>300)return false;
 let keyBytes;
 try{keyBytes=base64Bytes(secret.slice(6));}catch{return false;}
 const key=await crypto.subtle.importKey("raw",keyBytes,{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const signed=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(id+"."+timestamp+"."+rawBody));
 const expected=btoa(String.fromCharCode(...new Uint8Array(signed)));
 return signature.split(" ").some((entry)=>{
  const [version,value]=entry.split(",");
  if(version!=="v1"||!value||value.length!==expected.length)return false;
  let difference=0;
  for(let i=0;i<value.length;i++)difference|=value.charCodeAt(i)^expected.charCodeAt(i);
  return difference===0;
 });
}
async function resendWebhook(request,env) {
 if(!env.RESEND_WEBHOOK_SECRET)throw new PublicError(503,"Email webhook verification is not configured.");
 const raw=await request.text();
 if(!(await verifyResendWebhookSignature(raw,request.headers,env.RESEND_WEBHOOK_SECRET)))throw new PublicError(401,"Invalid email webhook signature.");
 let event;
 try{event=JSON.parse(raw);}catch{throw new PublicError(400,"Invalid email webhook payload.");}
 const emailId=event?.data?.email_id??event?.data?.id;
 if(typeof emailId!=="string"||!emailId)return ok({received:true,matched:false});
 const type=String(event.type??"");
 let status=null,error=null,terminal=false;
 if(type==="email.delivered")status="DELIVERED";
 else if(type==="email.sent"||type==="email.delivery_delayed")status="SENT";
 else if(["email.bounced","email.failed","email.complained"].includes(type)){
  status="FAILED";terminal=true;
  error=String(event.data?.bounce?.message??event.data?.reason??type).slice(0,1000);
 } else return ok({received:true,ignored:true});
 const deliveredAt=status==="DELIVERED"?(event.created_at??event.data?.created_at??now()):null;
 const result=await env.DB.prepare(`UPDATE NotificationDelivery SET status=?,deliveredAt=COALESCE(?,deliveredAt),
   error=?,attempts=CASE WHEN ?=1 THEN 5 ELSE attempts END,nextAttemptAt=CASE WHEN ?=1 THEN NULL ELSE nextAttemptAt END
   WHERE provider='resend' AND channel='EMAIL' AND providerRef=?`)
  .bind(status,deliveredAt,error,terminal?1:0,terminal?1:0,emailId).run();
 return ok({received:true,matched:Number(result.meta?.changes??0)>0});
}
export async function handlePublicRequest(request,env,path){
 try{
  if(request.method==="POST"&&path==="/webhooks/resend")return await resendWebhook(request,env);
  if(request.method==="POST"&&path==="/chat"){
   if(env.CHAT_RATE_LIMITER){const ip=request.headers.get("CF-Connecting-IP")||"unknown";const {success}=await env.CHAT_RATE_LIMITER.limit({key:ip});if(!success)throw new PublicError(429,"Too many chat requests. Try again shortly.");}
   return await chat(request,env);
  }
  if(request.method==="POST"&&path==="/contact"){
   if(env.CONTACT_RATE_LIMITER){const ip=request.headers.get("CF-Connecting-IP")||"unknown";const {success}=await env.CONTACT_RATE_LIMITER.limit({key:ip});if(!success)throw new PublicError(429,"Too many messages from this address. Try again later.");}
   const data=await body(request),name=str(data.name,"Name",2,200),email=str(data.email,"Email",5,254).toLowerCase(),phone=data.phone?str(data.phone,"Phone",7,20):null,subject=data.subject?str(data.subject,"Subject",1,200):null,message=str(data.message,"Message",5,5000);
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new PublicError(400,"A valid email is required.");
   const db=env.DB,id=uid();
   await db.prepare("INSERT INTO ClientMessage (id,name,email,phone,subject,message,read,createdAt) VALUES (?,?,?,?,?,?,0,?)").bind(id,name,email,phone,subject,message,now()).run();
   await notifyLoanAdmins(db,"New message from "+name,message.slice(0,300));
   return ok({received:true,id},201);
  }
  if(request.method==="GET"&&path==="/config"){
   const policy=await env.DB.prepare("SELECT sessionTimeoutMinutes FROM SecurityPolicy WHERE id='GLOBAL_POLICY'").first();
   return ok({currency:"RWF",maxRepaymentPeriods:6,frequencies:["WEEKLY","BIWEEKLY","MONTHLY"],idleTimeoutMs:Number(policy?.sessionTimeoutMinutes??5)*60000});
  }
  if(request.method==="GET"&&path==="/guide")return new Response(GUIDE,{status:200,headers:{"content-type":"text/html; charset=utf-8","cache-control":"public, max-age=3600"}});
  throw new PublicError(404,"Endpoint not found.");
 }catch(error){return fail(error);}
}
