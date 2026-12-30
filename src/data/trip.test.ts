import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Database } from '../lib/database.types'
import { FakeSupabase, type Row } from '../test/fakeSupabase'
import * as trip from './trip'
import type { CreateTripInput, TripDetails } from './types'

vi.mock('../lib/supabase', () => ({ supabase: {} }))

const GOA: TripDetails = { name: 'Goa', perHeadAmount: 7000, startDate: '2026-06-28', endDate: '2026-06-30' }
const NEW: CreateTripInput = { ...GOA, name: 'Munnar', nickname: 'Asha' }
const FIRST_TRY = { names: [], knownIds: ['goa'] }

let db: FakeSupabase
let client: SupabaseClient<Database>
const stored = (id: string) => db.tables.trips.find((r) => r.id === id)
const author = { userId: 'asha', name: 'Asha' }
const media = (id: string, provider = 'supabase'): Row => ({ id, trip_id: 'goa', original_provider: provider, storage_path_original: `goa/${id}/original.jpg`, storage_path_thumb: id === 'm2' ? null : `goa/${id}/thumb.jpg` })

beforeEach(() => {
  db = new FakeSupabase({
    trips: [{ id: 'goa', name: 'Goa', per_head_amount: 7000, start_date: '2026-06-28', end_date: '2026-06-30', created_by: 'asha' }],
    members: [{ id: 'm', trip_id: 'goa', user_id: 'asha', role: 'route_head' }],
    media: [media('m1'), media('m2'), media('m3', 'drive'), { ...media('other'), trip_id: 'coorg' }],
    activity_log: [],
  })
  db.functions.create_trip = ({ p_name, p_per_head }) => {
    const id = `new${db.tables.trips.length}`
    db.tables.trips = [...db.tables.trips, { id, name: p_name, per_head_amount: p_per_head, start_date: null, end_date: null, created_by: 'asha' }]
    return id
  }
  client = db as unknown as SupabaseClient<Database>
})

describe('changing a trip', () => {
  it('writes only what was changed', async () => {
    db.tables.trips = [{ ...stored('goa'), per_head_amount: 9000 }]
    await trip.updateTrip(client, author, 'goa', [GOA], { ...GOA, name: 'Goa 26', endDate: null })
    expect(stored('goa')).toMatchObject({ name: 'Goa 26', per_head_amount: 9000, start_date: '2026-06-28', end_date: null })
    expect(db.tables.activity_log).toEqual([])
  })

  it('leaves a line in the activity log when everyone has to pay another amount', async () => {
    await trip.updateTrip(client, author, 'goa', [GOA], { ...GOA, perHeadAmount: 8000 })
    expect(db.tables.activity_log).toEqual([expect.objectContaining({ trip_id: 'goa', actor_name: 'Asha', kind: 'edit', detail: 'Changed the fee from ₹7,000 to ₹8,000 each' })])
  })

  it('is refused in words for someone who may not', async () => {
    db.locked.add('trips')
    await expect(trip.updateTrip(client, author, 'goa', [GOA], { ...GOA, name: 'Mine' })).rejects.toThrow(/only the route head or an assistant/i)
  })
})

describe('starting a trip', () => {
  it('saves everything that was typed', async () => {
    const id = await trip.createTrip(client, 'asha', NEW, FIRST_TRY)
    expect(stored(id)).toMatchObject({ name: 'Munnar', per_head_amount: 7000, start_date: '2026-06-28', end_date: '2026-06-30' })
  })

  it('a second time, after the first answer got lost, still makes one trip', async () => {
    db.lostReplies = 1
    await expect(trip.createTrip(client, 'asha', NEW, FIRST_TRY)).rejects.toBeTruthy()
    const id = await trip.createTrip(client, 'asha', { ...NEW, name: 'Munnar hills' }, { ...FIRST_TRY, names: ['Munnar'] })
    expect(db.tables.trips).toHaveLength(2)
    expect(stored(id)).toMatchObject({ name: 'Munnar hills', start_date: '2026-06-28' })
  })

  it('never takes an earlier trip of the same name for the new one', async () => {
    await trip.createTrip(client, 'asha', { ...NEW, name: 'Goa' }, { ...FIRST_TRY, names: ['Goa'] })
    expect(db.tables.trips.map((t) => t.id)).toEqual(['goa', 'new1'])
  })

  it('reports dates that could not be saved', async () => {
    db.locked.add('trips')
    await expect(trip.createTrip(client, 'asha', NEW, FIRST_TRY)).rejects.toThrow()
  })
})

describe('deleting a trip', () => {
  it('takes its photos out of storage first, and leaves other trips alone', async () => {
    await trip.deleteTrip(client, 'asha', 'goa')
    expect(db.removedFiles).toEqual(['media-originals/goa/m1/original.jpg', 'media-originals/goa/m2/original.jpg', 'media-thumbnails/goa/m1/thumb.jpg', 'media-thumbnails/goa/m3/thumb.jpg'])
    expect(db.tables.trips).toEqual([])
    expect(db.tables.media.map((m) => m.id)).toEqual(['other'])
  })

  it('touches nothing for someone who may not', async () => {
    db.tables.members = [{ ...db.tables.members[0], role: 'assistant' }]
    await expect(trip.deleteTrip(client, 'asha', 'goa')).rejects.toThrow(/only the route head can delete/i)
    expect(db.removedFiles).toEqual([])
    expect(db.tables.trips).toHaveLength(1)
  })

  it('keeps the trip when its photos cannot be deleted', async () => {
    db.failing.add('storage')
    await expect(trip.deleteTrip(client, 'asha', 'goa')).rejects.toBeTruthy()
    expect(db.tables.trips).toHaveLength(1)
    expect(db.tables.media).toHaveLength(4)
  })

  it('says that photos may be gone when it breaks off after them, and finishes when tried again', async () => {
    db.failing.add('trips')
    await expect(trip.deleteTrip(client, 'asha', 'goa')).rejects.toThrow(/can’t reach the server.*photos.*may be gone already/i)
    expect(db.tables.media.map((m) => m.id)).toEqual(['other'])
    db.failing.delete('trips')
    await trip.deleteTrip(client, 'asha', 'goa')
    expect(db.tables.trips).toEqual([])
  })

  it('counts as done when it had already gone through', async () => {
    db.tables = { ...db.tables, trips: [], members: [], media: [] }
    await trip.deleteTrip(client, 'asha', 'goa')
  })
})
