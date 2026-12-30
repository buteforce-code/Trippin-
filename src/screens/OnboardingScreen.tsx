import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import type { MemberDetail, TripListItem } from '../data/types'
import { useMembers, useUpdateMyOnboarding } from '../hooks/queries'
import { useAuth } from '../providers/AuthProvider'
import { useTrip } from '../providers/TripProvider'
import { card, heading, input, label, primaryBtn, screenWrap, subtle } from '../components/onboarding/formStyles'
import { BrandSplash } from '../components/motion/BrandSplash'
import { ErrorNote } from '../components/ui/ErrorNote'
import { LoadErrorPage } from '../components/ui/LoadError'
import focus from '../components/ui/focus.module.css'

/** Who someone is on the current trip: asked once on the way in, and open to changes from the crew list after that. */
export function OnboardingScreen() {
  const { currentTrip, isLoadingTrips, tripsError, refetchTrips } = useTrip()
  const { data: members, error, refetch } = useMembers(currentTrip?.id ?? null)
  const { session } = useAuth()

  if (tripsError) return <LoadErrorPage title="Couldn’t open your trip" error={tripsError} onRetry={refetchTrips} />
  if (!currentTrip) return isLoadingTrips ? <BrandSplash /> : <Navigate to="/my-trips" replace />
  if (members) return <DetailsForm key={currentTrip.id} trip={currentTrip} me={members.find((m) => m.userId === session?.user.id)} />
  return error ? <LoadErrorPage title="Couldn’t open your details" error={error} onRetry={() => void refetch()} /> : <BrandSplash />
}

function DetailsForm({ trip, me }: { trip: TripListItem; me: MemberDetail | undefined }) {
  const navigate = useNavigate()
  const save = useUpdateMyOnboarding()
  const [isFirstTime] = useState(!trip.myOnboardingComplete)
  const [nickname, setNickname] = useState(me?.nickname ?? '')
  const [fullName, setFullName] = useState(me?.fullName ?? '')
  const [priorNote, setPriorNote] = useState(me?.priorContributionNote ?? '')
  const isBlocked = save.isPending || !nickname.trim()

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (isBlocked) return
    save.mutate(
      { tripId: trip.id, nickname: nickname.trim(), fullName: fullName.trim() || null, priorContributionNote: priorNote.trim() || null },
      { onSuccess: () => navigate(isFirstTime ? '/home' : '/trips', { replace: true }) },
    )
  }

  return (
    <div className="app-bg" data-theme="lagoon" style={{ alignItems: 'center' }}>
      <div style={screenWrap}>
        <div style={{ marginBottom: 18 }}>
          <div style={heading}>{isFirstTime ? 'Welcome aboard 👋' : 'Your details'}</div>
          <div style={subtle}>
            {isFirstTime ? 'Quick intro for ' : 'How the others see you on '}
            <b style={{ color: 'var(--ink)' }}>{trip.name}</b>
            {isFirstTime ? ' — tell the crew who you are.' : '.'}
          </div>
        </div>

        <form onSubmit={onSubmit} style={card}>
          <label htmlFor="ob-nickname" style={label}>Nickname (shown to the crew)</label>
          <input id="ob-nickname" value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="e.g. Rohan" required className={focus.ring} style={input} />

          <div style={{ marginTop: 16 }}>
            <label htmlFor="ob-fullname" style={label}>Full name (optional)</label>
            <input id="ob-fullname" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Rohan Menon" className={focus.ring} style={input} />
          </div>

          <div style={{ marginTop: 16 }}>
            <label htmlFor="ob-prior" style={label}>Already contributed? (optional note)</label>
            <input id="ob-prior" value={priorNote} onChange={(e) => setPriorNote(e.target.value)} placeholder="e.g. Paid ₹2,000 to Arjun in cash" className={focus.ring} style={input} />
            <div style={{ ...subtle, marginTop: 6 }}>The Route Head will reconcile this against the pool.</div>
          </div>

          <ErrorNote error={save.error} />
          <button type="submit" disabled={isBlocked} className={`pressable ${focus.ringOnDark}`} style={{ ...primaryBtn, opacity: isBlocked ? 0.6 : 1 }}>
            {save.isPending ? 'Saving…' : isFirstTime ? 'Enter the trip' : 'Save'}
          </button>
        </form>

        <div style={{ ...subtle, textAlign: 'center', marginTop: 16 }}>
          <Link to={isFirstTime ? '/my-trips' : '/trips'} style={{ color: 'var(--primary-d)', fontWeight: 800 }}>
            {isFirstTime ? 'Your trips' : 'Back without saving'}
          </Link>
        </div>
      </div>
    </div>
  )
}
