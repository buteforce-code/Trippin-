import type { Stop } from '../../data/types'
import { useRemoveStop } from '../../hooks/queries'
import { SheetShell } from '../sheets/SheetShell'
import { DANGER_BUTTON, KEEP_BUTTON, SHEET_SUBTITLE, SHEET_TITLE } from '../sheets/sheetStyles'
import { ErrorNote } from '../ui/ErrorNote'
import focus from '../ui/focus.module.css'

interface RemoveStopSheetProps {
  tripId: string
  stop: Stop
  onClose: () => void
}

export function RemoveStopSheet({ tripId, stop, onClose }: RemoveStopSheetProps) {
  const remove = useRemoveStop()

  return (
    <SheetShell onClose={onClose} isBusy={remove.isPending} ariaLabel={`Remove ${stop.name}?`}>
      <div style={SHEET_TITLE}>Remove {stop.name}?</div>
      <div style={SHEET_SUBTITLE}>It goes from the route for everyone on the trip.</div>
      <ErrorNote error={remove.error} />
      <div style={{ display: 'flex', gap: 10 }}>
        <button type="button" onClick={onClose} disabled={remove.isPending} className={`pressable ${focus.ring}`} style={KEEP_BUTTON}>
          Keep it
        </button>
        <button
          type="button"
          onClick={() => remove.mutate({ tripId, stop }, { onSuccess: onClose })}
          disabled={remove.isPending}
          className={`pressable ${focus.ring}`}
          style={{ ...DANGER_BUTTON, opacity: remove.isPending ? 0.6 : 1 }}
        >
          {remove.isPending ? 'Removing…' : 'Remove'}
        </button>
      </div>
    </SheetShell>
  )
}
