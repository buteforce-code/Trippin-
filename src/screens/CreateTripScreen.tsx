import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useCreateTrip } from '../hooks/queries'
import { useTrip } from '../providers/TripProvider'
import { readTrip, type TripForm } from '../lib/tripForm'
import { TripFields } from '../components/trips/TripFields'
import { card, heading, input, label, primaryBtn, screenWrap, subtle } from '../components/onboarding/formStyles'
import { ErrorNote } from '../components/ui/ErrorNote'
import focus from '../components/ui/focus.module.css'

const LINK = { color: 'var(--primary-d)', fontWeight: 800 } as const
const NEW_TRIP: TripForm = { name: '', perHead: '5000', startDate: '', endDate: '' }

/** Starts a trip. Whoever does becomes its Route Head. */
export function CreateTripScreen() {
  const navigate = useNavigate()
  const { setCurrentTripId, trips } = useTrip()
  const createTrip = useCreateTrip()
  const [form, setForm] = useState(NEW_TRIP)
  const [nickname, setNickname] = useState('')
  const [fullName, setFullName] = useState('')
  const [mistake, setMistake] = useState<string | null>(null)

  const change = (patch: Partial<TripForm>) => {
    setForm({ ...form, ...patch })
    setMistake(null)
  }
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    const typed = readTrip(form)
    if (typeof typed === 'string') return setMistake(typed)
    createTrip.mutate(
      { ...typed, nickname: nickname.trim() || undefined, fullName: fullName.trim() || undefined },
      {
        onSuccess: (tripId) => {
          setCurrentTripId(tripId)
          navigate('/home', { replace: true })
        },
      },
    )
  }

  return (
    <div className="app-bg" data-theme="lagoon" style={{ alignItems: 'center' }}>
      <div style={screenWrap}>
        <div style={{ marginBottom: 18, animation: 'krise 600ms cubic-bezier(.16,1,.3,1) both' }}>
          <div style={heading}>Start a trip 🌴</div>
          <div style={subtle}>You'll be the Route Head — invite your crew, track the pool, and keep the gallery.</div>
        </div>

        <form onSubmit={onSubmit} noValidate style={{ ...card, animation: 'krise 600ms cubic-bezier(.16,1,.3,1) 120ms both' }}>
          <TripFields form={form} onChange={change} />
          <div style={subtle}>The fee and the days can be changed later.</div>

          <div style={{ marginTop: 16 }}>
            <label htmlFor="trip-nickname" style={label}>Your nickname (shown to the crew)</label>
            <input id="trip-nickname" value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="e.g. Arjun" className={focus.ring} style={input} />
          </div>
          <div style={{ marginTop: 16 }}>
            <label htmlFor="trip-fullname" style={label}>Full name (optional)</label>
            <input id="trip-fullname" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Arjun Nair" className={focus.ring} style={input} />
          </div>

          <ErrorNote error={mistake ?? createTrip.error} />
          <button type="submit" disabled={createTrip.isPending} className={`pressable ${focus.ringOnDark}`} style={{ ...primaryBtn, opacity: createTrip.isPending ? 0.6 : 1 }}>
            {createTrip.isPending ? 'Creating…' : 'Create trip'}
          </button>
        </form>

        <div style={{ ...subtle, textAlign: 'center', marginTop: 16 }}>
          Have an invite? <Link to="/join" style={LINK}>Join a trip</Link>
          {trips.length > 0 && (
            <>
              {' · '}
              <Link to="/my-trips" style={LINK}>Your trips</Link>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
