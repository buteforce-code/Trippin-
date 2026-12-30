import { useState } from 'react'
import type { TripListItem } from '../../data/types'
import { fmt } from '../../lib/money'
import { tripDatesLabel } from '../../lib/time'
import { MUTED_TEXT } from '../ui/a11y'
import focus from '../ui/focus.module.css'
import { DeleteTripSheet } from './DeleteTripSheet'
import { EditTripSheet } from './EditTripSheet'

const BUTTON = { cursor: 'pointer', fontWeight: 800, fontSize: 13, padding: '10px 14px', borderRadius: 14, background: '#fff' } as const

interface TripSettingsProps {
  trip: TripListItem
  canDelete: boolean
}

/** Name, fee and dates of the trip, for the people who may change them. */
export function TripSettings({ trip, canDelete }: TripSettingsProps) {
  // Holds the trip as it was when the sheet opened, so that a sheet never moves on to another trip.
  const [sheet, setSheet] = useState<{ kind: 'edit' | 'delete'; trip: TripListItem } | null>(null)
  const close = () => setSheet(null)

  return (
    <div style={{ background: '#fff', borderRadius: 'var(--radius-md)', padding: '14px 16px', boxShadow: '0 4px 12px rgba(11,77,74,.05)' }}>
      <div style={{ fontSize: 14.5, fontWeight: 700, overflowWrap: 'anywhere' }}>{trip.name}</div>
      <div style={{ fontSize: 12, fontWeight: 600, color: MUTED_TEXT, marginTop: 3 }}>
        {fmt(trip.perHeadAmount)} each · {tripDatesLabel(trip.startDate, trip.endDate)}
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button type="button" onClick={() => setSheet({ kind: 'edit', trip })} className={`pressable ${focus.ring}`} style={{ ...BUTTON, flex: 1, border: '1.5px solid var(--primary)', color: 'var(--primary-d)' }}>
          Edit name, fee or dates
        </button>
        {canDelete && (
          <button type="button" onClick={() => setSheet({ kind: 'delete', trip })} className={`pressable ${focus.ring}`} style={{ ...BUTTON, border: '1.5px solid #f3d4d5', color: '#c9402a' }}>
            Delete trip
          </button>
        )}
      </div>

      {sheet?.kind === 'edit' && <EditTripSheet trip={sheet.trip} onClose={close} />}
      {sheet?.kind === 'delete' && <DeleteTripSheet trip={sheet.trip} onClose={close} />}
    </div>
  )
}
