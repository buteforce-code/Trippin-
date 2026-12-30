import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Database } from '../lib/database.types'
import { SupabaseTripRepository } from './supabaseRepo'

vi.mock('../lib/supabase', () => ({ supabase: {} }))

const OFFLINE = { message: 'TypeError: Failed to fetch', code: '' }

/** What the database holds for the person being removed. */
let payments: { data: { id: string }[] | null; error: unknown }
const rpc = vi.fn(async () => ({ error: null }))

function repository(): SupabaseTripRepository {
  const query = { select: () => query, eq: () => query, limit: async () => payments }
  return new SupabaseTripRepository({ from: () => query, rpc } as unknown as SupabaseClient<Database>)
}

beforeEach(() => {
  payments = { data: [], error: null }
  rpc.mockClear()
})

describe('taking someone off a trip, which also deletes their payments', () => {
  it('is refused while the database still holds a payment of theirs, whatever the screen says', async () => {
    payments = { data: [{ id: 'p1' }], error: null }
    await expect(repository().removeMember('ravi')).rejects.toThrow(/payments in the pool/i)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('is refused when that cannot be checked', async () => {
    payments = { data: null, error: OFFLINE }
    await expect(repository().removeMember('ravi')).rejects.toMatchObject(OFFLINE)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('goes ahead when they have paid nothing', async () => {
    await repository().removeMember('ravi')
    expect(rpc).toHaveBeenCalledWith('remove_member', { p_member_id: 'ravi' })
  })
})
