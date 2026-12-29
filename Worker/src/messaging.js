import { requireRoles } from "./auth.js";
import { recordAudit } from "./security-db.js";

const uid=()=>crypto.randomUUID(), now=()=>new Date().toISOString();
class MessageError extends Error{constructor(status,message){super(message);this.status=status;}}
const ok=(data,status=200)=>new Response(JSON.stringify({status:"success",data}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const fail=(e)=>{const status=Number.isInteger(e?.status)?e.status:500;return new Response(JSON.stringify({status:"error",message:status===500?"Message service failed.":e.message}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});};
const str=(v,name,min=1,max=4000)=>{if(typeof v!=="string"||v.trim().length<min||v.length>max)throw new MessageError(400,name+" is invalid.");return v.trim();};
async function sendMessage(env,channel,{to,subject,body,requestId}){
  if(channel==="EMAIL"){
    if(!env.RESEND_API_KEY||!env.RESEND_FROM)return {ok:false,skipped:true,provider:"resend",error:"Email provider is not configured."};
    try{
      const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{authorization:"Bearer "+env.RESEND_API_KEY,"content-type":"application/json","Idempotency-Key":requestId},body:JSON.stringify({from:env.RESEND_FROM,to:[to],subject:subject??"Reply from Speed Credit",text:body})});
      const result=await response.json().catch(()=>({}));
      return {ok:response.ok,provider:"resend",reference:result.id,error:response.ok?undefined:"Email delivery failed."};
    }catch{return {ok:false,provider:"resend",error:"Email service is unavailable."};}
  }
  if(channel==="WHATSAPP"){
    if(!env.WHATSAPP_SERVICE_URL||!env.WHATSAPP_SERVICE_SECRET)return {ok:false,skipped:true,provider:"whatsapp-web-service",error:"WhatsApp service is not configured."};
    try{
      const response=await fetch(env.WHATSAPP_SERVICE_URL.replace(/\/$/,"")+"/send-message",{method:"POST",headers:{authorization:"Bearer "+env.WHATSAPP_SERVICE_SECRET,"content-type":"application/json"},body:JSON.stringify({to,message:body,requestId}),signal:AbortSignal.timeout(12000)});
      const result=await response.json().catch(()=>({}));
      return {ok:response.ok,provider:"whatsapp-web-service",reference:result.data?.messageId??result.messageId,error:response.ok?undefined:"WhatsApp delivery failed."};
    }catch{return {ok:false,provider:"whatsapp-web-service",error:"WhatsApp service is unavailable."};}
  }
  return {ok:false,skipped:true,provider:"none",error:"Unsupported delivery channel."};
}
async function serviceRequest(env,path,method="GET"){
  if(!env.WHATSAPP_SERVICE_URL||!env.WHATSAPP_SERVICE_SECRET)throw new MessageError(503,"WhatsApp service authentication is not configured.");
  const response=await fetch(env.WHATSAPP_SERVICE_URL.replace(/\/$/,"")+path,{method,headers:{authorization:"Bearer "+env.WHATSAPP_SERVICE_SECRET,"content-type":"application/json"},signal:AbortSignal.timeout(12000)});
  const payload=await response.json().catch(()=>({}));
  if(!response.ok)throw new MessageError(response.status===401?502:response.status,payload.message??"WhatsApp service unavailable.");
  return payload.data??payload;
}
async function syncWhatsappStatuses(db,env,rows){
  const pending=rows.flatMap((m)=>m.replies??[]).filter((r)=>r.channel==="WHATSAPP"&&r.provider==="whatsapp-web-service"&&r.status==="SENT"&&r.providerRef).slice(-100);
  for(const reply of pending){
    try{
      const result=await serviceRequest(env,"/message-status/"+encodeURIComponent(reply.providerRef));
      if(result.state==="DELIVERED"||result.state==="READ"){
        const timestamp=result.updatedAt??now();
        await db.prepare("UPDATE ClientMessageReply SET status=?,deliveredAt=?,readAt=? WHERE id=?")
          .bind(result.state,result.state==="DELIVERED"?timestamp:reply.deliveredAt??timestamp,result.state==="READ"?timestamp:reply.readAt??null,reply.id).run();
      }
    }catch{/* Keep the last known status if WhatsApp is offline. */}
  }
}
async function loadMessages(db){
  const messages=await db.prepare("SELECT * FROM ClientMessage ORDER BY read ASC,createdAt DESC").all();
  const rows=[];
  for(const message of messages.results??[]){
    const replies=await db.prepare("SELECT r.*,u.fullName AS actorName,u.email AS actorEmail FROM ClientMessageReply r LEFT JOIN User u ON u.id=r.actorId WHERE r.messageId=? ORDER BY r.createdAt ASC").bind(message.id).all();
    rows.push({...message,read:Boolean(message.read),replies:replies.results??[]});
  }
  return rows;
}
export async function handleMessagingRequest(request,env,path){
  try{
    const auth=await requireRoles(request,env,["LOAN_ADMIN"]),db=env.DB;
    if(env.API_RATE_LIMITER){const {success}=await env.API_RATE_LIMITER.limit({key:"user:"+auth.user.id});if(!success)throw new MessageError(429,"Too many requests. Please slow down.");}
    if(request.method==="GET"&&path==="/messages"){
      let rows=await loadMessages(db);await syncWhatsappStatuses(db,env,rows);rows=await loadMessages(db);return ok(rows);
    }
    const replyMatch=path.match(/^\/messages\/([^/]+)\/replies$/);
    if(request.method==="POST"&&replyMatch){
      let data;try{data=await request.json();}catch{throw new MessageError(400,"Invalid JSON body.");}
      const channel=data.channel,body=str(data.body,"Reply",1,4000);
      if(!["EMAIL","WHATSAPP"].includes(channel))throw new MessageError(400,"Reply channel is invalid.");
      const messageId=decodeURIComponent(replyMatch[1]),message=await db.prepare("SELECT * FROM ClientMessage WHERE id=?").bind(messageId).first();
      if(!message)throw new MessageError(404,"Message not found.");
      const target=channel==="EMAIL"?message.email:message.phone;
      if(!target)throw new MessageError(400,`This message has no ${channel==="EMAIL"?"email address":"phone number"} to reply to.`);
      const id=uid(),timestamp=now();
      await db.prepare("INSERT INTO ClientMessageReply (id,messageId,actorId,channel,body,status,createdAt) VALUES (?,?,?,?,?,'QUEUED',?)").bind(id,messageId,auth.user.id,channel,body,timestamp).run();
      const delivery=await sendMessage(env,channel,{to:target,subject:channel==="EMAIL"?`Re: ${message.subject||"Your message to Speed Credit"}`:undefined,body,requestId:id});
      const status=delivery.ok?"SENT":delivery.skipped?"SKIPPED":"FAILED";
      await db.prepare("UPDATE ClientMessageReply SET status=?,provider=?,providerRef=?,deliveryError=?,sentAt=? WHERE id=?")
        .bind(status,delivery.provider,delivery.reference??null,delivery.error??null,delivery.ok?now():null,id).run();
      await db.prepare("UPDATE ClientMessage SET read=1 WHERE id=?").bind(messageId).run();
      await recordAudit(db,{actorId:auth.user.id,action:"CLIENT_MESSAGE_REPLIED",entityType:"ClientMessage",entityId:messageId,ipAddress:auth.context.ipAddress,userAgent:auth.context.userAgent,metadata:{channel,deliveryStatus:status,provider:delivery.provider}});
      const updated=await db.prepare("SELECT * FROM ClientMessageReply WHERE id=?").bind(id).first();
      return ok({...updated,accepted:delivery.ok},201);
    }
    const messageId=path.match(/^\/messages\/([^/]+)$/);
    if(request.method==="DELETE"&&messageId){
      const id=decodeURIComponent(messageId[1]),exists=await db.prepare("SELECT id FROM ClientMessage WHERE id=?").bind(id).first();
      if(!exists)throw new MessageError(404,"Message not found.");
      await db.batch([db.prepare("DELETE FROM ClientMessageReply WHERE messageId=?").bind(id),db.prepare("DELETE FROM ClientMessage WHERE id=?").bind(id)]);
      await recordAudit(db,{actorId:auth.user.id,action:"MESSAGE_DELETED",entityType:"ClientMessage",entityId:id,ipAddress:auth.context.ipAddress});
      return ok({deleted:true});
    }
    const readMatch=path.match(/^\/messages\/([^/]+)\/read$/);
    if(request.method==="POST"&&readMatch){
      const id=decodeURIComponent(readMatch[1]),result=await db.prepare("UPDATE ClientMessage SET read=1 WHERE id=?").bind(id).run();
      if(Number(result.meta?.changes??0)===0)throw new MessageError(404,"Message not found.");
      return ok({read:true});
    }
    throw new MessageError(404,"Endpoint not found.");
  }catch(error){return fail(error);}
}
