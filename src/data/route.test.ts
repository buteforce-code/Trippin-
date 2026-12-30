import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Database } from '../lib/database.types'
import { FakeSupabase, OFFLINE, type Row } from '../test/fakeSupabase'
import * as route from './route'
import type { Stop } from './types'

const VARKALA: Stop = { id: 'v', name: 'Varkala', dates: 'Jun 26', nights: 2, note: '', state: 'up', icon: '', temp: '', cond: '', lat: 8.7379, lng: 76.7163 }
const row = (id: string, order_index: number, state: string): Row => ({ id, trip_id: 'trip', name: id, order_index, state })

let db: FakeSupabase
let client: SupabaseClient<Database>
const states = () => Object.fromEntries(db.tables.stops.map((r) => [r.id, r.state]))
const stored = (id: string) => db.tables.stops.find((r) => r.id === id)

beforeEach(() => {
  db = new FakeSupabase({ stops: [row('a', 0, 'done'), row('b', 1, 'current'), row('c', 5, 'upcoming'), { ...row('other', 9, 'current'), trip_id: 'goa' }] })
  client = db as unknown as SupabaseClient<Database>
})

describe('adding a stop', () => {
  it('puts it at the end of the route', async () => {
    await route.addStop(client, 'trip', VARKALA)
    expect(stored('v')).toMatchObject({ trip_id: 'trip', order_index: 6, name: 'Varkala', nights: 2, state: 'upcoming', lat: 8.7379, note: null })
  })

  it('starts a route', async () => {
    db.tables.stops = []
    await route.addStop(client, 'trip', VARKALA)
    expect(stored('v')).toMatchObject({ order_index: 0 })
  })

  it('a second time, after the first answer got lost, leaves one stop as last typed', async () => {
    await route.addStop(client, 'trip', VARKALA)
    await route.addStop(client, 'trip', { ...VARKALA, name: 'Varkala Cliff' })
    expect(db.tables.stops.filter((r) => r.id === 'v')).toEqual([expect.objectContaining({ name: 'Varkala Cliff' })])
  })
})

describe('arriving at a stop', () => {
  const c: Stop = { ...VARKALA, id: 'c', state: 'current' }

  it('makes the earlier one a visited one, and leaves other trips alone', async () => {
    await route.updateStop(client, 'trip', c)
    expect(states()).toEqual({ a: 'done', b: 'done', c: 'current', other: 'current' })
  })

  it('makes a later one an upcoming one, when the wrong stop had been picked', async () => {
    await route.updateStop(client, 'trip', { ...c, id: 'a' })
    expect(states()).toEqual({ a: 'current', b: 'upcoming', c: 'upcoming', other: 'current' })
  })

  it('works for a new stop as well', async () => {
    await route.addStop(client, 'trip', { ...VARKALA, state: 'current' })
    expect(states()).toMatchObject({ b: 'done', v: 'current' })
  })
})

describe('changing or removing a stop', () => {
  it('is refused in words for someone who may not, instead of looking done', async () => {
    db.locked.add('stops')
    await expect(route.updateStop(client, 'trip', { ...VARKALA, id: 'a' })).rejects.toThrow(/only the route head or an assistant/i)
    await expect(route.removeStop(client, 'a')).rejects.toThrow(/only the route head or an assistant/i)
  })

  it('says when the stop is gone already', async () => {
    await expect(route.updateStop(client, 'trip', VARKALA)).rejects.toThrow(/already been removed/i)
    expect(await route.removeStop(client, 'v')).toBeNull()
  })

  it('can be undone, back to the same place on the route', async () => {
    const before = stored('b')
    const putBack = await route.removeStop(client, 'b')
    expect(stored('b')).toBeUndefined()
    await putBack?.()
    expect(stored('b')).toMatchObject(before as Row)
  })

  it('reports a lost connection', async () => {
    db.failing.add('stops')
    await expect(route.removeStop(client, 'b')).rejects.toMatchObject(OFFLINE)
  })
})
