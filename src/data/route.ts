/** The stops of a trip, and where its people are at the moment. */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../lib/database.types'
import { isUnreachable } from '../lib/errors'
import { changeRow, removeRow } from './rows'
import type { LivePosition, Position, Stop, Weather } from './types'

type Client = SupabaseClient<Database>
type StopRow = Database['public']['Tables']['stops']['Row']

const REFUSAL = 'Only the Route Head or an Assistant can change the route.'

export function mapStop(row: StopRow): Stop {
  return {
    id: row.id,
    name: row.name,
    dates: row.date_label ?? '',
    nights: row.nights,
    note: row.note ?? '',
    state: row.state === 'upcoming' ? 'up' : row.state,
    icon: row.weather_icon ?? '',
    temp: row.temp ?? '',
    cond: row.condition ?? '',
    lat: row.lat,
    lng: row.lng,
  }
}

function toRow(stop: Stop): Omit<StopRow, 'id' | 'trip_id' | 'order_index'> {
  return {
    name: stop.name,
    date_label: stop.dates || null,
    nights: stop.nights,
    note: stop.note || null,
    state: stop.state === 'up' ? 'upcoming' : stop.state,
    weather_icon: stop.icon || null,
    temp: stop.temp || null,
    condition: stop.cond || null,
    lat: stop.lat,
    lng: stop.lng,
  }
}

/** The group is in one place at a time, so a stop that becomes the current one takes over from any other. */
async function leaveOthers(client: Client, tripId: string, stop: Stop): Promise<void> {
  if (stop.state !== 'current') return
  const { data, error } = await client.from('stops').select('id, order_index').eq('trip_id', tripId).eq('state', 'current')
  if (error) throw error
  const here = data.find(({ id }) => id === stop.id)
  if (!here) return
  for (const other of data.filter(({ id }) => id !== stop.id)) {
    await changeRow(client, 'stops', other.id, { state: other.order_index < here.order_index ? 'done' : 'upcoming' }, REFUSAL)
  }
}

/** Adds a stop at the end of the route. Added again after a lost answer, it corrects the one that is there. */
export async function addStop(client: Client, tripId: string, stop: Stop): Promise<void> {
  const last = await client.from('stops').select('order_index').eq('trip_id', tripId).order('order_index', { ascending: false }).limit(1).maybeSingle()
  if (last.error) throw last.error
  const order_index = last.data ? last.data.order_index + 1 : 0
  const { error } = await client.from('stops').upsert({ id: stop.id, trip_id: tripId, order_index, ...toRow(stop) })
  if (error) throw error
  await leaveOthers(client, tripId, stop)
}

/** Writes only what differs from `seen`, the stop as it was on screen, which can be older than what is stored. */
export async function updateStop(client: Client, tripId: string, seen: Stop, stop: Stop): Promise<void> {
  const before = toRow(seen)
  const change = Object.fromEntries(Object.entries(toRow(stop)).filter(([column, value]) => value !== before[column as keyof typeof before]))
  if (Object.keys(change).length === 0) return
  await changeRow(client, 'stops', stop.id, change, REFUSAL)
  if (stop.state !== seen.state) await leaveOthers(client, tripId, stop)
}

async function readStop(client: Client, id: string): Promise<StopRow | null> {
  const { data, error } = await client.from('stops').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return data
}

/** Resolves to the way back, or to null when the stop was gone already. */
export async function removeStop(client: Client, id: string): Promise<(() => Promise<void>) | null> {
  const row = await readStop(client, id)
  if (!row) return null
  await removeRow(client, 'stops', id, REFUSAL).catch(async (error: unknown) => {
    // Only the answer may have got lost. If the stop is gone, there is something to undo.
    if (!isUnreachable(error) || (await readStop(client, id))) throw error
  })
  return async () => {
    const { error } = await client.from('stops').upsert(row)
    if (error) throw error
  }
}

/** The weather now, by stop id. Stops without a place on the map have none. */
export async function liveWeather(client: Client): Promise<Map<string, Weather>> {
  const { data, error } = await client.functions.invoke<{ stops?: ({ id: string } & Partial<Record<keyof Weather, string | null>>)[] }>('weather')
  if (error) throw error
  const known = (data?.stops ?? []).filter(({ icon }) => icon)
  return new Map(known.map(({ id, icon, temp, cond }) => [id, { icon: icon ?? '', temp: temp ?? '', cond: cond ?? '' }]))
}

export async function listPositions(client: Client, tripId: string, since: Date): Promise<LivePosition[]> {
  const { data, error } = await client
    .from('live_locations')
    .select('user_id, lat, lng, updated_at')
    .eq('trip_id', tripId)
    .gte('updated_at', since.toISOString())
  if (error) throw error
  return data.map((row) => ({ userId: row.user_id, lat: row.lat, lng: row.lng, updatedAt: row.updated_at }))
}

export async function sharePosition(client: Client, tripId: string, userId: string, { lat, lng }: Position): Promise<void> {
  const { error } = await client
    .from('live_locations')
    .upsert({ trip_id: tripId, user_id: userId, lat, lng, updated_at: new Date().toISOString() }, { onConflict: 'trip_id,user_id' })
  if (error) throw error
}

export async function clearPosition(client: Client, tripId: string, userId: string): Promise<void> {
  const { error } = await client.from('live_locations').delete().eq('trip_id', tripId).eq('user_id', userId)
  if (error) throw error
}
