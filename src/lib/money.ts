/**
 * Money formatting and trip math — ported from the prototype's fmt/short and
 * the derived values in renderVals(). All currency is INR / en-IN.
 */
import type { CategoryKey, Expense, Member } from '../data/types'
import { CATS, CATEGORY_ORDER } from './catalog'
import { isoDate, parseISODate, shortLabelFromISO } from './time'

/** "₹30,000" — rounds and formats en-IN. */
export function fmt(n: number): string {
  return '₹' + Math.round(n).toLocaleString('en-IN')
}

/** Whole rupees from what someone typed ("1,500", "Rs. 500.50"). 0 when there is no usable number. */
export function parseAmount(text: string): number {
  const [number] = text.replace(/[,\s]/g, '').match(/\d+(\.\d+)?/) ?? []
  return Math.round(Number(number ?? 0))
}

/** Compact form used inside the donut: "₹21.4k", "₹8.6k", "₹950". */
export function short(n: number): string {
  return n >= 1000
    ? '₹' + (n / 1000).toFixed(n % 1000 === 0 ? 0 : 1) + 'k'
    : '₹' + Math.round(n)
}

export interface MoneySummary {
  collected: number
  expected: number
  /** What members still owe. One person's extra never hides another's shortfall. */
  pending: number
  spent: number
  remaining: number
  perHead: number
  /** remaining / members — what each head gets back (+) or still owes (−) at settle-up. */
  settlePerHead: number
  /** collected / expected, clamped to [0, 1+] (raw ratio). */
  progressPct: number
  fullyPaid: number
  partialCount: number
  pendingCount: number
  totalMembers: number
}

export function computeMoneySummary(
  members: readonly Member[],
  expenses: readonly Expense[],
  perHeadFee: number,
): MoneySummary {
  const totalMembers = members.length
  const spent = expenses.reduce((a, e) => a + e.amount, 0)
  const collected = members.reduce((a, m) => a + m.paid, 0)
  const fullyPaid = members.filter((m) => m.paid >= perHeadFee).length
  const partialCount = members.filter((m) => m.paid > 0 && m.paid < perHeadFee).length
  const pendingCount = members.filter((m) => m.paid === 0).length
  const expected = totalMembers * perHeadFee
  const pending = members.reduce((a, m) => a + Math.max(0, perHeadFee - m.paid), 0)
  const remaining = collected - spent
  const perHead = totalMembers ? spent / totalMembers : 0
  const settlePerHead = totalMembers ? remaining / totalMembers : 0
  const progressPct = expected ? collected / expected : 0

  return {
    collected,
    expected,
    pending,
    spent,
    remaining,
    perHead,
    settlePerHead,
    progressPct,
    fullyPaid,
    partialCount,
    pendingCount,
    totalMembers,
  }
}

export interface Settlement {
  memberId: string
  name: string
  /** Whole rupees. Positive: the pool owes them this much. Negative: they still owe the pool. */
  amount: number
}

/**
 * Who gets what back if the trip ended now: what each person paid, less an equal share of the spending.
 * Rupees that do not divide equally go to the first names, so the rows add up to what is in the pool.
 */
export function computeSettlements(members: readonly Member[], expenses: readonly Expense[]): Settlement[] {
  const spent = expenses.reduce((a, e) => a + e.amount, 0)
  const share = Math.ceil(spent / members.length)
  const spare = share * members.length - spent
  return members.map((m, i) => ({ memberId: m.id, name: m.name, amount: m.paid - share + (i < spare ? 1 : 0) }))
}

export interface CategorySlice {
  key: CategoryKey
  label: string
  color: string
  amount: number
  amountStr: string
  /** share of total spent, 0..1 */
  pct: number
  pctStr: string
}

export function computeCategoryBreakdown(expenses: readonly Expense[]): CategorySlice[] {
  const spent = expenses.reduce((a, e) => a + e.amount, 0)
  const sums = {} as Record<CategoryKey, number>
  for (const k of CATEGORY_ORDER) sums[k] = 0
  for (const e of expenses) sums[e.cat] = (sums[e.cat] ?? 0) + e.amount

  return CATEGORY_ORDER.filter((k) => sums[k] > 0).map((k) => ({
    key: k,
    label: CATS[k].label,
    color: CATS[k].color,
    amount: sums[k],
    amountStr: fmt(sums[k]),
    pct: spent ? sums[k] / spent : 0,
    pctStr: (spent ? Math.round((sums[k] / spent) * 100) : 0) + '%',
  }))
}

/**
 * Build the conic-gradient stop list for the spend donut.
 * `t` is the count-up progress (0..1) so the donut draws in.
 */
export function donutSegments(slices: readonly CategorySlice[], t: number): string {
  let acc = 0
  const segs = slices.map((c) => {
    const a = acc
    acc += c.pct * 360 * t
    return `${c.color} ${a}deg ${acc}deg`
  })
  segs.push(`transparent ${acc}deg 360deg`)
  return segs.join(',')
}

/** The day an expense is bucketed under: its spent-on date, else its creation day. */
export function expenseDayISO(e: Expense): string {
  return e.spentOn ?? isoDate(new Date(e.createdAt))
}

export interface DaySlice {
  /** YYYY-MM-DD bucket key. */
  dateISO: string
  /** "Jun 19" short label. */
  label: string
  /** "Thu" — short weekday. */
  weekday: string
  amount: number
  amountStr: string
  /** number of expenses logged that day. */
  count: number
  /** bar height as a fraction of the busiest day, 0..1. */
  heightPct: number
}

/**
 * Group expenses by the day they were spent, oldest→newest, for the calendar
 * bar chart. Heights are scaled to the busiest day so the tallest bar fills.
 */
export function computeDailyBreakdown(expenses: readonly Expense[]): DaySlice[] {
  const byDay = new Map<string, { amount: number; count: number }>()
  for (const e of expenses) {
    const key = expenseDayISO(e)
    const cur = byDay.get(key) ?? { amount: 0, count: 0 }
    byDay.set(key, { amount: cur.amount + e.amount, count: cur.count + 1 })
  }

  const keys = [...byDay.keys()].sort() // ISO strings sort chronologically
  const max = Math.max(1, ...keys.map((k) => byDay.get(k)!.amount))

  return keys.map((k) => {
    const { amount, count } = byDay.get(k)!
    const d = parseISODate(k)
    return {
      dateISO: k,
      label: shortLabelFromISO(k),
      weekday: d ? d.toLocaleDateString('en-IN', { weekday: 'short' }) : '',
      amount,
      amountStr: fmt(amount),
      count,
      heightPct: amount / max,
    }
  })
}
