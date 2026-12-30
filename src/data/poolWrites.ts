/**
 * Writes to the trip pool: payments in, expenses out.
 *
 * Each one adds a line to the activity log and returns its own undo. The log is
 * append-only, so an undo is logged as well rather than erased.
 *
 * A row is only changed or removed while it still holds what the user saw, and never
 * added over one that is there, so nobody's later correction gets overwritten.
 *
 * On a bad connection a write can go through and only its reply get lost. So a write
 * that brought nothing back is followed by a look at what is there now.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../lib/database.types'
import { CATS } from '../lib/catalog'
import { isUnreachable } from '../lib/errors'
import { fmt } from '../lib/money'
import { shortLabelFromISO } from '../lib/time'
import type { Expense, ExpenseInput, NewExpenseInput, NewPaymentInput, Payment, PoolWrite, UpdateExpenseInput, UpdatePaymentInput } from './types'

type Tables = Database['public']['Tables']
type Client = SupabaseClient<Database>
type PoolTable = 'contributions' | 'expenses'
type Values = Record<string, unknown>
type NewRow<T extends PoolTable> = Tables[T]['Insert'] & { id: string; trip_id: string }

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

const CHANGED = 'This has been changed in the meantime. Open it again to see the latest.'
const REMOVED = 'This has already been removed.'
const ALREADY_IN = 'This is already in the list, with different details.'
const NOT_ALLOWED = 'You can no longer change this trip’s money.'
const NO_ACCESS = 'You no longer have access to this trip.'
const UNSURE = 'Can’t reach the server, so this may or may not be saved. Tap again once you are back online. It won’t be added twice.'

/** A sheet stays open while it saves, and on a bad connection a request can hang for minutes. */
const WRITE_LIMIT_MS = 15_000
const LOOK_LIMIT_MS = 8_000

function giveUpAfter(ms: number): AbortSignal {
  const controller = new AbortController()
  setTimeout(() => controller.abort(), ms)
  return controller.signal
}

/** Filters for one row, as long as it still holds these values. Blank ones are not compared. */
function holding({ id, tripId }: RowRef, values: Values): Values {
  const filled = Object.entries(values).filter(([, value]) => value !== null && value !== '')
  return { ...Object.fromEntries(filled), id, trip_id: tripId }
}

/** Whether a row holds these values. The app shows an empty one and a missing one alike. */
function holds(row: Values, values: Values): boolean {
  return Object.entries(values).every(([column, value]) => (row[column] ?? '') === (value ?? ''))
}

/** The row as it is now, or null once it is gone. */
async function look(client: Client, { table, id, tripId }: RowRef): Promise<Values | null> {
  const signal = giveUpAfter(LOOK_LIMIT_MS)
  const [row, trip] = await Promise.all([
    client.from(table).select('*').match({ id, trip_id: tripId }).abortSignal(signal).retry(false).maybeSingle(),
    client.from('trips').select('id').eq('id', tripId).abortSignal(signal).retry(false).maybeSingle(),
  ])
  const error = row.error ?? trip.error
  if (error) throw error
  // Someone taken off the trip sees none of its rows, which does not mean that they are gone.
  if (!trip.data) throw new Error(NO_ACCESS)
  return row.data
}

/** Why a row was left as it is. Row-level security refuses a change by matching no rows, without an error. */
function refusal(now: Values | null, seen: Values, error: unknown): unknown {
  if (!now) return new Error(REMOVED)
  if (!holds(now, seen)) return new Error(CHANGED)
  return error ?? new Error(NOT_ALLOWED)
}

/** Adds the row. Safe to repeat: one that is already there under that id is never overwritten. */
async function put<T extends PoolTable>(client: Client, table: T, row: NewRow<T>, values: Values): Promise<void> {
  const write = await client
    .from(table as PoolTable)
    .upsert(row as never, { ignoreDuplicates: true })
    .select('id')
    .abortSignal(giveUpAfter(WRITE_LIMIT_MS))
    .maybeSingle()
  if (write.data) return

  const now = await look(client, { table, id: row.id, tripId: row.trip_id }).catch((err: unknown) => {
    throw isUnreachable(err) ? new Error(UNSURE) : err
  })
  if (now && holds(now, values)) return
  if (!now && write.error) throw write.error
  throw new Error(ALREADY_IN)
}

/**
 * Changes a row from one set of values to another. Finding the new ones there already only
 * counts when this try got no answer, or `mayBeDone` says that an earlier one may have worked.
 * Otherwise someone else made that change, and it is not ours to log or undo.
 */
async function swap(client: Client, ref: RowRef, from: Values, to: Values, mayBeDone: boolean): Promise<void> {
  const write = await client
    .from(ref.table)
    .update(to as never)
    .match(holding(ref, from))
    .select('id')
    .abortSignal(giveUpAfter(WRITE_LIMIT_MS))
    .maybeSingle()
  if (write.data) return

  const now = await look(client, ref)
  const isDone = now !== null && holds(now, to)
  if (!isDone || !(write.error || mayBeDone)) throw refusal(now, from, write.error)
}

/** Removes a row that still holds `seen` and returns it. `copy` stands in for one that an earlier try took out. */
async function take<T extends PoolTable>(client: Client, table: T, copy: NewRow<T>, seen: Values, mayBeDone: boolean): Promise<NewRow<T>> {
  const ref: RowRef = { table, id: copy.id, tripId: copy.trip_id }
  const write = await client
    .from(ref.table)
    .delete()
    .match(holding(ref, seen))
    .select('*')
    .abortSignal(giveUpAfter(WRITE_LIMIT_MS))
    .maybeSingle()
  if (write.data) return write.data as NewRow<T>

  const now = await look(client, ref)
  if (!now && (write.error || mayBeDone)) return copy
  throw refusal(now, seen, write.error)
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
  await put(client, 'contributions', row, { amount })
  return finish(client, ctx, 'payment', paymentLine(nameOf(ctx, memberId), input), () => take(client, 'contributions', row, { amount }, true))
}

export async function updatePayment(client: Client, ctx: WriteContext, { payment, amount }: UpdatePaymentInput, isRetry = false): Promise<PoolWrite> {
  const ref: RowRef = { table: 'contributions', id: payment.id, tripId: ctx.tripId }
  const before = { amount: payment.amount }
  await swap(client, ref, before, { amount }, isRetry)
  const detail = `Changed ${nameOf(ctx, payment.memberId)}’s payment · ${fmt(payment.amount)} → ${fmt(amount)}`
  return finish(client, ctx, 'edit', detail, () => swap(client, ref, { amount }, before, true))
}

export async function deletePayment(client: Client, ctx: WriteContext, payment: Payment, isRetry = false): Promise<PoolWrite> {
  const { id, memberId, amount, recordedById, createdAt } = payment
  const copy = { id, trip_id: ctx.tripId, member_id: memberId, amount, recorded_by: recordedById, created_at: createdAt }
  const row = await take(client, 'contributions', copy, { amount }, isRetry)
  return finish(client, ctx, 'edit', `Removed ${nameOf(ctx, memberId)}’s payment · ${fmt(amount)}`, () => put(client, 'contributions', row, { amount }))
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
  await put(client, 'expenses', row, columns)
  const paidBy = input.payer && input.payer !== ctx.actorName ? ` · paid by ${input.payer}` : ''
  const detail = `Added ${columns.title} · ${fmt(input.amount)}${paidBy}`
  return finish(client, ctx, 'expense', detail, () => take(client, 'expenses', row, columns, true))
}

export async function updateExpense(client: Client, ctx: WriteContext, { expense, ...input }: UpdateExpenseInput, isRetry = false): Promise<PoolWrite> {
  const ref: RowRef = { table: 'expenses', id: expense.id, tripId: ctx.tripId }
  const before = columnsOf(expense)
  const after = expenseColumns(input)
  await swap(client, ref, before, after, isRetry)

  const money = before.amount === after.amount ? fmt(after.amount) : `${fmt(before.amount)} → ${fmt(after.amount)}`
  const paidBy = expense.payer === after.paid_by ? '' : ` · paid by ${after.paid_by}`
  return finish(client, ctx, 'edit', `Edited ${after.title} · ${money}${paidBy}`, () => swap(client, ref, after, before, true))
}

export async function deleteExpense(client: Client, ctx: WriteContext, expense: Expense, isRetry = false): Promise<PoolWrite> {
  const columns = columnsOf(expense)
  const copy = { ...columns, id: expense.id, trip_id: ctx.tripId, created_by: expense.createdById, created_at: expense.createdAt }
  const row = await take(client, 'expenses', copy, columns, isRetry)
  return finish(client, ctx, 'edit', `Removed ${expense.title} · ${fmt(expense.amount)}`, () => put(client, 'expenses', row, columns))
}
