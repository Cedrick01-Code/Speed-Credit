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
 const data=await body(request),message=str(data.message,"Message",1,1500),history=Array.isArray(data.history)?data.history.slice(-8):[];
 if(history.some(x=>!x||!["user","model","assistant"].includes(x.role)||typeof x.text!=="string"||x.text.length>1500))throw new PublicError(400,"Chat history is invalid.");
 const system="You are Speed Credit Assistant. Give concise, accurate help about loan applications, approval steps, repayment schedules, partial and full payments, payment evidence, notifications and account settings. Never claim guaranteed approval, request passwords or one-time verification codes, reveal private account data, or invent a user's account status. Direct account-specific status questions to the authenticated portal or loan administrator.";
 if(env.AI){
  try{
   const model=env.WORKERS_AI_MODEL||"@cf/google/gemma-4-26b-a4b-it";
   const response=await env.AI.run(model,{
    messages:[{role:"system",content:system},...history.map(item=>({role:item.role==="model"?"assistant":item.role,content:item.text})),{role:"user",content:message}],
    temperature:0.25,max_tokens:600
   });
   const reply=(typeof response?.response==="string"?response.response:response?.choices?.[0]?.message?.content)?.trim();
   if(reply)return ok({reply,source:"cloudflare-workers-ai"});
  }catch{/* Continue to the configured legacy providers if Workers AI is temporarily unavailable. */}
 }
 const nvidiaKey=env.NVIDIA_API_TOKEN||env.NVIDIA_API_KEY;
 if(nvidiaKey){
  try{
   const response=await fetch("https://integrate.api.nvidia.com/v1/chat/completions",{method:"POST",headers:{"content-type":"application/json","authorization":"Bearer "+nvidiaKey},signal:AbortSignal.timeout(18000),body:JSON.stringify({
    model:env.NVIDIA_MODEL||"meta/llama-3.3-70b-instruct",
    messages:[{role:"system",content:system},...history.map(item=>({role:item.role==="model"?"assistant":item.role,content:item.text})),{role:"user",content:message}],
    temperature:0.25,max_tokens:600,stream:false
   })});
   const payload=await response.json().catch(()=>({}));
   const reply=payload.choices?.[0]?.message?.content?.trim();
   if(response.ok&&reply)return ok({reply,source:"nvidia"});
  }catch{/* Continue to configured fallback providers. */}
 }
 if(env.GEMINI_API_KEY){
  try{
   const model=env.GEMINI_MODEL||"gemini-2.5-flash-lite";
   const response=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,{method:"POST",headers:{"content-type":"application/json"},signal:AbortSignal.timeout(12000),body:JSON.stringify({
    systemInstruction:{parts:[{text:system}]},
    contents:[...history,{role:"user",text:message}].map(item=>({role:item.role==="model"?"model":"user",parts:[{text:item.text}]})),
    generationConfig:{temperature:0.3,maxOutputTokens:500}
   })});
   const payload=await response.json().catch(()=>({}));
   const reply=payload.candidates?.[0]?.content?.parts?.map(part=>part.text??"").join("").trim();
   if(response.ok&&reply)return ok({reply,source:"gemini"});
  }catch{/* Fall back to deterministic help text. */}
 }
 return ok({reply:localSupportReply(message),source:"local-help"});
}
const GUIDE=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Speed Credit guide</title><style>body{font:16px/1.6 system-ui;max-width:820px;margin:3rem auto;padding:0 1rem;color:#1e293b}h1,h2{color:#0f766e}li{margin:.4rem 0}</style></head><body><h1>Speed Credit system guide</h1><p>This guide explains the customer-facing loan and payment process.</p><h2>Applying</h2><ol><li>Create and verify your account using your contact details.</li><li>Submit a loan application with the requested identity, amount, purpose, and repayment period.</li><li>The loan team reviews the application. Submission does not guarantee approval.</li><li>If approved, the administrator records the loan terms and start date. Your repayment schedule shows the due dates and amounts.</li></ol><h2>Making payments</h2><ol><li>Open Payment Evidence and select an eligible installment.</li><li>Choose the full available balance or enter a partial amount.</li><li>Select the payment channel, optionally add a reference, and attach proof of payment.</li><li>You may submit more than one proof for an installment. Pending submissions reserve their amounts; the installment updates after approval.</li></ol><h2>Account and support</h2><p>Payment History shows submitted evidence and its review status. Notifications show account updates. Use Forgot Password to request a recovery code through a registered contact. Never share your password or verification code.</p><p>For a question about a specific account, sign in or contact the loan team.</p></body></html>`;
function base64Bytes(value) {
 const binary=atob(value);
 return Uint8Array.from(binary,(character)=>character.charCodeAt(0));
}
export async function handlePublicRequest(request,env,path){
 try{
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
