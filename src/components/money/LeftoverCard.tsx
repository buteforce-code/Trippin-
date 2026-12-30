import { useTripSnapshot } from '../../hooks/queries'
import { computeSettlements, fmt, type MoneySummary, type Settlement } from '../../lib/money'
import { MUTED_TEXT } from '../ui/a11y'
import focus from '../ui/focus.module.css'

const SHORT = '#c9402a'
const BACK = '#1c7f52'

interface LeftoverCardProps {
  summary: MoneySummary
  /** Remaining in the pool, already multiplied by the count-up. */
  remaining: number
}

/** What is left in the pool, and who gets how much of it back. */
export function LeftoverCard({ summary, remaining }: LeftoverCardProps) {
  const { data } = useTripSnapshot()
  if (!data) return null

  const settlements = computeSettlements(data.members, data.expenses)
  const isEven = data.members.every((m) => m.paid === data.members[0].paid)
  const isShort = summary.remaining < 0

  return (
    <div style={{ marginTop: 12, background: '#fff', borderRadius: 'var(--radius-lg)', padding: '14px 16px', boxShadow: '0 4px 12px rgba(11,77,74,.05)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <div style={{ width: 46, height: 46, borderRadius: 14, background: 'var(--tint)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, flex: 'none' }} aria-hidden="true">
          {isShort ? '⚠️' : '🪙'}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: MUTED_TEXT }}>Leftover in the pool</div>
          <div style={{ fontSize: 24, fontWeight: 800, fontFamily: "'Baloo 2',sans-serif", lineHeight: 1.1, color: isShort ? SHORT : 'var(--ink)' }}>{fmt(remaining)}</div>
          <div style={{ fontSize: 11, fontWeight: 600, color: MUTED_TEXT, marginTop: 2 }}>{fmt(summary.spent)} spent of {fmt(summary.collected)} collected</div>
        </div>
        {/* One figure per head is only true when everyone has paid the same. */}
        {isEven && (
          <div style={{ textAlign: 'right', flex: 'none' }}>
            <div style={{ fontSize: 15, fontWeight: 800, fontFamily: "'Baloo 2',sans-serif", color: isShort ? SHORT : BACK }}>{fmt(Math.abs(summary.settlePerHead))}</div>
            <div style={{ fontSize: 10, fontWeight: 700, color: MUTED_TEXT, lineHeight: 1.2 }}>{isShort ? 'more / head' : 'back / head'}</div>
          </div>
        )}
      </div>

      <details style={{ marginTop: 10 }}>
        <summary className={focus.ring} style={{ cursor: 'pointer', fontSize: 12, fontWeight: 800, padding: '8px 0' }}>Settle up: who gets what</summary>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {settlements.map((s) => (
            <SettlementRow key={s.memberId} settlement={s} />
          ))}
        </ul>
        <div style={{ fontSize: 11, fontWeight: 600, color: MUTED_TEXT, marginTop: 6 }}>What each person paid in, less an equal share of the spending.</div>
      </details>
    </div>
  )
}

function SettlementRow({ settlement: { name, amount } }: { settlement: Settlement }) {
  const rounded = Math.round(amount)
  return (
    <li style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 12.5, fontWeight: 700, padding: '6px 0', borderTop: '1px solid #eef5f3' }}>
      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
      <span style={{ flex: 'none', color: rounded < 0 ? SHORT : BACK }}>
        {rounded === 0 ? 'settled' : rounded < 0 ? `owes ${fmt(-rounded)}` : `gets ${fmt(rounded)} back`}
      </span>
    </li>
  )
}
