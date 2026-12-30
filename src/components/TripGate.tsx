import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useTrip } from '../providers/TripProvider'
import { APP_NAME } from '../lib/brand'
import { LoadErrorPage } from './ui/LoadError'

/**
 * Gate for trip-scoped routes. Runs after auth (AuthGate) and decides where a
 * signed-in user should land:
 *
 *  - trips could not be loaded → say so, with a way to try again
 *  - no trips yet              → /my-trips (create one, or join with an invite)
 *  - current trip not onboarded (no nickname) → /onboarding
 *  - otherwise                 → render the app
 */
export function TripGate({ children }: { children: ReactNode }) {
  const { trips, currentTrip, isLoadingTrips, tripsError, refetchTrips } = useTrip()

  if (isLoadingTrips) {
    return (
      <div className="app-bg" data-theme="lagoon" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div role="status" style={{ fontFamily: "'Baloo 2',sans-serif", fontWeight: 800, fontSize: 24, color: 'var(--primary-d)' }}>{APP_NAME} 🌴</div>
      </div>
    )
  }

  if (tripsError) return <LoadErrorPage title="Couldn’t open your trip" error={tripsError} onRetry={refetchTrips} />

  if (trips.length === 0) return <Navigate to="/my-trips" replace />

  // currentTrip can momentarily be null while TripProvider settles the default.
  if (currentTrip && !currentTrip.myOnboardingComplete) return <Navigate to="/onboarding" replace />

  return <>{children}</>
}
