declare module 'geoip-lite' {
  type GeoLookup = {
    country: string | null
    region: string | null
    city: string | null
    ll: [number, number]
    timezone: string | null
  }

  const geoip: { lookup(ip: string): GeoLookup | null }
  export default geoip
}
