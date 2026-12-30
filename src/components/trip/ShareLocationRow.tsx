import type { LocationSharing } from '../../hooks/useLocationSharing'
import { MUTED_TEXT } from '../ui/a11y'
import focus from '../ui/focus.module.css'

interface ShareLocationRowProps {
  sharing: LocationSharing
  /** How many people the map shows, and whether this phone is one of them. */
  shownCount: number
  isShown: boolean
}

/** Opt-in switch for showing the others where this phone is. */
export function ShareLocationRow({ sharing: { isOn, problem, turnOn, turnOff }, shownCount, isShown }: ShareLocationRowProps) {
  const looking = isOn && !isShown ? 'Finding where you are…' : null
  const others = shownCount > 0 ? `${shownCount} sharing now · updates every minute` : 'On only while the app is open, for a day at most'

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, background: '#fff', borderRadius: 16, padding: '12px 14px', marginTop: 10, boxShadow: '0 4px 12px rgba(11,77,74,.05)' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 800, fontFamily: "'Baloo 2',sans-serif", display: 'flex', alignItems: 'center', gap: 6 }}>
          <span aria-hidden="true">📍</span> Share my live location
        </div>
        <div role="status" style={{ fontSize: 11.5, fontWeight: 600, color: problem ? '#a8321f' : MUTED_TEXT, marginTop: 2, lineHeight: 1.4 }}>
          {problem ?? looking ?? others}
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={isOn}
        aria-label="Share my live location"
        onClick={isOn ? turnOff : turnOn}
        className={focus.ring}
        style={{ flex: 'none', width: 50, height: 30, borderRadius: 30, border: 'none', cursor: 'pointer', padding: 3, background: isOn ? 'var(--primary)' : '#d7e3e0', transition: 'background .2s', display: 'flex', justifyContent: isOn ? 'flex-end' : 'flex-start' }}
      >
        <span style={{ width: 24, height: 24, borderRadius: '50%', background: '#fff', boxShadow: '0 2px 5px rgba(0,0,0,.25)' }} />
      </button>
    </div>
  )
}
