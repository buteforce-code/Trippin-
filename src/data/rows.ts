/**
 * Changing and removing single rows outside the money pool. Row-level security answers
 * a change it does not allow with "no rows" and no error, so an empty answer is looked
 * into here and never taken for a success.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../lib/database.types'

type Client = SupabaseClient<Database>
type Tables = Database['public']['Tables']
type RowTable = 'announcements' | 'media' | 'stops' | 'trip_invites' | 'trips'

/**
 * What to write so that `next` is stored, leaving alone what somebody else may have changed.
 * `known` holds every version that may be stored: the one on screen, and any try that failed.
 */
export function changedColumns<T extends object>(known: readonly T[], next: T): Partial<T> {
  const differs = (column: string): boolean => known.some((version) => version[column as keyof T] !== next[column as keyof T])
  return Object.fromEntries(Object.entries(next).filter(([column]) => differs(column))) as Partial<T>
}

async function isThere(client: Client, table: RowTable, id: string): Promise<boolean> {
  const { data, error } = await client.from(table).select('id').eq('id', id).maybeSingle()
  if (error) throw error
  return data !== null
}

/** `refusal` says who may do this, for someone who may not. */
export async function changeRow<T extends RowTable>(client: Client, table: T, id: string, change: Tables[T]['Update'], refusal: string): Promise<void> {
  const { data, error } = await client
    .from(table as RowTable)
    .update(change as never)
    .eq('id', id)
    .select('id')
  if (error) throw error
  if (data.length === 0) throw new Error((await isThere(client, table, id)) ? refusal : 'This has already been removed.')
}

/** Resolves to the row as it was. One that is already gone counts as removed, and gives null. */
export async function removeRow<T extends RowTable>(client: Client, table: T, id: string, refusal: string): Promise<Tables[T]['Row'] | null> {
  const { data, error } = await client.from(table as RowTable).delete().eq('id', id).select()
  if (error) throw error
  if (data.length > 0) return data[0] as Tables[T]['Row']
  if (await isThere(client, table, id)) throw new Error(refusal)
  return null
}
