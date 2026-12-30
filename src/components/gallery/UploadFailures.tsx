import { useState } from 'react'
import type { Upload } from '../../hooks/uploads'
import { errorMessage } from '../../lib/errors'
import { useTrip } from '../../providers/TripProvider'
import { DANGER_BUTTON, KEEP_BUTTON } from '../sheets/sheetStyles'
import focus from '../ui/focus.module.css'

interface UploadFailuresProps {
  failed: readonly Upload[]
  onRetry: () => void
  onDismiss: () => void
}

/** Files that did not make it, whichever trip they were for. Stays until they are sent again or dismissed. */
export function UploadFailures(props: UploadFailuresProps) {
  return <div role="alert">{props.failed.length > 0 && <Failures {...props} />}</div>
}

const listed = (names: readonly string[]): string => (names.length > 2 ? `${names[0]} and ${names.length - 1} more` : names.join(', '))

function Failures({ failed, onRetry, onDismiss }: UploadFailuresProps) {
  const { trips, currentTripId } = useTrip()
  const [isAsking, setAsking] = useState(false)

  const tripNote = (tripId: string): string =>
    tripId === currentTripId ? '' : `, for ${trips.find((trip) => trip.id === tripId)?.name ?? 'a trip you are no longer in'}`
  const byReason = new Map<string, { reason: string; trip: string; names: string[] }>()
  for (const { tripId, error, file } of failed) {
    const reason = errorMessage(error)
    const key = `${tripId} ${reason}`
    byReason.set(key, { reason, trip: tripNote(tripId), names: [...(byReason.get(key)?.names ?? []), file.name] })
  }

  return (
    <div style={{ background: '#FFE9E4', color: '#a8321f', borderRadius: 18, padding: '13px 15px', marginTop: 10 }}>
      <div style={{ fontSize: 14, fontWeight: 800, fontFamily: "'Baloo 2',sans-serif" }}>
        {failed.length === 1 ? '1 file didn’t upload' : `${failed.length} files didn’t upload`}
      </div>
      {[...byReason].map(([key, { reason, trip, names }]) => (
        <div key={key} style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.45, marginTop: 5 }}>
          {reason} <span style={{ fontWeight: 800, overflowWrap: 'anywhere' }}>({listed(names)}{trip})</span>
        </div>
      ))}
      {isAsking && (
        <div style={{ fontSize: 12.5, fontWeight: 800, lineHeight: 1.45, marginTop: 9 }}>
          Pictures taken with the camera in this app are not saved on your phone. Delete them for good?
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 11 }}>
        {isAsking ? (
          <>
            <button type="button" onClick={() => setAsking(false)} className={`pressable ${focus.ring}`} style={KEEP_BUTTON}>
              Keep
            </button>
            <button type="button" onClick={onDismiss} className={`pressable ${focus.ring}`} style={DANGER_BUTTON}>
              Delete for good
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => (failed.some((upload) => upload.isOnlyCopy) ? setAsking(true) : onDismiss())}
              className={`pressable ${focus.ring}`}
              style={KEEP_BUTTON}
            >
              Dismiss
            </button>
            <button type="button" onClick={onRetry} className={`pressable ${focus.ring}`} style={DANGER_BUTTON}>
              Try again
            </button>
          </>
        )}
      </div>
    </div>
  )
}
