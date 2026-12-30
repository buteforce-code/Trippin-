import type { Stop, Weather } from '../../data/types'
import { MUTED_TEXT } from '../ui/a11y'

interface WeatherStripProps {
  stops: readonly Stop[]
  weatherOf: (stop: Stop) => Weather
  /** Live weather has been asked for and is not here yet. */
  isLoading: boolean
}

export function WeatherStrip({ stops, weatherOf, isLoading }: WeatherStripProps) {
  const known = stops.map((stop) => ({ stop, weather: weatherOf(stop) })).filter(({ weather }) => weather.icon || weather.temp || weather.cond)

  if (known.length === 0) {
    return <div style={{ fontSize: 12.5, color: MUTED_TEXT, fontWeight: 600, padding: '4px 2px', lineHeight: 1.45 }}>{whyEmpty(stops, isLoading)}</div>
  }
  return (
    <div style={{ display: 'flex', gap: 9, overflowX: 'auto', paddingBottom: 2 }}>
      {known.map(({ stop, weather }) => {
        const isCurrent = stop.state === 'current'
        return (
          <div
            key={stop.id}
            style={{
              flex: 'none',
              width: 74,
              background: isCurrent ? 'var(--tint)' : '#fff',
              borderRadius: 16,
              padding: '11px 8px',
              textAlign: 'center',
              boxShadow: '0 4px 12px rgba(11,77,74,.05)',
              border: `1.5px solid ${isCurrent ? 'var(--primary)' : 'transparent'}`,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 800, color: isCurrent ? 'var(--primary-d)' : 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {stop.name.replace('Fort ', '')}
            </div>
            <div style={{ fontSize: 22, margin: '4px 0', lineHeight: 1 }}>{weather.icon}</div>
            <div style={{ fontSize: 14, fontWeight: 800, fontFamily: "'Baloo 2',sans-serif", color: 'var(--ink)' }}>{weather.temp}</div>
            <div style={{ fontSize: 9.5, fontWeight: 700, color: MUTED_TEXT, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{weather.cond}</div>
          </div>
        )
      })}
    </div>
  )
}

function whyEmpty(stops: readonly Stop[], isLoading: boolean): string {
  if (isLoading) return 'Looking up the weather…'
  if (stops.length === 0) return 'Weather appears once you add destinations.'
  if (stops.every(({ lat, lng }) => lat === null || lng === null)) return 'Weather appears once a stop has its map position.'
  return 'There is no weather to show right now.'
}
