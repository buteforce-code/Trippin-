/**
 * Resolves a human place name ("Kochi", "Munnar", …) for a media file so the
 * gallery can tag and auto-filter by location.
 *
 * Order of preference:
 *   1. The photo's own EXIF GPS (true capture location) — works for real photos.
 *   2. The device's current location, for a file made within the last hour —
 *      covers in-app Instants (canvas frames carry no EXIF). An older photo sent
 *      from home would otherwise be tagged with home.
 * Reverse geocoding uses BigDataCloud's free, key-less, CORS-enabled endpoint.
 * Everything is best-effort: any failure returns null and the caller falls back.
 */
import exifr from 'exifr'
import type { Position } from '../data/types'
import { giveUpAfter } from './timeout'

const FRESH_FILE_MS = 60 * 60 * 1000
const POSITION_KEPT_MS = 10 * 60 * 1000
const LOOKUP_LIMIT_MS = 8_000

// One look at the device's position serves a whole batch of files.
let lastLook: { at: number; coords: Promise<Position | null> } | null = null
// Cache reverse-geocode lookups by coarse coordinate so repeated uploads near
// the same spot don't re-hit the network.
const placeCache = new Map<string, string | null>()

async function exifCoords(file: File): Promise<Position | null> {
  if (!file.type.startsWith('image/')) return null
  try {
    const gps = await exifr.gps(file)
    if (gps && typeof gps.latitude === 'number' && typeof gps.longitude === 'number') {
      return { lat: gps.latitude, lng: gps.longitude }
    }
  } catch {
    // unreadable / no EXIF — fall through
  }
  return null
}

/** Where this device is. Rejects with the browser's reason, or when it has no way to tell. */
export async function devicePosition(options: PositionOptions): Promise<Position> {
  const { coords } = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, options))
  return { lat: coords.latitude, lng: coords.longitude }
}

function deviceCoords(): Promise<Position | null> {
  if (!lastLook || Date.now() - lastLook.at > POSITION_KEPT_MS) {
    const coords = devicePosition({ enableHighAccuracy: false, timeout: LOOKUP_LIMIT_MS, maximumAge: POSITION_KEPT_MS }).catch(() => null)
    lastLook = { at: Date.now(), coords }
  }
  return lastLook.coords
}

async function reverseGeocode({ lat, lng }: Position): Promise<string | null> {
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`
  const cached = placeCache.get(key)
  if (cached !== undefined) return cached
  try {
    const resp = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`,
      { signal: giveUpAfter(LOOKUP_LIMIT_MS) },
    )
    if (!resp.ok) throw new Error(String(resp.status))
    const data = await resp.json()
    const name: string | null =
      data.city || data.locality || data.principalSubdivision || data.countryName || null
    placeCache.set(key, name)
    return name
  } catch {
    return null
  }
}

/** Best-effort place name for a file, or null if location can't be determined. */
export async function resolveLocationTag(file: File): Promise<string | null> {
  const isFresh = Date.now() - file.lastModified < FRESH_FILE_MS
  const coords = (await exifCoords(file)) ?? (isFresh ? await deviceCoords() : null)
  if (!coords) return null
  return reverseGeocode(coords)
}
