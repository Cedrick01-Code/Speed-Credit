import { useCallback, useEffect, useRef, useState, createContext, useContext } from "react"
import { Link } from "react-router"
import { Capacitor } from "@capacitor/core"
import { Geolocation } from "@capacitor/geolocation"
import { AlertTriangle, Crosshair, MapPin, ShieldCheck, RefreshCw } from "lucide-react"

export type VerifiedLocation = { lat: number; lng: number; district: string; sector: string }
type GateState = "checking" | "idle" | "requesting" | "ready" | "error"
const LocationContext = createContext<{ location: VerifiedLocation | null }>({ location: null })
export function useVerifiedLocation() { return useContext(LocationContext) }

function getComponent(components: Array<{ long_name: string; types: string[] }>, types: string[]): string {
  for (const type of types) {
    const match = components.find((item) => Array.isArray(item.types) && item.types.includes(type))
    if (match?.long_name) return String(match.long_name)
  }
  return ""
}

const native = Capacitor.isNativePlatform()

export default function LocationGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<GateState>("checking")
  const [location, setLocation] = useState<VerifiedLocation | null>(null)
  const [message, setMessage] = useState("Checking location access…")
  const requestId = useRef(0)

  const readGps = useCallback(async () => {
    const id = ++requestId.current
    setState("requesting")
    setMessage("Getting your precise location…")
    try {
      const position = await Geolocation.getCurrentPosition({
        enableHighAccuracy: true,
        timeout: 25000,
        maximumAge: 0
      })
      if (id !== requestId.current) return

      const { latitude: lat, longitude: lng, accuracy } = position.coords
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(accuracy) ||
          accuracy <= 0 || accuracy > 100 || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        throw new Error("Your device did not return a precise GPS position. Turn on precise location and try again.")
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
          if (response.ok) {
            const result = await response.json() as { results?: Array<{ address_components?: Array<{ long_name: string; types: string[] }> }> }
            const components = result.results?.[0]?.address_components ?? []
            district = getComponent(components, ["administrative_area_level_2", "locality"])
            sector = getComponent(components, ["administrative_area_level_3", "sublocality_level_1", "sublocality"])
          }
        } catch {
          // A reverse-geocoding failure must not discard valid GPS coordinates.
        }
      }

      if (id !== requestId.current) return
      if (!district || !sector) {
        try {
          const area = await api.get<{ district?: string; sector?: string }>("/api/v1/location/resolve", { lat, lng })
          district = district || area.district || ""
          sector = sector || area.sector || ""
        } catch {
          // Keep the verified GPS fix; administrative lookup can retry on the next sign-in.
        }
      }
      if (!district || !sector) {
        try {
          const area = await api.get<{ district?: string; sector?: string }>("/api/v1/location/resolve", { lat, lng })
          district = district || area.district || ""
          sector = sector || area.sector || ""
        } catch {
          // Keep the verified GPS fix; administrative lookup can retry on the next sign-in.
        }
      }
      setLocation({ lat, lng, district, sector })
      setState("ready")
      setMessage("")
    } catch (error) {
      if (id !== requestId.current) return
      setState("error")
      const detail = error instanceof Error ? error.message : String(error)
      setMessage(/denied|permission/i.test(detail)
        ? native
          ? "Location permission was not granted. Tap Enable Location to try the Android permission request again. If you previously selected “Don't ask again”, enable Location for Speed Credit in Android App info."
          : "Location permission was not granted. Allow location for Speed Credit in your browser, then tap Try Again."
        : detail || "Unable to get GPS location. Turn on device Location and retry.")
    }
  }, [])

  const enableLocation = useCallback(async () => {
    setState("requesting")
    setMessage(native ? "Waiting for Android location permission…" : "Requesting browser location permission…")
    try {
      if (native) {
        const current = await Geolocation.checkPermissions()
        if (current.location !== "granted" && current.coarseLocation !== "granted") {
          const requested = await Geolocation.requestPermissions({ permissions: ["location", "coarseLocation"] })
          if (requested.location !== "granted" && requested.coarseLocation !== "granted") {
            setState("error")
            setMessage("Location permission was not granted. You can try again, or enable Location for Speed Credit in Android App info if Android no longer shows the prompt.")
            return
          }
        }
        await readGps()
        return
      }

      // Browser/PWA fallback. The call remains inside the user's tap handler.
      const position = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 25000, maximumAge: 0 })
      const { latitude: lat, longitude: lng, accuracy } = position.coords
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(accuracy) || accuracy <= 0 || accuracy > 100) {
        throw new Error("Your device did not return a precise GPS position. Enable precise location and retry.")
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
          if (response.ok) {
            const result = await response.json() as { results?: Array<{ address_components?: Array<{ long_name: string; types: string[] }> }> }
            const components = result.results?.[0]?.address_components ?? []
            district = getComponent(components, ["administrative_area_level_2", "locality"])
            sector = getComponent(components, ["administrative_area_level_3", "sublocality_level_1", "sublocality"])
          }
        } catch { /* GPS remains valid if address lookup fails. */ }
      }
      setLocation({ lat, lng, district, sector })
      setState("ready")
      setMessage("")
    } catch (error) {
      setState("error")
      setMessage(error instanceof Error ? error.message : "Unable to access location. Please retry.")
    }
  }, [readGps])

  useEffect(() => {
    let active = true
    if (native) {
      Geolocation.checkPermissions().then((permission) => {
        if (!active) return
        if (permission.location === "granted" || permission.coarseLocation === "granted") {
          void readGps()
        } else {
          setState("idle")
          setMessage("Tap once to allow Speed Credit to access your location. Android will show its normal permission prompt.")
        }
      }).catch(() => {
        if (active) {
          setState("idle")
          setMessage("Tap Enable Location to request access from Android.")
        }
      })
    } else {
      setState("idle")
      setMessage("Tap once to allow Speed Credit to access your location. Your browser will show its normal permission prompt.")
    }
    return () => {
      active = false
      requestId.current += 1
    }
  }, [readGps])

  if (state !== "ready" || !location) {
    const busy = state === "checking" || state === "requesting"
    return (
      <main className="min-h-screen bg-[#0b1120] text-slate-100 flex items-center justify-center px-5 py-12">
        <section className="w-full max-w-lg rounded-3xl border border-[#26364e] bg-[#111827] p-7 text-center shadow-2xl">
          <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-400"><MapPin size={27} /></div>
          <p className="mb-2 text-xs uppercase tracking-[0.2em] text-emerald-400">Speed Credit · Location verification</p>
          <h1 className="mb-3 text-2xl font-semibold">Enable precise location</h1>
          <p className="mb-5 text-sm leading-6 text-slate-400">{native ? "Allow location access once. Android handles the secure permission prompt; Speed Credit will then verify your GPS automatically." : "Allow location access once. Your browser handles the secure permission prompt; Speed Credit will then verify your GPS automatically."}</p>
          <div role="status" aria-live="polite" className="mb-5 whitespace-pre-line rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-left text-sm leading-6 text-amber-200">
            <AlertTriangle size={16} className="mr-2 inline align-text-bottom" />{message}
          </div>
          <button onClick={() => void enableLocation()} disabled={busy} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 font-semibold text-white hover:bg-emerald-400 disabled:cursor-wait disabled:opacity-60">
            {busy ? <RefreshCw size={17} className="animate-spin" /> : <MapPin size={17} />}
            {busy ? "Please wait…" : state === "error" ? "Try Again" : "Enable Location"}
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
