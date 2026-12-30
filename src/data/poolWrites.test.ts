import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Database } from '../lib/database.types'
import * as pool from './poolWrites'

type Row = Record<string, unknown>
type Filter = [string, unknown]

/** The few PostgREST calls the pool writes use, over in-memory tables. */
class FakeSupabase {
  tables: Record<string, Row[]> = { contributions: [], expenses: [], activity_log: [] }
  /** Tables whose existing rows the caller may see but not change, as row-level security reports it. */
  locked = new Set<string>()
  failing = new Set<string>()

  from(table: string) {
    const filters: Filter[] = []
    const matches = (row: Row) => filters.every(([k, v]) => row[k] === v)
    let run = (): Row[] => this.tables[table].filter(matches)
    const result = () => {
      if (this.failing.has(table)) return { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } }
      return { data: run(), error: null }
    }
    const query = {
      select: () => query,
      eq: (k: string, v: unknown) => {
        filters.push([k, v])
        return query
      },
      upsert: (row: Row) => {
        run = () => {
          const old = this.tables[table].find((r) => r.id === row.id)
          const next = { created_at: '2026-06-24T10:00:00Z', ...old, ...row }
          this.tables[table] = [...this.tables[table].filter((r) => r.id !== row.id), next]
          return [next]
        }
        return query
      },
      insert: (row: Row) => {
        run = () => {
          this.tables[table] = [...this.tables[table], row]
          return [row]
        }
        return query
      },
      update: (patch: Row) => {
        run = () => {
          if (this.locked.has(table)) return []
          this.tables[table] = this.tables[table].map((r) => (matches(r) ? { ...r, ...patch } : r))
          return this.tables[table].filter(matches)
        }
        return query
      },
      delete: () => {
        run = () => {
          if (this.locked.has(table)) return []
          const gone = this.tables[table].filter(matches)
          this.tables[table] = this.tables[table].filter((r) => !matches(r))
          return gone
        }
        return query
      },
      maybeSingle: async () => {
        const { data, error } = result()
        return { data: data?.[0] ?? null, error }
      },
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(result()).then(resolve),
    }
    return query
  }
}

const CTX: pool.WriteContext = {
  tripId: 'trip',
  userId: 'user',
  actorName: 'Asha',
  perHeadFee: 5000,
  members: [
    { id: 'asha', name: 'Asha', paid: 5000 },
    { id: 'ravi', name: 'Ravi', paid: 0 },
  ],
}

let db: FakeSupabase
let client: SupabaseClient<Database>
const lines = () => db.tables.activity_log.map((l) => l.detail)

beforeEach(() => {
  db = new FakeSupabase()
  client = db as unknown as SupabaseClient<Database>
})

describe('a payment recorded by mistake', () => {
  const wrong = { id: 'p1', memberId: 'ravi', amount: 5000 }

  it('can be undone straight away', async () => {
    const write = await pool.recordPayment(client, CTX, wrong)
    expect(db.tables.contributions).toHaveLength(1)

    await write.undo()

    expect(db.tables.contributions).toHaveLength(0)
    expect(lines()).toEqual(['Recorded Ravi’s payment · ₹5,000', 'Undid: Recorded Ravi’s payment · ₹5,000'])
  })

  it('can be removed later, and put back exactly as it was', async () => {
    await pool.recordPayment(client, CTX, wrong)
    const [original] = db.tables.contributions

    const removal = await pool.deletePayment(client, CTX, 'p1')
    expect(db.tables.contributions).toHaveLength(0)
    expect(removal.detail).toBe('Removed Ravi’s payment · ₹5,000')

    await removal.undo()
    expect(db.tables.contributions).toEqual([original])
  })

  it('can be corrected, and the correction undone', async () => {
    await pool.recordPayment(client, CTX, wrong)

    const change = await pool.updatePayment(client, CTX, { id: 'p1', amount: 3500 })
    expect(db.tables.contributions[0].amount).toBe(3500)
    expect(change.detail).toBe('Changed Ravi’s payment · ₹5,000 → ₹3,500')

    await change.undo()
    expect(db.tables.contributions[0].amount).toBe(5000)
  })
})

describe('saving twice after a dropped connection', () => {
  it('leaves one payment, with the latest amount', async () => {
    await pool.recordPayment(client, CTX, { id: 'p1', memberId: 'ravi', amount: 5000 })
    await pool.recordPayment(client, CTX, { id: 'p1', memberId: 'ravi', amount: 4000 })
    expect(db.tables.contributions.map((c) => c.amount)).toEqual([4000])
  })
})

describe('writes the database refuses', () => {
  beforeEach(async () => {
    await pool.recordPayment(client, CTX, { id: 'p1', memberId: 'ravi', amount: 5000 })
  })

  it('are reported when row-level security silently changes nothing', async () => {
    db.locked.add('contributions')
    await expect(pool.deletePayment(client, CTX, 'p1')).rejects.toThrow(/nothing changed/i)
    await expect(pool.updatePayment(client, CTX, { id: 'p1', amount: 1 })).rejects.toThrow(/nothing changed/i)
    expect(lines()).toHaveLength(1)
  })

  it('are reported when someone else already removed the payment', async () => {
    await pool.deletePayment(client, CTX, 'p1')
    await expect(pool.deletePayment(client, CTX, 'p1')).rejects.toThrow(/nothing changed/i)
  })

  it('never touch a payment from another trip', async () => {
    await expect(pool.deletePayment(client, { ...CTX, tripId: 'other' }, 'p1')).rejects.toThrow(/nothing changed/i)
    expect(db.tables.contributions).toHaveLength(1)
  })
})

it('does not call a saved payment a failure when only the log line is lost', async () => {
  db.failing.add('activity_log')
  const write = await pool.recordPayment(client, CTX, { id: 'p1', memberId: 'ravi', amount: 5000 })
  expect(db.tables.contributions).toHaveLength(1)
  expect(write.detail).toMatch(/saved, but missing from the activity log/i)
})

it('says when a payment is extra money', async () => {
  const extra = await pool.recordPayment(client, CTX, { id: 'p1', memberId: 'asha', amount: 500 })
  expect(extra.detail).toBe('Added Asha’s extra ₹500 into the pool')
  const over = await pool.recordPayment(client, CTX, { id: 'p2', memberId: 'ravi', amount: 6000 })
  expect(over.detail).toBe('Recorded Ravi’s payment · ₹6,000 (incl. extra)')
})

describe('expenses', () => {
  const dinner = { id: 'e1', amount: 500, title: 'Dinner', cat: 'food', payer: 'Ravi', spentOn: '2026-06-24' } as const

  it('keep who paid', async () => {
    const write = await pool.addExpense(client, CTX, dinner)
    expect(db.tables.expenses[0]).toMatchObject({ paid_by: 'Ravi', spent_on: '2026-06-24', amount: 500 })
    expect(write.detail).toBe('Added Dinner · ₹500 · paid by Ravi')
  })

  it('can have the wrong payer corrected, and that undone', async () => {
    await pool.addExpense(client, CTX, dinner)
    const [original] = db.tables.expenses

    const change = await pool.updateExpense(client, CTX, { ...dinner, payer: 'Asha', amount: 650 })
    expect(db.tables.expenses[0]).toMatchObject({ paid_by: 'Asha', amount: 650 })
    expect(change.detail).toBe('Edited Dinner · ₹500 → ₹650 · paid by Asha')

    await change.undo()
    expect(db.tables.expenses).toEqual([original])
  })

  it('can be deleted and brought back unchanged', async () => {
    await pool.addExpense(client, CTX, dinner)
    const [original] = db.tables.expenses

    const removal = await pool.deleteExpense(client, CTX, 'e1')
    expect(db.tables.expenses).toHaveLength(0)

    await removal.undo()
    expect(db.tables.expenses).toEqual([original])
  })

  it('fall back to the category when the title is blank', async () => {
    await pool.addExpense(client, CTX, { ...dinner, title: '  ' })
    expect(db.tables.expenses[0].title).toBe('Food expense')
  })
})
