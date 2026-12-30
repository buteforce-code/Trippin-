import type { Position, Stop, StopState } from '../data/types'

/** A stop as typed. Everything stays text until it is saved. */
export interface StopForm {
  name: string
  dates: string
  nights: string
  state: StopState
  note: string
  position: string
  icon: string
  temp: string
  cond: string
}

export function formOf({ name, dates, nights, state, note, lat, lng, icon, temp, cond }: Stop): StopForm {
  const position = lat === null || lng === null ? '' : `${lat}, ${lng}`
  return { name, dates, nights: nights === null ? '' : String(nights), state, note, position, icon, temp, cond }
}

/** Two numbers the way map apps copy them: "8.7379, 76.7163", "(8.7379, 76.7163)" or "8.7379° N, 76.7163° E". */
function readPosition(text: string): Position | null {
  const pair = text.replace(/[()°NE]/g, ' ').match(/^\s*(-?\d+(?:\.\d+)?)(?:\s*,\s*|\s+)(-?\d+(?:\.\d+)?)\s*$/)
  if (!pair) return null
  const [lat, lng] = [Number(pair[1]), Number(pair[2])]
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null
}

/** The stop as typed, or what is wrong with it. */
export function readStop(id: string, form: StopForm): Stop | string {
  const name = form.name.trim()
  if (!name) return 'Give the destination a name.'

  const nights = form.nights.trim()
  if (!/^\d{0,3}$/.test(nights)) return 'Nights must be a whole number, like 2.'

  const position = form.position.trim() ? readPosition(form.position) : { lat: null, lng: null }
  if (!position) return 'The map position must be two numbers, like 8.7379, 76.7163.'

  return {
    id,
    name,
    dates: form.dates.trim(),
    nights: nights ? Number(nights) : null,
    state: form.state,
    note: form.note.trim(),
    icon: form.icon.trim(),
    temp: form.temp.trim(),
    cond: form.cond.trim(),
    ...position,
  }
}
