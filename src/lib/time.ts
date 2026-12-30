/** Relative time labels matching the prototype's style ("Just now", "2 hrs ago", "Yesterday", "3 days ago"). */
export function formatRelativeTime(iso: string, now: Date = new Date()): string {
  const then = new Date(iso)
  const diffMs = now.getTime() - then.getTime()
  const min = Math.floor(diffMs / 60000)
  if (min < 1) return 'Just now'
  if (min < 60) return `${min} min ago`

  const hrs = Math.floor(min / 60)
  if (hrs < 24) return `${hrs} hr${hrs > 1 ? 's' : ''} ago`

  const days = Math.floor(hrs / 24)
  if (days === 1) return 'Yesterday'
  return `${days} days ago`
}

/** "Jun 19" — short en-IN day label used on expenses created in-app. */
export function shortDateLabel(d: Date = new Date()): string {
  return d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })
}

/** "26 Jun, 2:14 pm" from a timestamp, in local time. */
export function dateTimeLabel(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
}

/** "2:14 pm" from a timestamp, in local time. */
export function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
}

/** Local YYYY-MM-DD for a date (default today) — safe for <input type="date"> + DB date columns. */
export function isoDate(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Local YYYY-MM-DD for `days` ago (default yesterday). */
export function isoDaysAgo(days = 1, from: Date = new Date()): string {
  return isoDate(new Date(from.getTime() - days * 86_400_000))
}

/** Parse a YYYY-MM-DD string as a *local* date (no UTC midnight drift). null when malformed. */
export function parseISODate(iso: string): Date | null {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return null
  return new Date(y, m - 1, d)
}

const DAY_MS = 86_400_000

/** Which day of a trip it is, counting from 1. Rounded, because a day is an hour shorter or longer when the clocks change. */
function dayOf(startDate: string, day: string): number {
  const [start, then] = [parseISODate(startDate), parseISODate(day)]
  return start && then ? Math.round((then.getTime() - start.getTime()) / DAY_MS) + 1 : 1
}

/** Where a trip is in its days: "Starts 28 Jun", "Day 2 of 3", "Ended 30 Jun". Empty while its dates do not tell. */
export function tripDayLabel(startDate: string | null, endDate: string | null, today: string = isoDate()): string {
  if (endDate && today > endDate) return `Ended ${shortLabelFromISO(endDate)}`
  if (!startDate) return ''
  if (today < startDate) return `Starts ${shortLabelFromISO(startDate)}`
  return endDate ? `Day ${dayOf(startDate, today)} of ${dayOf(startDate, endDate)}` : `Started ${shortLabelFromISO(startDate)}`
}

/** "28 Jun to 30 Jun" */
export function tripDatesLabel(startDate: string | null, endDate: string | null): string {
  if (startDate && endDate) return [...new Set([startDate, endDate])].map(shortLabelFromISO).join(' to ')
  if (startDate) return `From ${shortLabelFromISO(startDate)}`
  return endDate ? `Until ${shortLabelFromISO(endDate)}` : 'No dates yet'
}

/** "Jun 19" from a YYYY-MM-DD string (parsed locally). Empty string when malformed. */
export function shortLabelFromISO(iso: string): string {
  const d = parseISODate(iso)
  return d ? shortDateLabel(d) : ''
}
