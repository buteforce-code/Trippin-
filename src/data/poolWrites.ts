/**
 * Writes to the trip pool: payments in, expenses out.
 *
 * Each one adds a line to the activity log and returns its own undo. The log is
 * append-only, so an undo is logged as well rather than erased.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../lib/database.types'
import { CATS } from '../lib/catalog'
import { fmt } from '../lib/money'
import { shortLabelFromISO } from '../lib/time'
import type { NewExpenseInput, NewPaymentInput, PoolWrite, UpdateExpenseInput, UpdatePaymentInput } from './types'

type Tables = Database['public']['Tables']
type Client = SupabaseClient<Database>
type PoolTable = 'contributions' | 'expenses'

export interface WriteContext {
  tripId: string
  userId: string | null
  actorName: string
  perHeadFee: number
  /** Members in display order, with what each had paid when the trip was last loaded. */
  members: { id: string; name: string; paid: number }[]
}

// ── Rows ───────────────────────────────────────────────────────────────────

/** Row-level security hides a refused change as "0 rows", which must not look like success. */
function changed<T>({ data, error }: { data: T | null; error: unknown }): T {
  if (error) throw error
  if (!data) throw new Error('Nothing changed. It may already be removed, or you can no longer edit this trip’s money.')
  return data
}

/** Adds the row, or rewrites it when that id is already there. */
async function put<T extends PoolTable>(client: Client, table: T, row: Tables[T]['Insert']): Promise<void> {
  const { error } = await client.from(table as PoolTable).upsert(row as never)
  if (error) throw error
}

async function read<T extends PoolTable>(client: Client, table: T, tripId: string, id: string): Promise<Tables[T]['Row']> {
  return changed(await client.from(table as PoolTable).select('*').eq('id', id).eq('trip_id', tripId).maybeSingle())
}

async function patch<T extends PoolTable>(client: Client, table: T, tripId: string, id: string, values: Tables[T]['Update']): Promise<void> {
  changed(await client.from(table as PoolTable).update(values as never).eq('id', id).eq('trip_id', tripId).select('id').maybeSingle())
}

async function take<T extends PoolTable>(client: Client, table: T, tripId: string, id: string): Promise<Tables[T]['Row']> {
  return changed(await client.from(table as PoolTable).delete().eq('id', id).eq('trip_id', tripId).select('*').maybeSingle())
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

function paymentLine(ctx: WriteContext, memberId: string, amount: number): string {
  const paid = ctx.members.find((m) => m.id === memberId)?.paid ?? 0
  const owed = Math.max(0, ctx.perHeadFee - paid)
  const name = nameOf(ctx, memberId)
  if (owed === 0) return `Added ${name}’s extra ${fmt(amount)} into the pool`
  return `Recorded ${name}’s payment · ${fmt(amount)}${amount > owed ? ' (incl. extra)' : ''}`
}

export async function recordPayment(client: Client, ctx: WriteContext, { id, memberId, amount }: NewPaymentInput): Promise<PoolWrite> {
  await put(client, 'contributions', { id, trip_id: ctx.tripId, member_id: memberId, amount, recorded_by: ctx.userId })
  return finish(client, ctx, 'payment', paymentLine(ctx, memberId, amount), () => take(client, 'contributions', ctx.tripId, id))
}

export async function updatePayment(client: Client, ctx: WriteContext, { id, amount }: UpdatePaymentInput): Promise<PoolWrite> {
  const before = await read(client, 'contributions', ctx.tripId, id)
  await patch(client, 'contributions', ctx.tripId, id, { amount })
  const detail = `Changed ${nameOf(ctx, before.member_id)}’s payment · ${fmt(before.amount)} → ${fmt(amount)}`
  return finish(client, ctx, 'edit', detail, () => patch(client, 'contributions', ctx.tripId, id, { amount: before.amount }))
}

export async function deletePayment(client: Client, ctx: WriteContext, id: string): Promise<PoolWrite> {
  const row = await take(client, 'contributions', ctx.tripId, id)
  const detail = `Removed ${nameOf(ctx, row.member_id)}’s payment · ${fmt(row.amount)}`
  return finish(client, ctx, 'edit', detail, () => put(client, 'contributions', row))
}

// ── Expenses out ───────────────────────────────────────────────────────────

function expenseColumns({ amount, title, cat, payer, spentOn }: NewExpenseInput) {
  return {
    title: title.trim() || `${CATS[cat].label} expense`,
    category: cat,
    amount,
    paid_by: payer,
    spent_on: spentOn,
    date_label: shortLabelFromISO(spentOn),
  }
}

export async function addExpense(client: Client, ctx: WriteContext, input: NewExpenseInput): Promise<PoolWrite> {
  const columns = expenseColumns(input)
  await put(client, 'expenses', { ...columns, id: input.id, trip_id: ctx.tripId, created_by: ctx.userId })
  const paidBy = input.payer && input.payer !== ctx.actorName ? ` · paid by ${input.payer}` : ''
  const detail = `Added ${columns.title} · ${fmt(input.amount)}${paidBy}`
  return finish(client, ctx, 'expense', detail, () => take(client, 'expenses', ctx.tripId, input.id))
}

export async function updateExpense(client: Client, ctx: WriteContext, input: UpdateExpenseInput): Promise<PoolWrite> {
  const { title, category, amount, paid_by, spent_on, date_label } = await read(client, 'expenses', ctx.tripId, input.id)
  const columns = expenseColumns(input)
  await patch(client, 'expenses', ctx.tripId, input.id, columns)

  const money = amount === columns.amount ? fmt(amount) : `${fmt(amount)} → ${fmt(columns.amount)}`
  const paidBy = (paid_by ?? '') === columns.paid_by ? '' : ` · paid by ${columns.paid_by}`
  const before = { title, category, amount, paid_by, spent_on, date_label }
  return finish(client, ctx, 'edit', `Edited ${columns.title} · ${money}${paidBy}`, () =>
    patch(client, 'expenses', ctx.tripId, input.id, before),
  )
}

export async function deleteExpense(client: Client, ctx: WriteContext, id: string): Promise<PoolWrite> {
  const row = await take(client, 'expenses', ctx.tripId, id)
  return finish(client, ctx, 'edit', `Removed ${row.title} · ${fmt(row.amount)}`, () => put(client, 'expenses', row))
}
