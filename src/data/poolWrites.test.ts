import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Database } from '../lib/database.types'
import { shortLabelFromISO } from '../lib/time'
import * as pool from './poolWrites'
import type { Expense, Payment } from './types'

type Row = Record<string, unknown>

const OFFLINE = { message: 'TypeError: Failed to fetch', code: '' }

/** The few PostgREST calls the pool writes use, over in-memory tables. */
class FakeSupabase {
  tables: Record<string, Row[]> = { trips: [{ id: 'trip' }], contributions: [], expenses: [], activity_log: [] }
  /** Tables whose existing rows the caller may see but not change, as row-level security reports it. */
  locked = new Set<string>()
  failing = new Set<string>()
  /** This many of the next requests do their work, but their answers never arrive. */
  lostReplies = 0

  from(table: string) {
    let filters: Row = {}
    const matches = (row: Row) => Object.entries(filters).every(([k, v]) => row[k] === v)
    let run = (): Row[] => this.tables[table].filter(matches)
    const result = () => {
      if (this.failing.has(table)) return { data: null, error: OFFLINE }
      const data = run()
      if (this.lostReplies === 0) return { data, error: null }
      this.lostReplies -= 1
      return { data: null, error: OFFLINE }
    }
    const query = {
      select: () => query,
      retry: () => query,
      abortSignal: () => query,
      match: (values: Row) => {
        filters = { ...filters, ...values }
        return query
      },
      eq: (k: string, v: unknown) => query.match({ [k]: v }),
      upsert: (row: Row, { ignoreDuplicates = false } = {}) => {
        run = () => {
          const old = this.tables[table].find((r) => r.id === row.id)
          if (old && ignoreDuplicates) return []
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
          const hit = this.tables[table].filter(matches)
          this.tables[table] = this.tables[table].map((r) => (hit.includes(r) ? { ...r, ...patch } : r))
          return hit
        }
        return query
      },
      delete: () => {
        run = () => {
          if (this.locked.has(table)) return []
          const gone = this.tables[table].filter(matches)
          this.tables[table] = this.tables[table].filter((r) => !gone.includes(r))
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
  members: [
    { id: 'asha', name: 'Asha' },
    { id: 'ravi', name: 'Ravi' },
  ],
}
const NEW_PAYMENT = { id: 'p1', memberId: 'ravi', amount: 5000, owed: 5000 }
/** The same payment as the app lists it. */
const PAYMENT: Payment = { id: 'p1', memberId: 'ravi', amount: 5000, recordedBy: 'Asha', recordedById: 'user', createdAt: '2026-06-24T10:00:00Z' }

const NEW_DINNER = { id: 'e1', amount: 500, title: 'Dinner', cat: 'food', payer: 'Ravi', spentOn: '2026-06-24' } as const
const DINNER: Expense = { ...NEW_DINNER, date: shortLabelFromISO('2026-06-24'), createdById: 'user', createdAt: '2026-06-24T10:00:00Z' }

const CHANGED = /changed in the meantime/i
const REMOVED = /already been removed/i
const NOT_ALLOWED = /no longer change this trip/i
const NO_ACCESS = /no longer have access/i
const ALREADY_IN = /already in the list/i
const UNSURE = /may or may not be saved/i
/** A write and both halves of the look that follows it. */
const EVERY_REPLY = 3

let db: FakeSupabase
let client: SupabaseClient<Database>
const lines = () => db.tables.activity_log.map((l) => l.detail)
const amounts = (table: 'contributions' | 'expenses') => db.tables[table].map((r) => r.amount)
/** Someone else edits every row of a table from their own phone. */
const changeElsewhere = (table: string, patch: Row) => {
  db.tables[table] = db.tables[table].map((r) => ({ ...r, ...patch }))
}

beforeEach(() => {
  db = new FakeSupabase()
  client = db as unknown as SupabaseClient<Database>
})

describe('a payment recorded by mistake', () => {
  it('can be undone straight away', async () => {
    const write = await pool.recordPayment(client, CTX, NEW_PAYMENT)
    expect(db.tables.contributions).toHaveLength(1)

    await write.undo()

    expect(db.tables.contributions).toHaveLength(0)
    expect(lines()).toEqual(['Recorded Ravi’s payment · ₹5,000', 'Undid: Recorded Ravi’s payment · ₹5,000'])
  })

  it('can be removed later, and put back exactly as it was', async () => {
    await pool.recordPayment(client, CTX, NEW_PAYMENT)
    const [original] = db.tables.contributions

    const removal = await pool.deletePayment(client, CTX, PAYMENT)
    expect(db.tables.contributions).toHaveLength(0)
    expect(removal.detail).toBe('Removed Ravi’s payment · ₹5,000')

    await removal.undo()
    expect(db.tables.contributions).toEqual([original])
  })

  it('can be corrected, and the correction undone', async () => {
    await pool.recordPayment(client, CTX, NEW_PAYMENT)

    const change = await pool.updatePayment(client, CTX, { payment: PAYMENT, amount: 3500 })
    expect(amounts('contributions')).toEqual([3500])
    expect(change.detail).toBe('Changed Ravi’s payment · ₹5,000 → ₹3,500')

    await change.undo()
    expect(amounts('contributions')).toEqual([5000])
  })
})

describe('when someone else has changed the row in the meantime', () => {
  it('undoing the recording leaves their correction alone', async () => {
    const write = await pool.recordPayment(client, CTX, NEW_PAYMENT)
    changeElsewhere('contributions', { amount: 3000 })
    await expect(write.undo()).rejects.toThrow(CHANGED)
    expect(amounts('contributions')).toEqual([3000])
  })

  it('undoing a correction leaves theirs alone', async () => {
    await pool.recordPayment(client, CTX, NEW_PAYMENT)
    const change = await pool.updatePayment(client, CTX, { payment: PAYMENT, amount: 4000 })
    changeElsewhere('contributions', { amount: 2000 })
    await expect(change.undo()).rejects.toThrow(CHANGED)
    expect(amounts('contributions')).toEqual([2000])
  })

  it('a correction or removal made from an old screen is refused', async () => {
    await pool.recordPayment(client, CTX, NEW_PAYMENT)
    changeElsewhere('contributions', { amount: 3000 })
    await expect(pool.updatePayment(client, CTX, { payment: PAYMENT, amount: 4000 })).rejects.toThrow(CHANGED)
    await expect(pool.deletePayment(client, CTX, PAYMENT)).rejects.toThrow(CHANGED)
    expect(amounts('contributions')).toEqual([3000])
    expect(lines()).toHaveLength(1)
  })

  it('the same correction made twice belongs to whoever was first', async () => {
    await pool.recordPayment(client, CTX, NEW_PAYMENT)
    changeElsewhere('contributions', { amount: 500 })
    await expect(pool.updatePayment(client, CTX, { payment: PAYMENT, amount: 500 })).rejects.toThrow(CHANGED)
    expect(lines()).toHaveLength(1)
  })

  it('so does the same removal, which only the first person can undo', async () => {
    await pool.recordPayment(client, CTX, NEW_PAYMENT)
    await pool.deletePayment(client, CTX, PAYMENT)
    await expect(pool.deletePayment(client, CTX, PAYMENT)).rejects.toThrow(REMOVED)
    expect(lines()).toHaveLength(2)
  })

  it('an expense keeps their edit too', async () => {
    await pool.addExpense(client, CTX, NEW_DINNER)
    changeElsewhere('expenses', { paid_by: 'Meera' })
    await expect(pool.updateExpense(client, CTX, { ...NEW_DINNER, expense: DINNER, amount: 650 })).rejects.toThrow(CHANGED)
    await expect(pool.deleteExpense(client, CTX, DINNER)).rejects.toThrow(CHANGED)
    expect(db.tables.expenses[0]).toMatchObject({ amount: 500, paid_by: 'Meera' })
  })
})

describe('when a change goes through but its reply is lost', () => {
  it.each([
    ['at once', 1],
    ['on the next try', EVERY_REPLY],
  ])('a new payment is noticed %s, logged once, and can be undone', async (_when, lostReplies) => {
    const record = () => pool.recordPayment(client, CTX, NEW_PAYMENT)

    db.lostReplies = lostReplies
    const write = await record().catch(record)

    expect(amounts('contributions')).toEqual([5000])
    expect(lines()).toEqual(['Recorded Ravi’s payment · ₹5,000'])
    await write.undo()
    expect(db.tables.contributions).toHaveLength(0)
  })

  it('a new payment says it may be in already, instead of inviting a second one', async () => {
    db.lostReplies = EVERY_REPLY
    await expect(pool.recordPayment(client, CTX, NEW_PAYMENT)).rejects.toThrow(UNSURE)
  })

  it('trying again never overwrites what is there by now', async () => {
    db.lostReplies = EVERY_REPLY
    await expect(pool.recordPayment(client, CTX, NEW_PAYMENT)).rejects.toThrow(UNSURE)
    changeElsewhere('contributions', { amount: 500 })

    await expect(pool.recordPayment(client, CTX, NEW_PAYMENT)).rejects.toThrow(ALREADY_IN)

    expect(amounts('contributions')).toEqual([500])
  })

  it('nor does undoing a removal for the second time', async () => {
    await pool.recordPayment(client, CTX, NEW_PAYMENT)
    const removal = await pool.deletePayment(client, CTX, PAYMENT)
    db.lostReplies = EVERY_REPLY
    await expect(removal.undo()).rejects.toThrow(UNSURE)
    changeElsewhere('contributions', { amount: 700 })

    await expect(removal.undo()).rejects.toThrow(ALREADY_IN)

    expect(amounts('contributions')).toEqual([700])
  })

  it.each([
    ['at once', 1],
    ['on the next try', EVERY_REPLY],
  ])('a correction is noticed %s, and logged from the old amount', async (_when, lostReplies) => {
    await pool.recordPayment(client, CTX, NEW_PAYMENT)
    const correct = (isRetry: boolean) => pool.updatePayment(client, CTX, { payment: PAYMENT, amount: 3500 }, isRetry)

    db.lostReplies = lostReplies
    const change = await correct(false).catch(() => correct(true))

    expect(change.detail).toBe('Changed Ravi’s payment · ₹5,000 → ₹3,500')
    await change.undo()
    expect(amounts('contributions')).toEqual([5000])
  })

  it.each([
    ['at once', 1],
    ['on the next try', EVERY_REPLY],
  ])('a removal is noticed %s, logged, and can still be undone', async (_when, lostReplies) => {
    await pool.recordPayment(client, CTX, NEW_PAYMENT)
    changeElsewhere('contributions', { recorded_by: 'meera' })
    const [original] = db.tables.contributions
    const remove = (isRetry: boolean) => pool.deletePayment(client, CTX, { ...PAYMENT, recordedById: 'meera' }, isRetry)

    db.lostReplies = lostReplies
    const removal = await remove(false).catch(() => remove(true))

    expect(lines()).toContain('Removed Ravi’s payment · ₹5,000')
    await removal.undo()
    expect(db.tables.contributions).toEqual([original])
  })

  it('a removed expense comes back with everything the app showed', async () => {
    await pool.addExpense(client, CTX, NEW_DINNER)
    const [original] = db.tables.expenses

    db.lostReplies = 1
    const removal = await pool.deleteExpense(client, CTX, DINNER)
    await removal.undo()
    expect(db.tables.expenses).toEqual([original])
  })
})

describe('writes the database refuses', () => {
  beforeEach(async () => {
    await pool.recordPayment(client, CTX, NEW_PAYMENT)
  })

  it('are reported when row-level security silently changes nothing', async () => {
    db.locked.add('contributions')
    await expect(pool.deletePayment(client, CTX, PAYMENT)).rejects.toThrow(NOT_ALLOWED)
    await expect(pool.updatePayment(client, CTX, { payment: PAYMENT, amount: 1 })).rejects.toThrow(NOT_ALLOWED)
    expect(lines()).toHaveLength(1)
  })

  it('are reported to someone who was taken off the trip and can no longer see it', async () => {
    db.tables = { ...db.tables, trips: [], contributions: [] }
    await expect(pool.deletePayment(client, CTX, PAYMENT)).rejects.toThrow(NO_ACCESS)
  })

  it('never touch a payment from another trip', async () => {
    await expect(pool.deletePayment(client, { ...CTX, tripId: 'other' }, PAYMENT)).rejects.toThrow(NO_ACCESS)
    expect(db.tables.contributions).toHaveLength(1)
  })
})

it('does not call a saved payment a failure when only the log line is lost', async () => {
  db.failing.add('activity_log')
  const write = await pool.recordPayment(client, CTX, NEW_PAYMENT)
  expect(db.tables.contributions).toHaveLength(1)
  expect(write.detail).toMatch(/saved, but missing from the activity log/i)
})

it('says when a payment is extra money', async () => {
  const extra = await pool.recordPayment(client, CTX, { id: 'p1', memberId: 'asha', amount: 500, owed: 0 })
  expect(extra.detail).toBe('Added Asha’s extra ₹500 into the pool')
  const over = await pool.recordPayment(client, CTX, { id: 'p2', memberId: 'ravi', amount: 6000, owed: 5000 })
  expect(over.detail).toBe('Recorded Ravi’s payment · ₹6,000 (incl. extra)')
})

describe('expenses', () => {
  it('keep who paid', async () => {
    const write = await pool.addExpense(client, CTX, NEW_DINNER)
    expect(db.tables.expenses[0]).toMatchObject({ paid_by: 'Ravi', spent_on: '2026-06-24', amount: 500 })
    expect(write.detail).toBe('Added Dinner · ₹500 · paid by Ravi')
  })

  it('can have the wrong payer corrected, and that undone', async () => {
    await pool.addExpense(client, CTX, NEW_DINNER)
    const [original] = db.tables.expenses

    const change = await pool.updateExpense(client, CTX, { ...NEW_DINNER, expense: DINNER, payer: 'Asha', amount: 650 })
    expect(db.tables.expenses[0]).toMatchObject({ paid_by: 'Asha', amount: 650 })
    expect(change.detail).toBe('Edited Dinner · ₹500 → ₹650 · paid by Asha')

    await change.undo()
    expect(db.tables.expenses).toEqual([original])
  })

  it('from before payers and dates were kept can still be edited', async () => {
    db.tables.expenses = [{ id: 'e1', trip_id: 'trip', title: 'Dinner', category: 'food', amount: 500, paid_by: '', spent_on: null, date_label: null }]
    const old: Expense = { ...DINNER, payer: '', spentOn: null, date: '' }

    const change = await pool.updateExpense(client, CTX, { ...NEW_DINNER, expense: old })
    expect(db.tables.expenses[0]).toMatchObject({ paid_by: 'Ravi', spent_on: '2026-06-24' })

    await change.undo()
    expect(db.tables.expenses[0]).toMatchObject({ paid_by: null, spent_on: null })
  })

  it('can be deleted and brought back unchanged', async () => {
    await pool.addExpense(client, CTX, NEW_DINNER)
    const [original] = db.tables.expenses

    const removal = await pool.deleteExpense(client, CTX, DINNER)
    expect(db.tables.expenses).toHaveLength(0)

    await removal.undo()
    expect(db.tables.expenses).toEqual([original])
  })

  it('fall back to the category when the title is blank', async () => {
    await pool.addExpense(client, CTX, { ...NEW_DINNER, title: '  ' })
    expect(db.tables.expenses[0].title).toBe('Food expense')
  })
})
