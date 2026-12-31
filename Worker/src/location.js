import { requireRoles } from "./auth.js";

const response=(data,status=200)=>new Response(JSON.stringify({status:"success",data}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const failure=(status,message)=>new Response(JSON.stringify({status:"error",message}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const now=()=>new Date().toISOString();
const geocodeCache=new Map();
async function resolveAdministrativeArea(lat,lng){
 const key=lat.toFixed(5)+","+lng.toFixed(5),cached=geocodeCache.get(key);
 if(cached&&Date.now()-cached.at<24*60*60*1000)return cached.value;
 // Rwanda's 2022 sector polygons from the national government GIS service.
 // A point-in-polygon query returns the administrative sector, not a nearby
 // neighbourhood name such as Kibagabaga.
 const endpoint="https://gh.space.gov.rw/server/rest/services/Admin_Boundaries/FeatureServer/3/query";
 const params=new URLSearchParams({
  where:"1=1",
  geometry:JSON.stringify({x:lng,y:lat,spatialReference:{wkid:4326}}),
  geometryType:"esriGeometryPoint",
  inSR:"4326",
  spatialRel:"esriSpatialRelIntersects",
  outFields:"province,district,sector",
  returnGeometry:"false",
  f:"json"
 });
 const response=await fetch(endpoint+"?"+params.toString(),{headers:{"accept":"application/json"}});
 if(!response.ok)throw new Error("Rwanda administrative boundary service is unavailable.");
 const data=await response.json();
 if(data.error)throw new Error(data.error.message||"Rwanda administrative boundary lookup failed.");
 const attributes=data.features?.[0]?.attributes;
 if(!attributes?.district||!attributes?.sector)throw new Error("GPS point is outside the Rwanda administrative boundary dataset.");
 const value={district:String(attributes.district),sector:String(attributes.sector)};
 geocodeCache.set(key,{at:Date.now(),value});
 return value;
}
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
  if(method==="GET"&&path==="/me"){
   const auth=await requireRoles(request,env,["CLIENT"]);
   const [user,live]=await Promise.all([
    db.prepare("SELECT lat,lng,district,sector,lastLocationVerifiedAt FROM User WHERE id=?").bind(auth.user.id).first(),
    db.prepare("SELECT lat,lng,accuracy,district,sector,updatedAt FROM UserLiveLocation WHERE userId=? AND sharingEnabled=1 AND expiresAt>?").bind(auth.user.id,now()).first()
   ]);
   return response({location:live??(user?.lat!=null&&user?.lng!=null?{lat:user.lat,lng:user.lng,accuracy:null,district:user.district??null,sector:user.sector??null,updatedAt:user.lastLocationVerifiedAt??null}:null),sharing:Boolean(live)});
  }
  if(method==="GET"&&path==="/resolve"){
   const url=new URL(request.url),lat=Number(url.searchParams.get("lat")),lng=Number(url.searchParams.get("lng"));
   if(!Number.isFinite(lat)||!Number.isFinite(lng)||lat < -90||lat>90||lng < -180||lng>180)return failure(400,"Valid GPS coordinates are required.");
   const area=await resolveAdministrativeArea(lat,lng);
   return response(area);
  }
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
   let district=profile?.district??null;
   let sector=profile?.sector??null;
   try{
    const area=await resolveAdministrativeArea(lat,lng);
    district=area.district;
    sector=area.sector;
   }catch{/* Preserve profile labels only if the official boundary service is temporarily unavailable. */}
   await db.prepare(`INSERT INTO UserLiveLocation(userId,lat,lng,accuracy,district,sector,sharingEnabled,updatedAt,expiresAt)
    VALUES(?,?,?,?,?,?,1,?,?) ON CONFLICT(userId) DO UPDATE SET lat=excluded.lat,lng=excluded.lng,accuracy=excluded.accuracy,
    district=COALESCE(excluded.district,UserLiveLocation.district),sector=COALESCE(excluded.sector,UserLiveLocation.sector),
    sharingEnabled=1,updatedAt=excluded.updatedAt,expiresAt=excluded.expiresAt`)
    .bind(identity.userId,lat,lng,accuracy,district,sector,timestamp,expires).run();
   await db.prepare("UPDATE User SET lat=?,lng=?,district=COALESCE(?,district),sector=COALESCE(?,sector),lastLocationVerifiedAt=?,updatedAt=? WHERE id=?")
    .bind(lat,lng,district,sector,timestamp,timestamp,identity.userId).run();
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
