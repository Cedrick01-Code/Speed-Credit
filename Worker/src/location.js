import { requireRoles } from "./auth.js";

const response=(data,status=200)=>new Response(JSON.stringify({status:"success",data}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const failure=(status,message)=>new Response(JSON.stringify({status:"error",message}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const now=()=>new Date().toISOString();
function bearer(request){return (request.headers.get("Authorization")??"").replace(/^Bearer\s+/i,"").trim();}
async function hash(value){const bytes=new TextEncoder().encode(value);const digest=await crypto.subtle.digest("SHA-256",bytes);return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");}
function randomToken(){const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);return Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");}
async function locationIdentity(request,env,path){
 const token=bearer(request);
 if(token){
  const tokenHash=await hash(token);
  const row=await env.DB.prepare(`SELECT l.userId,u.status FROM UserLiveLocation l JOIN User u ON u.id=l.userId
   WHERE l.trackingTokenHash=? AND l.trackingTokenExpiresAt>? LIMIT 1`).bind(tokenHash,now()).first();
  if(row&&row.status==="ACTIVE")return {userId:row.userId,native:true};
 }
 const auth=await requireRoles(request,env,["CLIENT","LOAN_ADMIN","SECURITY_ADMIN"]);
 return {userId:auth.user.id,native:false};
}
export async function handleLocationRequest(request,env,path){
 try{
  const db=env.DB,method=request.method;
  if(method==="POST"&&path==="/start"){
   const auth=await requireRoles(request,env,["CLIENT","LOAN_ADMIN","SECURITY_ADMIN"]);
   const token=randomToken(),expires=new Date(Date.now()+12*60*60*1000).toISOString();
   const updated=await db.prepare("UPDATE UserLiveLocation SET trackingTokenHash=?,trackingTokenExpiresAt=? WHERE userId=?")
    .bind(await hash(token),expires,auth.user.id).run();
   if(Number(updated.meta?.changes??0)!==1)return failure(409,"Start browser location sharing first, then enable Android background sharing.");
   return response({trackingToken:token,expiresAt:expires});
  }
  if(method==="POST"&&path==="/update"){
   let d={};try{d=await request.json();}catch{return failure(400,"Invalid location payload.");}
   const lat=Number(d.lat),lng=Number(d.lng),accuracy=d.accuracy==null?null:Number(d.accuracy);
   if(!Number.isFinite(lat)||!Number.isFinite(lng)||lat < -90||lat>90||lng < -180||lng>180)return failure(400,"Valid GPS coordinates are required.");
   if(accuracy!==null&&(!Number.isFinite(accuracy)||accuracy<0||accuracy>100000))return failure(400,"GPS accuracy is invalid.");
   const identity=await locationIdentity(request,env,path),timestamp=now(),expires=new Date(Date.now()+120000).toISOString();
   const profile=await db.prepare("SELECT district,sector FROM User WHERE id=?").bind(identity.userId).first();
   const district=typeof d.district==="string"?d.district.trim().slice(0,100):(profile?.district??null);
   const sector=typeof d.sector==="string"?d.sector.trim().slice(0,100):(profile?.sector??null);
   await db.prepare(`INSERT INTO UserLiveLocation(userId,lat,lng,accuracy,district,sector,sharingEnabled,updatedAt,expiresAt)
    VALUES(?,?,?,?,?,?,1,?,?) ON CONFLICT(userId) DO UPDATE SET lat=excluded.lat,lng=excluded.lng,accuracy=excluded.accuracy,
    district=COALESCE(excluded.district,UserLiveLocation.district),sector=COALESCE(excluded.sector,UserLiveLocation.sector),
    sharingEnabled=1,updatedAt=excluded.updatedAt,expiresAt=excluded.expiresAt`)
    .bind(identity.userId,lat,lng,accuracy,district,sector,timestamp,expires).run();
   return response({updated:true,updatedAt:timestamp});
  }
  if(method==="POST"&&path==="/stop"){
   const identity=await locationIdentity(request,env,path);
   await db.prepare("DELETE FROM UserLiveLocation WHERE userId=?").bind(identity.userId).run();
   return response({sharing:false});
  }
  return failure(404,"Endpoint not found.");
 }catch(e){return failure(Number.isInteger(e?.status)?e.status:500,e?.message??"Location service failed.");}
}
