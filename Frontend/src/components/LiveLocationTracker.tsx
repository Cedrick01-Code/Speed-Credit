import { useEffect, useRef, useState } from "react";
import { MapPin, MapPinOff, Radio, ShieldCheck } from "lucide-react";
import { api } from "../services/api";

type Coords = { lat:number; lng:number; accuracy:number };
type LiveLocationTrackerProps = { enabled:boolean };
declare global { interface Window { SpeedCreditNative?: { startTracking(token:string):void; stopTracking():void } } }

export default function LiveLocationTracker({enabled}:LiveLocationTrackerProps){
 const [sharing,setSharing]=useState(false);
 const [message,setMessage]=useState("");
 const [lastSent,setLastSent]=useState<string|null>(null);
 const watchId=useRef<number|null>(null);
 const latest=useRef<Coords|null>(null);
 const busy=useRef(false);
 const sharingRef=useRef(false);

 const sendLatest=async()=>{
  if(!latest.current||busy.current||!sharingRef.current)return;
  busy.current=true;
  try{
   await api.post("/api/v1/location/update",latest.current);
   setLastSent(new Date().toISOString());
   setMessage("");
  }catch(e){setMessage(e instanceof Error?e.message:"Location update failed.");}
  finally{busy.current=false;}
 };

 const enableAndroidBackground=async()=>{
  try{
   const result=await api.post<{trackingToken:string}>("/api/v1/location/start");
   window.SpeedCreditNative?.startTracking(result.trackingToken);
   setMessage("Android background sharing requested. Grant the Android background-location permission and keep the ongoing notification visible.");
  }catch(e){setMessage(e instanceof Error?e.message:"Could not enable Android background sharing.");}
 };

 const stop=async()=>{
  if(watchId.current!==null&&"geolocation"in navigator)navigator.geolocation.clearWatch(watchId.current);
  watchId.current=null;latest.current=null;sharingRef.current=false;setSharing(false);
  try{await api.post("/api/v1/location/stop");}catch{/* session may already have ended */}
  window.SpeedCreditNative?.stopTracking();
 };

 const start=()=>{
  if(!enabled||!("geolocation"in navigator)){setMessage("Location services are not available in this browser.");return;}
  if(!window.isSecureContext){setMessage("Location sharing requires a secure HTTPS connection.");return;}
  setMessage("Waiting for a precise GPS fix…");
  const id=navigator.geolocation.watchPosition(
   position=>{
    latest.current={lat:position.coords.latitude,lng:position.coords.longitude,accuracy:position.coords.accuracy};
    sharingRef.current=true;setSharing(true);
    void sendLatest();
   },
   error=>{
    sharingRef.current=false;setSharing(false);
    setMessage(error.code===error.PERMISSION_DENIED?"Location permission was denied. Enable it in browser settings to share again.":"GPS is temporarily unavailable. Check device location services and retry.");
   },
   {enableHighAccuracy:true,maximumAge:0,timeout:20000}
  );
  watchId.current=id;
 };

 useEffect(()=>{
  if(!enabled){if(watchId.current!==null&&"geolocation"in navigator)navigator.geolocation.clearWatch(watchId.current);watchId.current=null;setSharing(false);return;}
  return ()=>{if(watchId.current!==null&&"geolocation"in navigator)navigator.geolocation.clearWatch(watchId.current);watchId.current=null;};
 },[enabled]);

 useEffect(()=>{
  if(!sharing)return;
  const timer=window.setInterval(()=>void sendLatest(),30000);
  return()=>window.clearInterval(timer);
 },[sharing]);

 if(!enabled)return null;
 return <div className="fixed bottom-3 right-3 z-[70] w-[min(22rem,calc(100vw-1.5rem))] rounded-2xl border border-slate-700 bg-slate-950/95 p-3 text-slate-100 shadow-2xl backdrop-blur">
  <div className="flex items-start gap-3">
   <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${sharing?"bg-emerald-500/15 text-emerald-300":"bg-slate-800 text-slate-300"}`}>
    {sharing?<Radio size={18}/>:<MapPin size={18}/>}
   </div>
   <div className="min-w-0 flex-1">
    <p className="text-sm font-semibold">{sharing?"Live location sharing is ON":"Location sharing is OFF"}</p>
    <p className="mt-0.5 text-[11px] leading-4 text-slate-400">{sharing?"Your latest GPS position is shared with authorized Security Admins while this app is open.":"Choose Start sharing to send live GPS updates to authorized Security Admins."}</p>
    {lastSent&&sharing&&<p className="mt-1 text-[10px] text-emerald-300">Last update: {new Date(lastSent).toLocaleTimeString()}</p>}
    {message&&<p role="status" className="mt-1 text-[11px] text-amber-300">{message}</p>}
   </div>
  </div>
  <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-800 pt-2">
   <span className="flex items-center gap-1 text-[10px] text-slate-500"><ShieldCheck size={12}/> User-controlled GPS sharing</span>
   {window.SpeedCreditNative&&sharing&&lastSent&&<button onClick={()=>void enableAndroidBackground()} className="rounded-lg border border-sky-500/30 px-2 py-1.5 text-[10px] text-sky-300 hover:bg-sky-500/10">Enable Android background</button>}
   {sharing?<button onClick={()=>void stop()} className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/10"><MapPinOff size={13}/>Stop sharing</button>:<button onClick={start} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"><MapPin size={13}/>Start sharing</button>}
  </div>
 </div>;
}
