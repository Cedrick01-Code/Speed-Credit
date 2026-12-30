import { useCallback, useEffect, useRef, useState } from "react"
import { Link } from "react-router"
import { AlertTriangle, Crosshair, MapPin, RefreshCw, ShieldCheck } from "lucide-react"
import { createContext, useContext } from "react"

export type VerifiedLocation = { lat: number; lng: number; district: string; sector: string }

type GateState = "idle" | "checking" | "ready" | "blocked"
type LocationContextValue = { location: VerifiedLocation | null }

const LocationContext = createContext<LocationContextValue>({ location: null })
export function useVerifiedLocation() { return useContext(LocationContext) }

function getComponent(components: Array<{long_name: string; types: string[]}>, types: string[]): string {
  for (const type of types) {
    const match = components.find((item) => Array.isArray(item.types) && item.types.includes(type))
    if (match?.long_name) return String(match.long_name)
  }
  return ""
}

const permissionHelp = [
  "Speed Credit needs location permission to verify your District and Sector.",
  "",
  "To enable it:",
  "1. Select the lock or site-settings icon beside the website address.",
  "2. Open Site settings / Permissions and set Location to Allow.",
  "3. If your browser offers a precise-location option, turn it on.",
  "4. Return to Speed Credit and select Retry / Enable Location.",
  "",
  "On Android, also open Settings → Location and turn on Use location. Then return to the app."
].join("\n")

const gpsHelp = [
  "Speed Credit has permission, but your device could not provide a precise GPS location.",
  "",
  "Please:",
  "1. Turn on Location services on your phone or computer.",
  "2. Enable precise / high-accuracy location for your browser.",
  "3. Move somewhere with a clearer view of the sky if you are indoors.",
  "4. Return to Speed Credit and select Retry / Enable Location."
].join("\n")

export default function LocationGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<GateState>("idle")
  const [location, setLocation] = useState<VerifiedLocation | null>(null)
  const [message, setMessage] = useState("Your location is only requested when you choose to continue.")
  const [attempt, setAttempt] = useState(0)
  const requestId = useRef(0)
  const lastAlert = useRef("")

  const clear = useCallback((reason: string, alertText?: string) => {
    requestId.current += 1
    setLocation(null)
    setState("blocked")
    setMessage(reason)
    if (alertText && lastAlert.current !== alertText) {
      lastAlert.current = alertText
      window.alert(alertText)
    }
  }, [])

  const locate = useCallback(() => {
    const currentRequest = ++requestId.current
    lastAlert.current = ""
    setState("checking")
    setLocation(null)
    setMessage("Requesting precise GPS coordinates…")

    if (!("geolocation" in navigator)) {
      clear(
        "This browser does not support location services. Open Speed Credit in a modern browser.",
        "Speed Credit cannot access location because this browser does not support GPS location. Please open the app in an updated version of Chrome, Edge, or Safari."
      )
      return
    }

    navigator.geolocation.getCurrentPosition(async (position) => {
      if (currentRequest !== requestId.current) return
      const lat = position.coords.latitude
      const lng = position.coords.longitude
      const accuracy = position.coords.accuracy

      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        clear("The browser returned invalid GPS coordinates. Please retry.", gpsHelp)
        return
      }

      if (!Number.isFinite(accuracy) || accuracy <= 0 || accuracy > 100) {
        clear(
          "Your device returned a location that is not precise enough. Enable precise / high-accuracy location and retry.",
          gpsHelp
        )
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
          if (!response.ok) throw new Error("Geocoding request failed")
          const result = await response.json() as { status?: string; results?: Array<{ address_components?: Array<{ long_name: string; types: string[] }> }> }
          const components = result.results?.[0]?.address_components ?? []
          district = getComponent(components, ["administrative_area_level_2", "locality"])
          sector = getComponent(components, ["administrative_area_level_3", "sublocality_level_1", "sublocality"])
        } catch {
          setMessage("GPS is available, but the address lookup could not complete. District and Sector may be unavailable.")
        }
      } else {
        setMessage("GPS is available. Address lookup is not configured, so District and Sector may be unavailable.")
      }

      if (currentRequest !== requestId.current) return
      setLocation({ lat, lng, district, sector })
      setState("ready")
    }, (error) => {
      if (currentRequest !== requestId.current) return

      if (error.code === error.PERMISSION_DENIED) {
        clear(
          "Location permission is blocked. Enable it in your browser site settings, then retry.",
          permissionHelp
        )
        return
      }

      if (error.code === error.POSITION_UNAVAILABLE) {
        clear(
          "Your device location is unavailable. Turn on device location services and precise / high-accuracy location, then retry.",
          gpsHelp
        )
        return
      }

      clear(
        "The GPS request timed out. Check that device location services are enabled, then retry.",
        "Speed Credit is taking too long to get your GPS location. Turn on device Location services, enable precise location for your browser, and retry. If you are indoors, move near a window or outside."
      )
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 })
  }, [clear])

  useEffect(() => {
    let active = true
    let permission: PermissionStatus | null = null

    const onChange = () => {
      if (!active || !permission) return
      if (permission.state === "denied") {
        clear("Location permission is blocked for this site. Follow the steps below to allow it.")
      } else if (permission.state === "prompt") {
        setState("idle")
        setMessage("Tap Allow Location to open your browser's permission prompt.")
      } else {
        setState("idle")
        setMessage("Location permission is available. Tap Allow Location to verify your GPS.")
      }
    }

    if ("permissions" in navigator && navigator.permissions?.query) {
      navigator.permissions.query({ name: "geolocation" as PermissionName })
        .then((status) => {
          if (!active) return
          permission = status
          status.addEventListener("change", onChange)
          if (status.state === "denied") {
            setState("blocked")
            setMessage("Location access was previously blocked for this site. Your browser must allow it before GPS can be requested again.")
          } else if (status.state === "granted") {
            setState("idle")
            setMessage("Location permission is available. Tap Allow Location to verify your GPS.")
          } else {
            setState("idle")
            setMessage("Tap Allow Location to open your browser's permission prompt.")
          }
        })
        .catch(() => {
          if (active) {
            setState("idle")
            setMessage("Tap Allow Location to request access from your browser.")
          }
        })
    }

    return () => {
      active = false
      permission?.removeEventListener("change", onChange)
      requestId.current += 1
    }
  }, [clear])

  if (state !== "ready" || !location) {
    return (
      <main className="min-h-screen bg-[#0b1120] text-slate-100 flex items-center justify-center px-5 py-12">
        <section className="w-full max-w-lg rounded-3xl border border-[#26364e] bg-[#111827] p-8 text-center shadow-2xl">
          <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-400"><MapPin size={27} /></div>
          <p className="mb-2 text-xs uppercase tracking-[0.2em] text-emerald-400">Speed Credit · Location verification</p>
          <h1 className="mb-3 text-2xl font-semibold">Enable precise location</h1>
          <p className="mb-5 text-sm leading-6 text-slate-400">Tap once to request location access. Your browser or Android device will show its normal permission prompt; choose Allow and keep precise location enabled.</p>
          <div className="mb-5 rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-left text-sm text-amber-200"><AlertTriangle size={16} className="mr-2 inline" />{message}</div>
          <div className="mb-6 space-y-2 text-left text-sm text-slate-400">
            <p><strong className="text-slate-200">To enable location:</strong></p>
            <p>1. Select the lock or site-settings icon beside the website address.</p>
            <p>2. Open Site settings / Permissions, then set Location to Allow.</p>
            <p>3. Enable precise location on your device if that option is available.</p>
            <p>4. Return here and select Retry / Enable Location.</p>
          </div>
          <button onClick={() => setAttempt((value) => value + 1)} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 font-semibold text-white hover:bg-emerald-400"><RefreshCw size={17} />Retry / Enable Location</button>
          <Link to="/" className="mt-5 inline-block text-sm text-slate-500 hover:text-slate-300">Back to landing page</Link>
        </section>
      </main>
    )
  }

  return (
    <LocationContext.Provider value={{ location }}>
      <div className="mx-auto mt-3 mb-4 flex w-full max-w-3xl items-start gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
        <ShieldCheck size={18} className="mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1"><strong className="block text-sm">Location verified by browser GPS</strong><span>District: {location.district || "Unavailable"} · Sector: {location.sector || "Unavailable"}</span>{(!location.district || !location.sector) && <span className="mt-1 block text-emerald-300/70">GPS is verified, but the address lookup is incomplete. Configure the Google Maps key to identify District and Sector.</span>}<span className="mt-1 block break-all font-mono text-[11px] text-emerald-300">{location.lat.toFixed(6)}, {location.lng.toFixed(6)}</span></div>
        <Crosshair size={16} className="shrink-0" />
      </div>
      {children}
    </LocationContext.Provider>
  )
}
