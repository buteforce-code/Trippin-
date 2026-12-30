import type { Stop, StopState, Weather } from '../../data/types'
import { MUTED_TEXT } from '../ui/a11y'
import focus from '../ui/focus.module.css'

interface StopStyling {
  dot: string
  badge: string
  badgeBg: string
  badgeColor: string
  border: string
}

const STYLING: Record<StopState, StopStyling> = {
  done: { dot: '#2BB673', badge: 'Visited', badgeBg: '#D6F2E3', badgeColor: '#1f9b62', border: 'transparent' },
  current: { dot: 'var(--accent)', badge: 'Now', badgeBg: 'var(--accent)', badgeColor: '#fff', border: 'var(--accent)' },
  up: { dot: '#cdddd9', badge: 'Upcoming', badgeBg: '#eef4f2', badgeColor: '#7c948f', border: 'transparent' },
}

function timelineLineColor(state: StopState, isLast: boolean): string {
  if (isLast) return 'transparent'
  return state === 'done' ? '#9fdcbf' : '#dbe8e5'
}

const ROW_BUTTON = { cursor: 'pointer', fontWeight: 800, fontSize: 12.5, padding: '7px 14px', borderRadius: 12 } as const

interface ItineraryRowProps {
  stop: Stop
  weather: Weather
  isLast: boolean
  canEdit: boolean
  onEdit: () => void
  onRemove: () => void
}

export function ItineraryRow({ stop, weather, isLast, canEdit, onEdit, onRemove }: ItineraryRowProps) {
  const st = STYLING[stop.state]
  const stay = stop.nights ? `${stop.nights} ${stop.nights === 1 ? 'night' : 'nights'}` : ''
  const details = [stop.dates, stay, [weather.icon, weather.temp].filter(Boolean).join(' ')].filter(Boolean)

  return (
    <div style={{ display: 'flex', gap: 14 }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 24, flex: 'none' }}>
        <div style={{ width: 18, height: 18, borderRadius: '50%', background: st.dot, border: '3px solid #fff', boxShadow: `0 0 0 2px ${st.dot}`, marginTop: 4 }} />
        <div style={{ width: 3, flex: 1, background: timelineLineColor(stop.state, isLast), borderRadius: 2, minHeight: 34 }} />
      </div>
      <div style={{ flex: 1, minWidth: 0, background: '#fff', borderRadius: 18, padding: '14px 16px', marginBottom: 12, boxShadow: '0 4px 12px rgba(11,77,74,.05)', border: `1.5px solid ${st.border}` }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ fontSize: 15, fontWeight: 800, fontFamily: "'Baloo 2',sans-serif", minWidth: 0, overflowWrap: 'anywhere' }}>{stop.name}</div>
          <div style={{ flex: 'none', fontSize: 10.5, fontWeight: 800, padding: '4px 9px', borderRadius: 14, background: st.badgeBg, color: st.badgeColor }}>{st.badge}</div>
        </div>
        {details.length > 0 && <div style={{ fontSize: 12, color: MUTED_TEXT, fontWeight: 600, marginTop: 3 }}>{details.join(' · ')}</div>}
        {stop.note && <div style={{ fontSize: 12.5, marginTop: 7, lineHeight: 1.4, overflowWrap: 'anywhere' }}>{stop.note}</div>}

        {canEdit && (
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button type="button" onClick={onEdit} aria-label={`Edit ${stop.name}`} className={`pressable ${focus.ring}`} style={{ ...ROW_BUTTON, border: '1.5px solid #e3efec', background: 'var(--bg)', color: 'var(--primary-d)' }}>
              Edit
            </button>
            <button type="button" onClick={onRemove} aria-label={`Remove ${stop.name}`} className={`pressable ${focus.ring}`} style={{ ...ROW_BUTTON, border: '1.5px solid #f3dcd8', background: '#fdf1ef', color: '#c0392b' }}>
              Remove
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
