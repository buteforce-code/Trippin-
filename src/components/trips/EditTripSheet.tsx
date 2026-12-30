import { useState } from 'react'
import type { TripListItem } from '../../data/types'
import { useUpdateTrip } from '../../hooks/queries'
import { fmt, parseAmount } from '../../lib/money'
import { readTrip, tripFormOf, type TripForm } from '../../lib/tripForm'
import { SheetShell } from '../sheets/SheetShell'
import { PRIMARY_BUTTON, SHEET_SUBTITLE, SHEET_TITLE } from '../sheets/sheetStyles'
import { ErrorNote } from '../ui/ErrorNote'
import { MUTED_TEXT } from '../ui/a11y'
import focus from '../ui/focus.module.css'
import { TripFields } from './TripFields'

interface EditTripSheetProps {
  trip: TripListItem
  onClose: () => void
}

/** Changes the name, fee or dates. Route Head and Assistants only. */
export function EditTripSheet({ trip, onClose }: EditTripSheetProps) {
  const update = useUpdateTrip()
  const [form, setForm] = useState(() => tripFormOf(trip))
  const [mistake, setMistake] = useState<string | null>(null)
  const fee = parseAmount(form.perHead)

  const change = (patch: Partial<TripForm>) => {
    setForm({ ...form, ...patch })
    setMistake(null)
  }
  const handleSave = () => {
    const typed = readTrip(form)
    if (typeof typed === 'string') return setMistake(typed)
    update.mutate({ trip, details: typed }, { onSuccess: onClose })
  }

  return (
    <SheetShell
      onClose={onClose}
      isBusy={update.isPending}
      ariaLabel="Edit trip"
      footer={
        <>
          <ErrorNote error={mistake ?? update.error} />
          <button type="button" onClick={handleSave} disabled={update.isPending} className={`pressable ${focus.ringOnDark}`} style={{ ...PRIMARY_BUTTON, opacity: update.isPending ? 0.7 : 1 }}>
            {update.isPending ? 'Saving…' : 'Save changes'}
          </button>
        </>
      }
    >
      <div style={SHEET_TITLE}>Edit trip</div>
      <div style={SHEET_SUBTITLE}>Everyone on the trip sees the change</div>
      <TripFields form={form} onChange={change} />
      <div role="status" style={{ fontSize: 12, fontWeight: 700, color: MUTED_TEXT, lineHeight: 1.4, margin: '12px 0' }}>
        {fee > 0 && fee !== trip.perHeadAmount && `Everyone’s share becomes ${fmt(fee)}. What they have paid so far stays as it is.`}
      </div>
    </SheetShell>
  )
}
