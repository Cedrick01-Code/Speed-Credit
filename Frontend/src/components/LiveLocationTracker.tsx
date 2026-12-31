import { useCallback, useEffect, useRef } from "react";
import { api } from "../services/api";

type Coords = { lat:number; lng:number; accuracy:number };
type LiveLocationTrackerProps = { enabled:boolean };
declare global { interface Window { SpeedCreditNative?: { startTracking(token:string):void; stopTracking():void } } }

const CONSENT_KEY = "sc.liveLocationConsent.v1";

export default function LiveLocationTracker({enabled}:LiveLocationTrackerProps){
 const watchId=useRef<number|null>(null);
 const latest=useRef<Coords|null>(null);
 const busy=useRef(false);
 const sharing=useRef(false);
 const nativeStarted=useRef(false);

 const sendLatest=useCallback(async()=>{
  if(!latest.current||busy.current||!sharing.current)return;
  busy.current=true;
  try{
   await api.post("/api/v1/location/update",latest.current);
   if(window.SpeedCreditNative&&!nativeStarted.current){
    try{
     const result=await api.post<{trackingToken:string}>("/api/v1/location/start");
     window.SpeedCreditNative.startTracking(result.trackingToken);
     nativeStarted.current=true;
    }catch{/* Foreground GPS remains active if native background tracking is unavailable. */}
   }
  }catch{/* Retry on the next GPS reading or periodic update. */}
  finally{busy.current=false;}
 },[]);

 const stop=useCallback(()=>{
  if(watchId.current!==null&&"geolocation"in navigator)navigator.geolocation.clearWatch(watchId.current);
  watchId.current=null;latest.current=null;sharing.current=false;
  window.SpeedCreditNative?.stopTracking();nativeStarted.current=false;
  void api.post("/api/v1/location/stop").catch(()=>undefined);
 },[]);

 const start=useCallback(()=>{
  if(!enabled||localStorage.getItem(CONSENT_KEY)!=="granted"||!("geolocation"in navigator)||!window.isSecureContext||watchId.current!==null)return;
  sharing.current=true;
  watchId.current=navigator.geolocation.watchPosition(position=>{
   const {latitude:lat,longitude:lng,accuracy}=position.coords;
   if(!Number.isFinite(lat)||!Number.isFinite(lng)||!Number.isFinite(accuracy)||accuracy<=0||accuracy>5000)return;
   latest.current={lat,lng,accuracy};
   void sendLatest();
  },()=>undefined,{enableHighAccuracy:true,maximumAge:10000,timeout:25000});
 },[enabled,sendLatest]);

 useEffect(()=>{
  if(!enabled)return;
  const onConsentChange=()=>{if(localStorage.getItem(CONSENT_KEY)==="granted")start();else stop();};
  window.addEventListener("sc:location-consent-changed",onConsentChange);
  if(localStorage.getItem(CONSENT_KEY)!=="granted")return()=>window.removeEventListener("sc:location-consent-changed",onConsentChange);
  start();
  const timer=window.setInterval(()=>void sendLatest(),30000);
  const onVisible=()=>{if(document.visibilityState==="visible"&&watchId.current===null)start();};
  document.addEventListener("visibilitychange",onVisible);
  return()=>{
   window.clearInterval(timer);
   document.removeEventListener("visibilitychange",onVisible);
   window.removeEventListener("sc:location-consent-changed",onConsentChange);
   stop();
  };
 },[enabled,start,stop,sendLatest]);

 return null;
}
