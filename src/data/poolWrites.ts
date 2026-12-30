/**
 * Writes to the trip pool: payments in, expenses out.
 *
 * Each one adds a line to the activity log and returns its own undo. The log is
 * append-only, so an undo is logged as well rather than erased.
 *
 * A row is only changed or removed while it still holds what the user saw, so
 * nobody's later correction gets overwritten.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../lib/database.types'
import { CATS } from '../lib/catalog'
import { fmt } from '../lib/money'
import { shortLabelFromISO } from '../lib/time'
import type { Expense, ExpenseInput, NewExpenseInput, NewPaymentInput, Payment, PoolWrite, UpdateExpenseInput, UpdatePaymentInput } from './types'

type Tables = Database['public']['Tables']
type Client = SupabaseClient<Database>
type PoolTable = 'contributions' | 'expenses'
type Values = Record<string, string | number | null>

export interface WriteContext {
  tripId: string
  userId: string | null
  actorName: string
  members: { id: string; name: string }[]
}

// ── Rows ───────────────────────────────────────────────────────────────────

interface RowRef {
  table: PoolTable
  id: string
  tripId: string
}

/** Row-level security hides a refused change as "0 rows", exactly like a row that has moved on. */
const STALE = 'Someone has changed or removed this since, or you can no longer edit this trip’s money.'

/** Filters for one row, as long as it still holds these values. Blank ones are not compared. */
function holding({ id, tripId }: RowRef, values: Values): Record<string, unknown> {
  const filled = Object.entries(values).filter(([, value]) => value !== null && value !== '')
  return { ...Object.fromEntries(filled), id, trip_id: tripId }
}

/** Adds the row, or rewrites it when that id is already there. */
async function put<T extends PoolTable>(client: Client, table: T, row: Tables[T]['Insert']): Promise<void> {
  const { error } = await client.from(table as PoolTable).upsert(row as never)
  if (error) throw error
}

/**
 * Changes a row from one set of values to another. It may already hold the new ones:
 * an earlier try can go through and only its reply get lost.
 */
async function swap(client: Client, ref: RowRef, from: Values, to: Values): Promise<void> {
  const write = await client.from(ref.table).update(to as never).match(holding(ref, from)).select('id').maybeSingle()
  if (write.data) return
  const now = await client.from(ref.table).select('id').match(holding(ref, to)).retry(false).maybeSingle()
  if (!now.data) throw write.error ?? now.error ?? new Error(STALE)
}

/** Removes a row that still holds `seen` and returns it, or `copy` when an earlier try already removed it. */
async function take<T extends PoolTable>(
  client: Client,
  table: T,
  copy: Tables[T]['Insert'] & { id: string; trip_id: string },
  seen: Values,
): Promise<Tables[T]['Insert']> {
  const ref: RowRef = { table, id: copy.id, tripId: copy.trip_id }
  const write = await client.from(ref.table).delete().match(holding(ref, seen)).select('*').maybeSingle()
  if (write.data) return write.data
  if (await isGone(client, ref)) return copy
  throw write.error ?? new Error(STALE)
}

/** Someone taken off the trip cannot see its rows either, so check that the trip itself is still visible. */
async function isGone(client: Client, { table, id, tripId }: RowRef): Promise<boolean> {
  const [row, trip] = await Promise.all([
    client.from(table).select('id').eq('id', id).retry(false).maybeSingle(),
    client.from('trips').select('id').eq('id', tripId).retry(false).maybeSingle(),
  ])
  return !row.error && !row.data && Boolean(trip.data)
}

// ── Activity log ───────────────────────────────────────────────────────────

/** Resolves to whether the line was saved. */
async function log(client: Client, ctx: WriteContext, kind: Database['public']['Enums']['log_kind'], detail: string): Promise<boolean> {
  const { error } = await client.from('activity_log').insert({
    trip_id: ctx.tripId,
    actor_user_id: ctx.userId,
    actor_name: ctx.actorName,
    kind,
    detail,
  })
  return !error
}

async function finish(
  client: Client,
  ctx: WriteContext,
  kind: Database['public']['Enums']['log_kind'],
  detail: string,
  reverse: () => Promise<unknown>,
): Promise<PoolWrite> {
  // The money is already saved here. Throwing for a lost log line would read as a
  // failed save and invite a second payment.
  const isLogged = await log(client, ctx, kind, detail)
  return {
    detail: isLogged ? detail : `${detail} (saved, but missing from the activity log)`,
    undo: async () => {
      await reverse()
      await log(client, ctx, 'edit', `Undid: ${detail}`)
    },
  }
}

// ── Payments in ────────────────────────────────────────────────────────────

function nameOf(ctx: WriteContext, memberId: string): string {
  return ctx.members.find((m) => m.id === memberId)?.name ?? 'a former member'
}

function paymentLine(name: string, { amount, owed }: NewPaymentInput): string {
  if (owed === 0) return `Added ${name}’s extra ${fmt(amount)} into the pool`
  return `Recorded ${name}’s payment · ${fmt(amount)}${amount > owed ? ' (incl. extra)' : ''}`
}

export async function recordPayment(client: Client, ctx: WriteContext, input: NewPaymentInput): Promise<PoolWrite> {
  const { id, memberId, amount } = input
  const row = { id, trip_id: ctx.tripId, member_id: memberId, amount, recorded_by: ctx.userId }
  await put(client, 'contributions', row)
  return finish(client, ctx, 'payment', paymentLine(nameOf(ctx, memberId), input), () => take(client, 'contributions', row, { amount }))
}

export async function updatePayment(client: Client, ctx: WriteContext, { payment, amount }: UpdatePaymentInput): Promise<PoolWrite> {
  const ref: RowRef = { table: 'contributions', id: payment.id, tripId: ctx.tripId }
  const before = { amount: payment.amount }
  await swap(client, ref, before, { amount })
  const detail = `Changed ${nameOf(ctx, payment.memberId)}’s payment · ${fmt(payment.amount)} → ${fmt(amount)}`
  return finish(client, ctx, 'edit', detail, () => swap(client, ref, { amount }, before))
}

export async function deletePayment(client: Client, ctx: WriteContext, { id, memberId, amount, createdAt }: Payment): Promise<PoolWrite> {
  const copy = { id, trip_id: ctx.tripId, member_id: memberId, amount, recorded_by: ctx.userId, created_at: createdAt }
  const row = await take(client, 'contributions', copy, { amount })
  return finish(client, ctx, 'edit', `Removed ${nameOf(ctx, memberId)}’s payment · ${fmt(amount)}`, () => put(client, 'contributions', row))
}

// ── Expenses out ───────────────────────────────────────────────────────────

function expenseColumns({ amount, title, cat, payer, spentOn }: ExpenseInput) {
  return {
    title: title.trim() || `${CATS[cat].label} expense`,
    category: cat,
    amount,
    paid_by: payer,
    spent_on: spentOn,
    date_label: shortLabelFromISO(spentOn),
  }
}

/** An expense as it was on screen, in the table's own columns. */
function columnsOf({ title, cat, amount, payer, spentOn, date }: Expense) {
  return { title, category: cat, amount, paid_by: payer || null, spent_on: spentOn, date_label: date || null }
}

export async function addExpense(client: Client, ctx: WriteContext, input: NewExpenseInput): Promise<PoolWrite> {
  const columns = expenseColumns(input)
  const row = { ...columns, id: input.id, trip_id: ctx.tripId, created_by: ctx.userId }
  await put(client, 'expenses', row)
  const paidBy = input.payer && input.payer !== ctx.actorName ? ` · paid by ${input.payer}` : ''
  const detail = `Added ${columns.title} · ${fmt(input.amount)}${paidBy}`
  return finish(client, ctx, 'expense', detail, () => take(client, 'expenses', row, columns))
}

export async function updateExpense(client: Client, ctx: WriteContext, { expense, ...input }: UpdateExpenseInput): Promise<PoolWrite> {
  const ref: RowRef = { table: 'expenses', id: expense.id, tripId: ctx.tripId }
  const before = columnsOf(expense)
  const after = expenseColumns(input)
  await swap(client, ref, before, after)

  const money = before.amount === after.amount ? fmt(after.amount) : `${fmt(before.amount)} → ${fmt(after.amount)}`
  const paidBy = expense.payer === after.paid_by ? '' : ` · paid by ${after.paid_by}`
  return finish(client, ctx, 'edit', `Edited ${after.title} · ${money}${paidBy}`, () => swap(client, ref, after, before))
}

export async function deleteExpense(client: Client, ctx: WriteContext, expense: Expense): Promise<PoolWrite> {
  const columns = columnsOf(expense)
  const copy = { ...columns, id: expense.id, trip_id: ctx.tripId, created_by: ctx.userId, created_at: expense.createdAt }
  const row = await take(client, 'expenses', copy, columns)
  return finish(client, ctx, 'edit', `Removed ${expense.title} · ${fmt(expense.amount)}`, () => put(client, 'expenses', row))
}
