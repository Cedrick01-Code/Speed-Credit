import { createContext, useContext } from "react"
import type { ReactNode } from "react"

export type VerifiedLocation = { lat: number; lng: number; accuracy: number; district: string; sector: string }
const LocationContext = createContext<{ location: VerifiedLocation | null }>({ location: null })

export function useVerifiedLocation() {
  return useContext(LocationContext)
}

/**
 * Location is deliberately non-blocking. Authentication and account access
 * must work even when a user declines location or their browser cannot provide it.
 * The authenticated consent prompt in AuthContext handles optional sharing.
 */
export default function LocationGate({ children }: { children: ReactNode }) {
  return <LocationContext.Provider value={{ location: null }}>{children}</LocationContext.Provider>
}
