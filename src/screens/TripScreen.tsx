import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { useLiveWeather, useMembers, usePositions, useTripSnapshot } from '../hooks/queries'
import type { LocationSharing } from '../hooks/useLocationSharing'
import { useTrip } from '../providers/TripProvider'
import { useAuth } from '../providers/AuthProvider'
import { AddDestinationButton } from '../components/trip/AddDestinationButton'
import { ItineraryEmptyState } from '../components/trip/ItineraryEmptyState'
import { ItineraryRow } from '../components/trip/ItineraryRow'
import { LiveTripMap } from '../components/trip/LiveTripMap'
import { RemoveStopSheet } from '../components/trip/RemoveStopSheet'
import { ShareLocationRow } from '../components/trip/ShareLocationRow'
import { StopEditorSheet } from '../components/trip/StopEditorSheet'
import { WeatherStrip } from '../components/trip/WeatherStrip'
import { MUTED_TEXT } from '../components/ui/a11y'
import type { LivePosition, MemberDetail, Stop } from '../data/types'

const SECTION_TITLE = { fontSize: 15, fontWeight: 800, fontFamily: "'Baloo 2',sans-serif" } as const

// The map draws again when it is handed a new list, so "nothing yet" is always the same one.
const NO_STOPS: Stop[] = []
const NO_MEMBERS: MemberDetail[] = []
const NO_POSITIONS: LivePosition[] = []

const newStop = (): Stop => ({ id: crypto.randomUUID(), name: '', dates: '', nights: null, note: '', state: 'up', icon: '', temp: '', cond: '', lat: null, lng: null })

type OpenSheet = { kind: 'add' | 'edit' | 'remove'; stop: Stop } | null

export function TripScreen() {
  const { data } = useTripSnapshot()
  const stops = data?.stops ?? NO_STOPS
  const { data: live, isLoading } = useLiveWeather(stops)
  const { canEditMoney: canEdit, currentTripId } = useTrip()
  const { data: members = NO_MEMBERS } = useMembers(currentTripId)
  const { data: positions = NO_POSITIONS } = usePositions(currentTripId)
  const { session } = useAuth()
  const youUserId = session?.user.id ?? null
  const sharing = useOutletContext<LocationSharing>()
  const [sheet, setSheet] = useState<OpenSheet>(null)

  const title = <div style={{ fontSize: 24, fontWeight: 800, fontFamily: "'Baloo 2',sans-serif", padding: '8px 2px 14px' }}>Our route</div>
  if (!data || !currentTripId) return <div>{title}</div>

  const weatherOf = (stop: Stop) => live?.get(stop.id) ?? stop
  const openNew = () => setSheet({ kind: 'add', stop: newStop() })
  const close = () => setSheet(null)

  return (
    <div>
      {title}
      <LiveTripMap stops={stops} members={members} positions={positions} youUserId={youUserId} />
      <ShareLocationRow sharing={sharing} shownCount={positions.length} isShown={positions.some(({ userId }) => userId === youUserId)} />

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '18px 2px 10px' }}>
        <div style={SECTION_TITLE}>Weather</div>
        <div style={{ fontSize: 11, fontWeight: 700, color: MUTED_TEXT }}>{stops.length === 1 ? '1 stop' : `${stops.length} stops`}</div>
      </div>
      <WeatherStrip stops={stops} weatherOf={weatherOf} isLoading={isLoading} />

      <div style={{ ...SECTION_TITLE, margin: '20px 2px 12px' }}>Itinerary</div>
      {stops.length > 0 ? (
        <>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {stops.map((stop, i) => (
              <ItineraryRow
                key={stop.id}
                stop={stop}
                weather={weatherOf(stop)}
                isLast={i === stops.length - 1}
                canEdit={canEdit}
                onEdit={() => setSheet({ kind: 'edit', stop })}
                onRemove={() => setSheet({ kind: 'remove', stop })}
              />
            ))}
          </div>
          {canEdit && <AddDestinationButton onClick={openNew} variant="ghost" />}
        </>
      ) : (
        <ItineraryEmptyState canEdit={canEdit} onAdd={openNew} />
      )}

      {sheet?.kind === 'remove' && <RemoveStopSheet tripId={currentTripId} stop={sheet.stop} onClose={close} />}
      {sheet && sheet.kind !== 'remove' && <StopEditorSheet tripId={currentTripId} stop={sheet.stop} isNew={sheet.kind === 'add'} onClose={close} />}
    </div>
  )
}
