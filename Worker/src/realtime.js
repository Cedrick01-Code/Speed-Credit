import { authenticate } from "./auth.js";
import { getSecurityPolicy } from "./security-db.js";

const encoder=new TextEncoder();
const delay=(ms)=>new Promise(resolve=>setTimeout(resolve,ms));
const jsonError=(error)=>{const status=Number.isInteger(error?.status)?error.status:500;return new Response(JSON.stringify({status:"error",message:status===500?"Realtime connection failed.":error.message}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});};
function event(topic){return encoder.encode(`event: invalidate\ndata: ${JSON.stringify({topic,at:new Date().toISOString()})}\n\n`);}
export async function handleRealtimeRequest(request,env){
 let auth;
 try{auth=await authenticate(request,env,false);}catch(error){return jsonError(error);}
 const {user,session}=auth,db=env.DB,policy=await getSecurityPolicy(db),idleLimit=policy.sessionTimeoutMinutes*60000;
 let closed=false,controllerRef=null,cursor=new Date(Date.now()-1000).toISOString(),lastHeartbeat=Date.now();
 const close=()=>{closed=true;try{controllerRef?.close();}catch{}};
 request.signal.addEventListener("abort",close,{once:true});
 const stream=new ReadableStream({
  start(controller){
   controllerRef=controller;
   controller.enqueue(encoder.encode(`event: ready\ndata: ${JSON.stringify({connected:true})}\n\n`));
   (async()=>{
    while(!closed){
     await delay(5000);if(closed)break;
     try{
      const [currentSession,currentUser]=await Promise.all([
       db.prepare("SELECT * FROM Session WHERE sessionId=?").bind(session.sessionId).first(),
       db.prepare("SELECT status FROM User WHERE id=?").bind(user.id).first(),
      ]);
      const timestamp=Date.now();
      if(!currentSession||currentSession.revokedAt||Date.parse(currentSession.expiresAt)<=timestamp||!currentUser||currentUser.status!=="ACTIVE"||timestamp-Date.parse(currentSession.lastActivity)>idleLimit){close();break;}
      const topics=[];
      const notifications=await db.prepare("SELECT COUNT(*) AS total FROM Notification WHERE userId=? AND createdAt>?").bind(user.id,cursor).first();
      if(Number(notifications?.total??0)>0)topics.push("notifications");
      let businessCount=0;
      if(user.role==="CLIENT"){
       const results=await Promise.all([
        db.prepare("SELECT COUNT(*) AS total FROM LoanApplication WHERE clientId=? AND updatedAt>?").bind(user.id,cursor).first(),
        db.prepare("SELECT COUNT(*) AS total FROM Loan WHERE clientId=? AND updatedAt>?").bind(user.id,cursor).first(),
        db.prepare("SELECT COUNT(*) AS total FROM PaymentSubmission WHERE clientId=? AND updatedAt>?").bind(user.id,cursor).first(),
       ]);
       businessCount=results.reduce((n,r)=>n+Number(r?.total??0),0);
      }else if(user.role==="LOAN_ADMIN"){
       const results=await Promise.all([
        db.prepare("SELECT COUNT(*) AS total FROM LoanApplication WHERE updatedAt>?").bind(cursor).first(),
        db.prepare("SELECT COUNT(*) AS total FROM Loan WHERE updatedAt>?").bind(cursor).first(),
        db.prepare("SELECT COUNT(*) AS total FROM PaymentSubmission WHERE updatedAt>?").bind(cursor).first(),
       ]);
       businessCount=results.reduce((n,r)=>n+Number(r?.total??0),0);
       const support=await db.prepare("SELECT (SELECT COUNT(*) FROM ClientMessage WHERE createdAt>?) + (SELECT COUNT(*) FROM ClientMessageReply WHERE createdAt>?) AS total").bind(cursor,cursor).first();
       if(Number(support?.total??0)>0)topics.push("support");
      }
      if(businessCount>0)topics.push("business");
      if(user.role==="SECURITY_ADMIN"){
       const security=await db.prepare("SELECT (SELECT COUNT(*) FROM SecurityEvent WHERE createdAt>?) + (SELECT COUNT(*) FROM AuditLog WHERE createdAt>?) AS total").bind(cursor,cursor).first();
       if(Number(security?.total??0)>0)topics.push("security");
      }
      for(const topic of [...new Set(topics)])controller.enqueue(event(topic));
      cursor=new Date(timestamp).toISOString();
      if(timestamp-lastHeartbeat>=25000){controller.enqueue(encoder.encode(": heartbeat\n\n"));lastHeartbeat=timestamp;}
     }catch{close();break;}
    }
   })().catch(close);
  },
  cancel(){closed=true;},
 });
 return new Response(stream,{status:200,headers:{"content-type":"text/event-stream; charset=utf-8","cache-control":"no-cache, no-transform","connection":"keep-alive","x-accel-buffering":"no"}});
}
