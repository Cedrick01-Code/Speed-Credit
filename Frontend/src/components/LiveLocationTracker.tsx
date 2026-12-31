import { useCallback, useEffect, useRef, useState } from "react";
import { MapPin, MapPinOff, Radio, ShieldCheck } from "lucide-react";
import { api } from "../services/api";

type Coords = { lat:number; lng:number; accuracy:number; district?:string; sector?:string };
type LiveLocationTrackerProps = { enabled:boolean };
declare global { interface Window { SpeedCreditNative?: { startTracking(token:string):void; stopTracking():void } } }

const CONSENT_KEY = "sc.liveLocationConsent.v1";

export default function LiveLocationTracker({enabled}:LiveLocationTrackerProps){
 const [sharing,setSharing]=useState(false);
 const [consent,setConsent]=useState<"unknown"|"granted"|"declined">(()=>localStorage.getItem(CONSENT_KEY)==="granted"?"granted":localStorage.getItem(CONSENT_KEY)==="declined"?"declined":"unknown");
 const [message,setMessage]=useState("");
 const [lastSent,setLastSent]=useState<string|null>(null);
 const watchId=useRef<number|null>(null);
 const latest=useRef<Coords|null>(null);
 const busy=useRef(false);
 const sharingRef=useRef(false);
 const nativeStarted=useRef(false);

 const sendLatest=useCallback(async()=>{
  if(!latest.current||busy.current||!sharingRef.current)return;
  busy.current=true;
  try{
   await api.post("/api/v1/location/update",latest.current);
   setLastSent(new Date().toISOString());
   if(window.SpeedCreditNative&&!nativeStarted.current){
    try{const result=await api.post<{trackingToken:string}>("/api/v1/location/start");window.SpeedCreditNative.startTracking(result.trackingToken);nativeStarted.current=true;}
    catch(e){setMessage(e instanceof Error?e.message:"Android background location could not start; live sharing continues while the app is open.");}
   }else{setMessage("");}
  }catch(e){setMessage(e instanceof Error?e.message:"Location update failed. Sharing will retry.");}
  finally{busy.current=false;}
 },[]);

 const stop=useCallback(async()=>{
  if(watchId.current!==null&&"geolocation"in navigator)navigator.geolocation.clearWatch(watchId.current);
  watchId.current=null;latest.current=null;sharingRef.current=false;setSharing(false);
  try{await api.post("/api/v1/location/stop");}catch{/* server-side expiry also closes stale sharing */}
  window.SpeedCreditNative?.stopTracking();nativeStarted.current=false;
 },[]);

 const start=useCallback(()=>{
  if(!enabled)return;
  if(!("geolocation"in navigator)){setMessage("This device does not provide location services.");return;}
  if(!window.isSecureContext){setMessage("Live sharing requires a secure HTTPS connection.");return;}
  if(watchId.current!==null)return;
  setMessage("Starting live GPS sharing…");
  const id=navigator.geolocation.watchPosition(position=>{
   const {latitude:lat,longitude:lng,accuracy}=position.coords;
   if(!Number.isFinite(lat)||!Number.isFinite(lng)||accuracy>100){setMessage("Waiting for a precise GPS fix (100 m accuracy or better)…");return;}
   latest.current={lat,lng,accuracy};
   sharingRef.current=true;setSharing(true);
   void sendLatest();
  },error=>{
   sharingRef.current=false;setSharing(false);
   setMessage(error.code===error.PERMISSION_DENIED?"Location permission was denied. Enable location for Speed Credit in device settings.":"GPS is temporarily unavailable. Sharing will resume when location is available.");
  },{enableHighAccuracy:true,maximumAge:10000,timeout:25000});
  watchId.current=id;
 },[enabled,sendLatest]);

 const accept=()=>{
  localStorage.setItem(CONSENT_KEY,"granted");setConsent("granted");setMessage("");
  start();
 };
 const decline=()=>{localStorage.setItem(CONSENT_KEY,"declined");setConsent("declined");setMessage("");};

 useEffect(()=>{
  if(!enabled)return;
  if(consent==="granted")start();
  return ()=>{if(watchId.current!==null&&"geolocation"in navigator)navigator.geolocation.clearWatch(watchId.current);watchId.current=null;sharingRef.current=false;};
 },[enabled,consent,start]);

 useEffect(()=>{
  if(!sharing)return;
  const timer=window.setInterval(()=>void sendLatest(),30000);
  return()=>window.clearInterval(timer);
 },[sharing,sendLatest]);

 useEffect(()=>{
  const onVisible=()=>{if(document.visibilityState==="visible"&&enabled&&consent==="granted"&&watchId.current===null)start();};
  document.addEventListener("visibilitychange",onVisible);
  return()=>document.removeEventListener("visibilitychange",onVisible);
 },[enabled,consent,start]);

 if(!enabled)return null;
 if(consent==="unknown")return <div className="fixed bottom-3 right-3 z-[70] w-[min(24rem,calc(100vw-1.5rem))] rounded-2xl border border-emerald-500/30 bg-slate-950/95 p-4 text-slate-100 shadow-2xl backdrop-blur" role="dialog" aria-labelledby="sc-location-consent-title">
  <div className="flex items-start gap-3"><div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-emerald-300"><MapPin size={18}/></div><div><p id="sc-location-consent-title" className="text-sm font-semibold">Enable live location sharing?</p><p className="mt-1 text-xs leading-5 text-slate-300">While signed in, Speed Credit will periodically send your GPS location to the system. Security Admins can view your live position and use it to locate you on a map. Your location is not shown to Loan Admins. You can stop sharing at any time.</p></div></div>
  <div className="mt-3 flex gap-2"><button onClick={accept} className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white">Allow and continue</button><button onClick={decline} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300">Not now</button></div>
 </div>;
 if(consent==="declined")return <div className="fixed bottom-3 right-3 z-[70] w-[min(22rem,calc(100vw-1.5rem))] rounded-2xl border border-slate-700 bg-slate-950/95 p-3 text-slate-100 shadow-2xl"><p className="text-xs text-slate-300">Live location sharing is off. Security Admin cannot see your live GPS position.</p><button onClick={accept} className="mt-2 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white">Enable live sharing</button></div>;
 return <div className="fixed bottom-3 right-3 z-[70] w-[min(22rem,calc(100vw-1.5rem))] rounded-2xl border border-slate-700 bg-slate-950/95 p-3 text-slate-100 shadow-2xl backdrop-blur">
  <div className="flex items-start gap-3"><div className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${sharing?"bg-emerald-500/15 text-emerald-300":"bg-amber-500/15 text-amber-300"}`}>{sharing?<Radio size={18}/>:<MapPin size={18}/>}</div><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{sharing?"Live location sharing is ON":"Connecting to GPS…"}</p><p className="mt-0.5 text-[11px] leading-4 text-slate-400">Your location is shared with Security Admin only while you are signed in.</p>{lastSent&&sharing&&<p className="mt-1 text-[10px] text-emerald-300">Last update: {new Date(lastSent).toLocaleTimeString()}</p>}{message&&<p role="status" className="mt-1 text-[11px] text-amber-300">{message}</p>}</div></div>
  <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-800 pt-2"><span className="flex items-center gap-1 text-[10px] text-slate-500"><ShieldCheck size={12}/> Consent saved on this device</span><button onClick={()=>{localStorage.setItem(CONSENT_KEY,"declined");setConsent("declined");void stop();}} className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-3 py-1.5 text-xs text-red-300"><MapPinOff size={13}/>Stop sharing</button></div>
 </div>;
}
