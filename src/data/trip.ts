/** Making, changing and deleting whole trips. */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../lib/database.types'
import { errorMessage } from '../lib/errors'
import { fmt } from '../lib/money'
import { deleteTripMedia } from './mediaFiles'
import { addToLog } from './poolWrites'
import { changedColumns, changeRow, removeRow } from './rows'
import type { CreateTripInput, FailedTries, TripDetails } from './types'

type Client = SupabaseClient<Database>
type TripRow = Database['public']['Tables']['trips']['Row']

const CHANGE_REFUSAL = 'Only the Route Head or an Assistant can change the trip.'
const DELETE_REFUSAL = 'Only the Route Head can delete the trip.'
const HALF_DELETED = 'The photos and videos of this trip may be gone already. Delete it again to finish.'

export function mapTrip(row: Pick<TripRow, 'name' | 'per_head_amount' | 'start_date' | 'end_date'>): TripDetails {
  return { name: row.name, perHeadAmount: row.per_head_amount, startDate: row.start_date, endDate: row.end_date }
}

function toRow({ name, perHeadAmount, startDate, endDate }: TripDetails): Parameters<typeof mapTrip>[0] {
  return { name, per_head_amount: perHeadAmount, start_date: startDate, end_date: endDate }
}

/** `known` holds every version that may be stored: the trip as it was on screen, and any try that failed. */
export async function updateTrip(
  client: Client,
  author: { userId: string; name: string },
  tripId: string,
  known: readonly TripDetails[],
  details: TripDetails,
): Promise<void> {
  const change = changedColumns(known.map(toRow), toRow(details))
  if (Object.keys(change).length === 0) return
  await changeRow(client, 'trips', tripId, change, CHANGE_REFUSAL)
  if (known[0].perHeadAmount === details.perHeadAmount) return
  // It changes what everybody owes, so everybody gets to see it.
  const detail = `Changed the fee from ${fmt(known[0].perHeadAmount)} to ${fmt(details.perHeadAmount)} each`
  await addToLog(client, { tripId, userId: author.userId, actorName: author.name }, 'edit', detail)
}

/** The trip that an earlier try made, although its answer never arrived. */
async function madeEarlier(client: Client, userId: string, { names, knownIds }: FailedTries): Promise<string | null> {
  if (names.length === 0) return null
  const { data, error } = await client.from('trips').select('id, name').eq('created_by', userId)
  if (error) throw error
  return data.find(({ id, name }) => names.includes(name) && !knownIds.includes(id))?.id ?? null
}

/** Resolves to the id of the trip. Tried again after a failure, it finishes the trip that is there instead of making a second. */
export async function createTrip(client: Client, userId: string, input: CreateTripInput, failed: FailedTries): Promise<string> {
  const { nickname, fullName, ...details } = input
  const made = await madeEarlier(client, userId, failed)
  if (made) {
    await changeRow(client, 'trips', made, toRow(details), CHANGE_REFUSAL)
    return made
  }
  const { data: tripId, error } = await client.rpc('create_trip', {
    p_name: details.name,
    p_per_head: details.perHeadAmount,
    p_full_name: fullName,
    p_nickname: nickname,
  })
  if (error) throw error
  if (details.startDate || details.endDate) await changeRow(client, 'trips', tripId, toRow(details), CHANGE_REFUSAL)
  return tripId
}

/** Deletes a trip for everyone, with all that is in it. Files on Google Drive stay. */
export async function deleteTrip(client: Client, userId: string, tripId: string): Promise<void> {
  const { data: me, error } = await client.from('members').select('role').eq('trip_id', tripId).eq('user_id', userId).maybeSingle()
  if (error) throw error
  // Gone already, by an earlier try or by somebody else.
  if (!me) return
  // Asked before anything else, because everyone on a trip may delete its files.
  if (me.role !== 'route_head') throw new Error(DELETE_REFUSAL)
  try {
    await deleteTripMedia(client, tripId)
    await removeRow(client, 'trips', tripId, DELETE_REFUSAL)
  } catch (cause) {
    throw new Error(`${errorMessage(cause)} ${HALF_DELETED}`, { cause })
  }
}
