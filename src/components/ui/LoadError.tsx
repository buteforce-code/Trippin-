import { errorMessage, isUnreachable } from '../../lib/errors'
import { APP_NAME } from '../../lib/brand'
import { card, primaryBtn, screenWrap, subtle } from '../onboarding/formStyles'
import focus from './focus.module.css'

interface LoadErrorProps {
  /** What is missing, as in "Couldn't load your trips". */
  title: string
  error: unknown
  onRetry: () => void
}

/** Stands in for something that did not load, so that a failure never looks like an empty trip. */
export function LoadError({ title, error, onRetry }: LoadErrorProps) {
  return (
    <div role="alert" style={{ ...card, textAlign: 'center' }}>
      <div style={{ fontSize: 36, lineHeight: 1 }} aria-hidden="true">{isUnreachable(error) ? '📡' : '🧭'}</div>
      <div style={{ fontSize: 17, fontWeight: 800, fontFamily: "'Baloo 2',sans-serif", marginTop: 10 }}>{title}</div>
      <div style={subtle}>{errorMessage(error)}</div>
      {isUnreachable(error) && <SleepHint />}
      <button type="button" onClick={onRetry} className={`pressable ${focus.ringOnDark}`} style={primaryBtn}>
        Try again
      </button>
    </div>
  )
}

export function LoadErrorPage(props: LoadErrorProps) {
  return (
    <div className="app-bg" data-theme="lagoon" style={{ alignItems: 'center' }}>
      <div style={screenWrap}>
        <LoadError {...props} />
      </div>
    </div>
  )
}

/** A free Supabase project pauses itself when nobody uses it, and only its owner can start it again. */
export function SleepHint() {
  return (
    <div style={subtle}>
      If your internet is fine, the trip database may be asleep. It pauses after about a week without use, and whoever
      set up {APP_NAME} can wake it from the Supabase dashboard.
    </div>
  )
}
