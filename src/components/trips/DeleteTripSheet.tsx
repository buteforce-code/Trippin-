import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { TripListItem, TripSnapshot } from '../../data/types'
import { useDeleteTrip, useTripSnapshot } from '../../hooks/queries'
import { fmt } from '../../lib/money'
import { SheetShell } from '../sheets/SheetShell'
import { DANGER_BUTTON, FIELD_LABEL, KEEP_BUTTON, SHEET_SUBTITLE, SHEET_TITLE, TEXT_INPUT } from '../sheets/sheetStyles'
import { ErrorNote } from '../ui/ErrorNote'
import focus from '../ui/focus.module.css'

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

function contents({ payments, expenses, media }: TripSnapshot): string {
  const paid = payments.reduce((sum, { amount }) => sum + amount, 0)
  return `the record of ${fmt(paid)} paid in, ${count(expenses.length, 'expense', 'expenses')} and ${count(media.length, 'photo or video', 'photos and videos')}`
}

interface DeleteTripSheetProps {
  trip: TripListItem
  onClose: () => void
}

/** The one thing in the app that nobody can undo, so the name of the trip has to be typed first. */
export function DeleteTripSheet({ trip, onClose }: DeleteTripSheetProps) {
  const { data } = useTripSnapshot()
  const remove = useDeleteTrip()
  const navigate = useNavigate()
  const [typed, setTyped] = useState('')
  const isSure = typed.trim().toLowerCase() === trip.name.trim().toLowerCase()
  const isBlocked = !isSure || remove.isPending

  return (
    <SheetShell
      onClose={onClose}
      isBusy={remove.isPending}
      ariaLabel={`Delete ${trip.name}?`}
      footer={
        <>
          <ErrorNote error={remove.error} />
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" onClick={onClose} disabled={remove.isPending} className={`pressable ${focus.ring}`} style={KEEP_BUTTON}>
              Keep it
            </button>
            <button
              type="button"
              onClick={() => remove.mutate(trip.id, { onSuccess: () => navigate('/my-trips') })}
              disabled={isBlocked}
              className={`pressable ${focus.ring}`}
              style={{ ...DANGER_BUTTON, opacity: isBlocked ? 0.5 : 1 }}
            >
              {remove.isPending ? 'Deleting…' : 'Delete for everyone'}
            </button>
          </div>
        </>
      }
    >
      <div style={SHEET_TITLE}>Delete {trip.name}?</div>
      <div style={{ ...SHEET_SUBTITLE, lineHeight: 1.5 }}>
        This deletes {data ? contents(data) : 'everything in the trip'}, for everyone on it. It can’t be undone. Download the photos you want to keep first.
      </div>
      <label htmlFor="delete-trip-name" style={{ ...FIELD_LABEL, display: 'block', textTransform: 'none' }}>
        Type {trip.name} to delete it
      </label>
      <input id="delete-trip-name" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" className={focus.ring} style={{ ...TEXT_INPUT, marginBottom: 12 }} />
    </SheetShell>
  )
}
