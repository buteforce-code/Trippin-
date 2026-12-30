import { useId } from 'react'
import type { TripForm } from '../../lib/tripForm'
import { input, label } from '../onboarding/formStyles'
import focus from '../ui/focus.module.css'

/** Narrow enough for the whole date to show with both days side by side, and one above the other on a small phone. */
const DAY = { flex: '1 1 136px', minWidth: 0 } as const
const DAY_INPUT = { ...input, padding: '13px 10px' } as const

interface TripFieldsProps {
  form: TripForm
  onChange: (patch: Partial<TripForm>) => void
}

/** Name, fee and dates, for a new trip and for one that is there already. */
export function TripFields({ form, onChange }: TripFieldsProps) {
  const id = useId()
  return (
    <>
      <label htmlFor={`${id}-name`} style={label}>Trip name</label>
      <input id={`${id}-name`} value={form.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="e.g. Goa '26" className={focus.ring} style={input} />

      <div style={{ marginTop: 16 }}>
        <label htmlFor={`${id}-fee`} style={label}>Each person pays in (₹)</label>
        <input id={`${id}-fee`} inputMode="numeric" value={form.perHead} onChange={(e) => onChange({ perHead: e.target.value })} placeholder="e.g. 5000" className={focus.ring} style={input} />
      </div>

      <div style={{ marginTop: 16, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <div style={DAY}>
          <label htmlFor={`${id}-start`} style={label}>First day</label>
          <input id={`${id}-start`} type="date" value={form.startDate} onChange={(e) => onChange({ startDate: e.target.value })} className={focus.ring} style={DAY_INPUT} />
        </div>
        <div style={DAY}>
          <label htmlFor={`${id}-end`} style={label}>Last day</label>
          <input id={`${id}-end`} type="date" value={form.endDate} min={form.startDate || undefined} onChange={(e) => onChange({ endDate: e.target.value })} className={focus.ring} style={DAY_INPUT} />
        </div>
      </div>
    </>
  )
}
