import { requireRoles } from "./auth.js";

const response=(data,status=200)=>new Response(JSON.stringify({status:"success",data}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const failure=(status,message)=>new Response(JSON.stringify({status:"error",message}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
export async function handleLocationRequest(request,env,path){
 try{
  const auth=await requireRoles(request,env,["CLIENT","LOAN_ADMIN","SECURITY_ADMIN"]);
  const db=env.DB, id=auth.user.id, method=request.method;
  if(method==="POST"&&path==="/update"){
   let d={};try{d=await request.json();}catch{return failure(400,"Invalid location payload.");}
   const lat=Number(d.lat),lng=Number(d.lng),accuracy=d.accuracy==null?null:Number(d.accuracy);
   if(!Number.isFinite(lat)||!Number.isFinite(lng)||lat < -90||lat>90||lng < -180||lng>180) return failure(400,"Valid GPS coordinates are required.");
   if(accuracy!==null&&(!Number.isFinite(accuracy)||accuracy<0||accuracy>100000))return failure(400,"GPS accuracy is invalid.");
   const timestamp=new Date().toISOString(),expires=new Date(Date.now()+120000).toISOString();
   const district=typeof d.district==="string"?d.district.trim().slice(0,100):null;
   const sector=typeof d.sector==="string"?d.sector.trim().slice(0,100):null;
   await db.prepare(`INSERT INTO UserLiveLocation(userId,lat,lng,accuracy,district,sector,sharingEnabled,updatedAt,expiresAt)
    VALUES(?,?,?,?,?,?,1,?,?) ON CONFLICT(userId) DO UPDATE SET lat=excluded.lat,lng=excluded.lng,accuracy=excluded.accuracy,district=excluded.district,sector=excluded.sector,sharingEnabled=1,updatedAt=excluded.updatedAt,expiresAt=excluded.expiresAt`)
    .bind(id,lat,lng,accuracy,district,sector,timestamp,expires).run();
   return response({updated:true,updatedAt:timestamp});
  }
  if(method==="POST"&&path==="/stop"){
   await db.prepare("DELETE FROM UserLiveLocation WHERE userId=?").bind(id).run();
   return response({sharing:false});
  }
  return failure(404,"Endpoint not found.");
 }catch(e){return failure(Number.isInteger(e?.status)?e.status:500,e?.message??"Location service failed.");}
}
