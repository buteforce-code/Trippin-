import { useTripSnapshot } from '../../hooks/queries'
import { LoadError } from '../ui/LoadError'
import { MUTED_TEXT } from '../ui/a11y'
import focus from '../ui/focus.module.css'

/** Says so when the figures on screen could not be refreshed. */
export function StaleTripNotice() {
  const { data, error, isFetching, refetch } = useTripSnapshot()
  return (
    <div role="status">
      {data && error && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#FFF3D6', color: '#6b4a00', borderRadius: 14, padding: '8px 8px 8px 14px', marginBottom: 12, fontSize: 12.5, fontWeight: 700, lineHeight: 1.35 }}>
          <div style={{ flex: 1 }}>Couldn’t refresh. This may be out of date.</div>
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className={`pressable ${focus.ring}`}
            style={{ border: 'none', cursor: 'pointer', flex: 'none', background: '#fff', color: '#6b4a00', fontWeight: 800, fontSize: 12.5, padding: '10px 13px', borderRadius: 10 }}
          >
            {isFetching ? 'Trying…' : 'Try again'}
          </button>
        </div>
      )}
    </div>
  )
}

/** Fills the space of a trip that is still loading, or that could not be loaded. */
export function MissingTripNotice() {
  const { data, error, refetch } = useTripSnapshot()
  if (data) return null
  if (error) return <LoadError title="Couldn’t load this trip" error={error} onRetry={() => void refetch()} />
  return <div role="status" style={{ fontSize: 13, color: MUTED_TEXT, fontWeight: 600, padding: '8px 2px' }}>Loading your trip…</div>
}
