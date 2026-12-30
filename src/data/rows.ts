/**
 * Changing and removing single rows outside the money pool. Row-level security answers
 * a change it does not allow with "no rows" and no error, so an empty answer is looked
 * into here and never taken for a success.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../lib/database.types'

type Client = SupabaseClient<Database>
type Tables = Database['public']['Tables']
type RowTable = 'announcements' | 'media' | 'trip_invites'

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

/** A row that is already gone counts as removed. */
export async function removeRow(client: Client, table: RowTable, id: string, refusal: string): Promise<void> {
  const { data, error } = await client.from(table).delete().eq('id', id).select('id')
  if (error) throw error
  if (data.length === 0 && (await isThere(client, table, id))) throw new Error(refusal)
}
