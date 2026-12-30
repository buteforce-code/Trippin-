import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useInviteInfo, useJoinTrip } from '../hooks/queries'
import { useTrip } from '../providers/TripProvider'
import { inviteToken } from '../components/invites/inviteLink'
import { ROLE_BADGE } from '../components/members/roleBadgeStyles'
import { card, heading, input, label, primaryBtn, screenWrap, subtle } from '../components/onboarding/formStyles'
import { ErrorNote } from '../components/ui/ErrorNote'
import { LoadError } from '../components/ui/LoadError'
import focus from '../components/ui/focus.module.css'
import { forgetInvite } from '../lib/pendingInvite'

const LINK = { color: 'var(--primary-d)', fontWeight: 800 } as const

/**
 * Join-via-invite screen. A link (`/join/:token`) is looked up straight away. Without one,
 * or when it has stopped working, it asks for the invite to be pasted.
 */
export function JoinTripScreen() {
  const { token: pathToken } = useParams<{ token: string }>()
  const [searchParams] = useSearchParams()
  const linkToken = pathToken ?? searchParams.get('token')
  const navigate = useNavigate()
  const { trips, setCurrentTripId } = useTrip()
  const joinTrip = useJoinTrip()

  const [pasted, setPasted] = useState('')
  const [nickname, setNickname] = useState('')
  const [fullName, setFullName] = useState('')
  useEffect(forgetInvite, [])

  const token = pasted.trim() ? inviteToken(pasted) : linkToken
  const { data: invite, isSuccess, isLoading, error, refetch } = useInviteInfo(token)
  const joined = trips.find((t) => t.id === invite?.tripId)
  const isOpen = Boolean(invite?.valid)
  const isRefused = isSuccess && !isOpen

  const openTrip = (tripId: string) => {
    setCurrentTripId(tripId)
    navigate('/home', { replace: true })
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!token) return
    joinTrip.mutate(
      { token, fullName: fullName.trim() || undefined, nickname: nickname.trim() || undefined },
      { onSuccess: openTrip },
    )
  }

  return (
    <div className="app-bg" data-theme="lagoon" style={{ alignItems: 'center' }}>
      <div style={screenWrap}>
        <div style={{ marginBottom: 18 }}>
          <div style={heading}>Join a trip ✈️</div>
          <div role="status" style={subtle}>
            {joined ? (
              <>You’re already in <b style={{ color: 'var(--ink)' }}>{joined.name}</b>.</>
            ) : invite && isOpen ? (
              <>
                You’re joining <b style={{ color: 'var(--ink)' }}>{invite.tripName}</b> as{' '}
                <b style={{ color: 'var(--primary-d)' }}>{ROLE_BADGE[invite.inviteRole].label}</b>.
              </>
            ) : isLoading ? (
              'Checking your invite…'
            ) : isRefused ? (
              'This invite doesn’t work any more. Ask your Route Head for a new one and paste it here.'
            ) : (
              'Paste the invite your Route Head shared with you.'
            )}
          </div>
        </div>

        {joined ? (
          <div style={card}>
            <button type="button" onClick={() => openTrip(joined.id)} className={`pressable ${focus.ringOnDark}`} style={{ ...primaryBtn, marginTop: 0 }}>
              Open {joined.name}
            </button>
          </div>
        ) : error ? (
          <LoadError title="Couldn’t check this invite" error={error} onRetry={() => void refetch()} />
        ) : (
          <form onSubmit={onSubmit} style={card}>
            {(!linkToken || pasted || isRefused) && (
              <div style={{ marginBottom: 16 }}>
                <label htmlFor="join-invite" style={label}>Invite link or code</label>
                <input
                  id="join-invite"
                  value={pasted}
                  onChange={(e) => setPasted(e.target.value)}
                  placeholder="Paste the message, link or code"
                  autoComplete="off"
                  autoCapitalize="none"
                  className={focus.ring}
                  style={input}
                />
                {pasted.trim() && !token && <div style={subtle}>There is no complete invite in this text. Copy the whole message and paste it again.</div>}
              </div>
            )}

            <label htmlFor="join-nickname" style={label}>Your nickname (shown to the crew)</label>
            <input
              id="join-nickname"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="e.g. Meera"
              className={focus.ring}
              style={input}
            />

            <div style={{ marginTop: 16 }}>
              <label htmlFor="join-fullname" style={label}>Full name (optional)</label>
              <input
                id="join-fullname"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Meera Pillai"
                className={focus.ring}
                style={input}
              />
            </div>

            <ErrorNote error={joinTrip.error} />

            <button
              type="submit"
              disabled={joinTrip.isPending || !isOpen}
              className={`pressable ${focus.ringOnDark}`}
              style={{ ...primaryBtn, opacity: joinTrip.isPending || !isOpen ? 0.6 : 1 }}
            >
              {joinTrip.isPending ? 'Joining…' : 'Join trip'}
            </button>
          </form>
        )}

        <div style={{ ...subtle, textAlign: 'center', marginTop: 16 }}>
          No invite? <Link to="/create-trip" style={LINK}>Start your own trip</Link>
          {' · '}
          <Link to="/my-trips" style={LINK}>Your trips</Link>
        </div>
      </div>
    </div>
  )
}
