import type { Upload } from '../../hooks/uploads'
import { errorMessage } from '../../lib/errors'
import { DANGER_BUTTON, KEEP_BUTTON } from '../sheets/sheetStyles'
import focus from '../ui/focus.module.css'

interface UploadFailuresProps {
  failed: readonly Upload[]
  onRetry: () => void
  onDismiss: () => void
}

/** Files that did not make it, by reason. Stays until they are sent again or dismissed. */
export function UploadFailures({ failed, onRetry, onDismiss }: UploadFailuresProps) {
  const byReason = new Map<string, string[]>()
  for (const { error, file } of failed) {
    const reason = errorMessage(error)
    byReason.set(reason, [...(byReason.get(reason) ?? []), file.name])
  }

  return (
    <div role="alert">
      {failed.length > 0 && (
        <div style={{ background: '#FFE9E4', color: '#a8321f', borderRadius: 18, padding: '13px 15px', marginTop: 10 }}>
          <div style={{ fontSize: 14, fontWeight: 800, fontFamily: "'Baloo 2',sans-serif" }}>
            {failed.length === 1 ? '1 file didn’t upload' : `${failed.length} files didn’t upload`}
          </div>
          {[...byReason].map(([reason, names]) => (
            <div key={reason} style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.45, marginTop: 5 }}>
              {reason} <span style={{ fontWeight: 800, overflowWrap: 'anywhere' }}>({names.length > 2 ? `${names[0]} and ${names.length - 1} more` : names.join(', ')})</span>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 8, marginTop: 11 }}>
            <button type="button" onClick={onDismiss} className={`pressable ${focus.ring}`} style={KEEP_BUTTON}>
              Dismiss
            </button>
            <button type="button" onClick={onRetry} className={`pressable ${focus.ring}`} style={DANGER_BUTTON}>
              Try again
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
