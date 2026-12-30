import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Database } from '../lib/database.types'
import { SupabaseTripRepository } from './supabaseRepo'

vi.mock('../lib/supabase', () => ({ supabase: {} }))

const OFFLINE = { message: 'TypeError: Failed to fetch', code: '' }

/** What the database holds for the person being removed. */
let payments: { data: { id: string }[] | null; error: unknown }
const rpc = vi.fn(async () => ({ error: null }))
const upsert = vi.fn(async () => ({ error: null }))

function repository(): SupabaseTripRepository {
  const query = { select: () => query, eq: () => query, limit: async () => payments, maybeSingle: async () => ({ data: { name: 'Ravi' }, error: null }), upsert }
  const auth = { getSession: async () => ({ data: { session: { user: { id: 'u1' } } }, error: null }) }
  return new SupabaseTripRepository({ from: () => query, rpc, auth } as unknown as SupabaseClient<Database>)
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

describe('changing your own name', () => {
  const save = async (rows: { id: string }[]) => {
    const update = vi.fn()
    const query = { update: (patch: unknown) => { update(patch); return query }, eq: () => query, select: async () => ({ data: rows, error: null }) }
    const auth = { getSession: async () => ({ data: { session: { user: { id: 'u1' } } }, error: null }) }
    const repo = new SupabaseTripRepository({ from: () => query, auth } as unknown as SupabaseClient<Database>)
    await repo.updateMyOnboarding({ tripId: 't1', nickname: 'ravi', fullName: null, priorContributionNote: null })
    return update.mock.calls[0][0]
  }

  it('changes the name that is shown next to payments as well', async () => {
    expect(await save([{ id: 'm1' }])).toEqual({ nickname: 'ravi', full_name: null, prior_contribution_note: null, name: 'ravi', initials: 'R' })
  })

  it('does not look saved to someone who has been taken off the trip', async () => {
    await expect(save([])).rejects.toThrow(/not on this trip any more/i)
  })
})

it('an announcement carries its author’s name, and never writes over one that is already there', async () => {
  await repository().postAnnouncement('t1', { id: 'a1', body: 'Bus at 6', pinned: false })
  const row = { id: 'a1', trip_id: 't1', author_user_id: 'u1', author_name: 'Ravi', body: 'Bus at 6', pinned: false }
  expect(upsert).toHaveBeenCalledWith(row, { ignoreDuplicates: true })
})
