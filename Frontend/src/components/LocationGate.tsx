import { useCallback, useEffect, useRef, useState } from "react"
import { Link } from "react-router"
import { AlertTriangle, Crosshair, MapPin, ShieldCheck, Settings, RefreshCw } from "lucide-react"
import { createContext, useContext } from "react"

export type VerifiedLocation = { lat: number; lng: number; district: string; sector: string }
type GateState = "checking-permission" | "needs-settings" | "checking-gps" | "ready" | "error"
type LocationContextValue = { location: VerifiedLocation | null }

const LocationContext = createContext<LocationContextValue>({ location: null })
export function useVerifiedLocation() { return useContext(LocationContext) }

function getComponent(components: Array<{ long_name: string; types: string[] }>, types: string[]): string {
  for (const type of types) {
    const match = components.find((item) => Array.isArray(item.types) && item.types.includes(type))
    if (match?.long_name) return String(match.long_name)
  }
  return ""
}

const settingsHelp = [
  "Speed Credit will not open Android's permission popup. Enable location manually:",
  "",
  "IF SPEED CREDIT IS INSTALLED:",
  "1. Close Speed Credit.",
  "2. Long-press the Speed Credit app icon and open App info.",
  "3. Select Permissions → Location.",
  "4. Choose Allow only while using the app and enable Precise location.",
  "5. Reopen Speed Credit and tap “I've enabled location — check again”.",
  "",
  "IF USING CHROME:",
  "1. Open Chrome ⋮ → Settings → Site settings → Location.",
  "2. Find speed-credit.onrender.com and set it to Allow.",
  "3. Also open Android Settings → Apps → Chrome → Permissions → Location.",
  "4. Choose Allow only while using the app and enable precise location.",
  "5. Return here and tap “I've enabled location — check again”.",
  "",
  "Finally, make sure the phone's main Location setting is turned on."
].join("\n")

const gpsHelp = [
  "Location permission is enabled, but GPS could not provide a precise position.",
  "",
  "Turn on the phone's Location setting, keep precise location enabled for Speed Credit or Chrome, and retry. If indoors, move near a window or outside."
].join("\n")

export default function LocationGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<GateState>("checking-permission")
  const [location, setLocation] = useState<VerifiedLocation | null>(null)
  const [message, setMessage] = useState("Checking existing location permission…")
  const requestId = useRef(0)

  const showSettings = useCallback((reason = settingsHelp) => {
    requestId.current += 1
    setLocation(null)
    setState("needs-settings")
    setMessage(reason)
  }, [])

  const getGps = useCallback(() => {
    const id = ++requestId.current
    setState("checking-gps")
    setMessage("Getting your precise GPS position…")

    if (!navigator.geolocation) {
      setState("error")
      setMessage("This browser does not support GPS location. Please open Speed Credit in an updated Chrome browser.")
      return
    }

    // This is called only after the Permissions API reports "granted".
    // It therefore does not need to display a first-time permission prompt.
    navigator.geolocation.getCurrentPosition(async (position) => {
      if (id !== requestId.current) return
      const { latitude: lat, longitude: lng, accuracy } = position.coords

      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180 || !Number.isFinite(accuracy) || accuracy <= 0 || accuracy > 100) {
        setState("error")
        setMessage(gpsHelp)
        return
      }

      let district = ""
      let sector = ""
      const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined
      if (key) {
        try {
          const url = new URL("https://maps.googleapis.com/maps/api/geocode/json")
          url.searchParams.set("latlng", `${lat},${lng}`)
          url.searchParams.set("key", key)
          const response = await fetch(url.toString())
          if (!response.ok) throw new Error("Geocoding failed")
          const result = await response.json() as { results?: Array<{ address_components?: Array<{ long_name: string; types: string[] }> }> }
          const components = result.results?.[0]?.address_components ?? []
          district = getComponent(components, ["administrative_area_level_2", "locality"])
          sector = getComponent(components, ["administrative_area_level_3", "sublocality_level_1", "sublocality"])
        } catch {
          // GPS remains valid even when reverse geocoding is unavailable.
        }
      }

      if (id !== requestId.current) return
      setLocation({ lat, lng, district, sector })
      setState("ready")
      setMessage("")
    }, (error) => {
      if (id !== requestId.current) return
      setState("error")
      if (error.code === error.PERMISSION_DENIED) {
        setMessage("Android or the browser is still denying location. Open the settings below, allow location for both the app/browser and this website, then check again.\n\n" + settingsHelp)
      } else if (error.code === error.POSITION_UNAVAILABLE) {
        setMessage(gpsHelp)
      } else {
        setMessage("GPS took too long to respond. Turn on device Location services, move somewhere with a clearer sky view, and check again.")
      }
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 25000 })
  }, [])

  const checkPermission = useCallback(async () => {
    setState("checking-permission")
    setMessage("Checking Android and browser location access…")

    if (!("geolocation" in navigator)) {
      setState("error")
      setMessage("This browser does not support location services. Open Speed Credit in an updated Chrome browser.")
      return
    }

    if (!navigator.permissions?.query) {
      showSettings("This browser cannot check permission status safely. To avoid triggering Android's blocked permission popup, enable location manually using the instructions below, then return and try again.\n\n" + settingsHelp)
      return
    }

    try {
      const permission = await navigator.permissions.query({ name: "geolocation" as PermissionName })
      if (permission.state === "granted") {
        getGps()
      } else {
        showSettings(permission.state === "denied"
          ? "Location is currently blocked for this website or browser. Enable it in Android and browser settings, then check again.\n\n" + settingsHelp
          : "Location has not been enabled yet. Follow the settings steps below. Speed Credit will not open the Android permission popup.\n\n" + settingsHelp)
      }
    } catch {
      showSettings("We could not read the browser permission status. Enable location manually in Android and browser settings, then check again.\n\n" + settingsHelp)
    }
  }, [getGps, showSettings])

  useEffect(() => {
    void checkPermission()
    return () => { requestId.current += 1 }
  }, [checkPermission])

  if (state !== "ready" || !location) {
    const busy = state === "checking-permission" || state === "checking-gps"
    return (
      <main className="min-h-screen bg-[#0b1120] text-slate-100 flex items-center justify-center px-5 py-12">
        <section className="w-full max-w-lg rounded-3xl border border-[#26364e] bg-[#111827] p-7 text-center shadow-2xl">
          <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-400"><MapPin size={27} /></div>
          <p className="mb-2 text-xs uppercase tracking-[0.2em] text-emerald-400">Speed Credit · Location verification</p>
          <h1 className="mb-3 text-2xl font-semibold">Enable precise location</h1>
          <p className="mb-5 text-sm leading-6 text-slate-400">Enable location from your device or browser settings. Speed Credit checks the permission first and only reads GPS after access is already granted.</p>
          <div role="status" aria-live="polite" className="mb-5 whitespace-pre-line rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-left text-sm leading-6 text-amber-200">
            <AlertTriangle size={16} className="mr-2 inline align-text-bottom" />{message}
          </div>
          <div className="mb-6 rounded-xl border border-slate-700 bg-slate-800/50 p-4 text-left text-sm text-slate-300">
            <p className="mb-2 flex items-center gap-2 font-semibold text-white"><Settings size={16} /> Android settings</p>
            <p>Installed app: long-press Speed Credit → App info → Permissions → Location → Allow only while using the app → Precise location ON.</p>
            <p className="mt-3 font-semibold text-white">Chrome website</p>
            <p>Chrome ⋮ → Settings → Site settings → Location → Speed Credit → Allow. Also allow Location for Chrome in Android App permissions.</p>
          </div>
          <button onClick={() => void checkPermission()} disabled={busy} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 font-semibold text-white hover:bg-emerald-400 disabled:cursor-wait disabled:opacity-60">
            {busy ? <RefreshCw size={17} className="animate-spin" /> : <MapPin size={17} />}
            {busy ? "Checking…" : "I've enabled location — check again"}
          </button>
          <Link to="/" className="mt-5 inline-block text-sm text-slate-500 hover:text-slate-300">Back to landing page</Link>
        </section>
      </main>
    )
  }

  return (
    <LocationContext.Provider value={{ location }}>
      <div className="mx-auto mt-3 mb-4 flex w-full max-w-3xl items-start gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
        <ShieldCheck size={18} className="mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1"><strong className="block text-sm">Location verified by device GPS</strong><span>District: {location.district || "Unavailable"} · Sector: {location.sector || "Unavailable"}</span>{(!location.district || !location.sector) && <span className="mt-1 block text-emerald-300/70">GPS is verified; district/sector lookup may be unavailable.</span>}<span className="mt-1 block break-all font-mono text-[11px] text-emerald-300">{location.lat.toFixed(6)}, {location.lng.toFixed(6)}</span></div>
        <Crosshair size={16} className="shrink-0" />
      </div>
      {children}
    </LocationContext.Provider>
  )
}
