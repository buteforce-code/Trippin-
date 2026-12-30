import type { MediaItem } from '../../data/types'
import { useDeleteMedia } from '../../hooks/queries'
import { SheetShell } from '../sheets/SheetShell'
import { DANGER_BUTTON, KEEP_BUTTON, SHEET_SUBTITLE, SHEET_TITLE } from '../sheets/sheetStyles'
import { ErrorNote } from '../ui/ErrorNote'
import focus from '../ui/focus.module.css'

interface DeleteMediaSheetProps {
  item: MediaItem
  tripId: string
  onClose: () => void
}

/** Asks before a shared photo or video goes for good. Leaves with its tile once it is gone. */
export function DeleteMediaSheet({ item, tripId, onClose }: DeleteMediaSheetProps) {
  const remove = useDeleteMedia()
  const kind = item.isVideo ? 'video' : 'photo'

  return (
    <SheetShell onClose={onClose} isBusy={remove.isPending} ariaLabel={`Delete this ${kind}?`}>
      <div style={SHEET_TITLE}>Delete this {kind}?</div>
      <div style={SHEET_SUBTITLE}>It goes for everyone on the trip, and can’t be brought back.</div>
      <ErrorNote error={remove.error} />
      <div style={{ display: 'flex', gap: 10 }}>
        <button type="button" onClick={onClose} disabled={remove.isPending} className={`pressable ${focus.ring}`} style={KEEP_BUTTON}>
          Keep it
        </button>
        <button
          type="button"
          onClick={() => remove.mutate({ tripId, item })}
          disabled={remove.isPending}
          className={`pressable ${focus.ring}`}
          style={{ ...DANGER_BUTTON, opacity: remove.isPending ? 0.6 : 1 }}
        >
          {remove.isPending ? 'Deleting…' : `Delete ${kind}`}
        </button>
      </div>
    </SheetShell>
  )
}
