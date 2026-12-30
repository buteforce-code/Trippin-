import { useNavigate } from 'react-router-dom'
import { useMembers, useRemoveMember, useSetMemberRole, useTripSnapshot } from '../../hooks/queries'
import { useTrip } from '../../providers/TripProvider'
import { useAuth } from '../../providers/AuthProvider'
import { LoadError } from '../ui/LoadError'
import { MUTED_TEXT } from '../ui/a11y'
import { MemberRosterRow } from './MemberRosterRow'

interface MemberRosterProps {
  tripId: string
}

/**
 * Crew roster for the current trip. Read-only for members/assistants; the
 * Route Head additionally gets promote/demote controls per row (gated below).
 */
export function MemberRoster({ tripId }: MemberRosterProps) {
  const navigate = useNavigate()
  const { isRouteHead } = useTrip()
  const { session } = useAuth()
  const myUserId = session?.user.id ?? null
  const { data: roster, error, refetch } = useMembers(tripId)
  const { data: snapshot } = useTripSnapshot()
  const setRole = useSetMemberRole(tripId)
  const removeMember = useRemoveMember(tripId)

  if (!roster) {
    if (error) return <LoadError title="Couldn’t load the crew" error={error} onRetry={() => void refetch()} />
    return <div style={{ fontSize: 13, color: MUTED_TEXT, fontWeight: 600, padding: '8px 2px' }}>Loading crew…</div>
  }

  // Guard: don't surface a demote action on the last Route Head — a trip must
  // always keep an owner.
  const routeHeadCount = roster.filter((m) => m.role === 'route_head').length

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {roster.length === 0 ? (
        <div style={{ fontSize: 13, color: MUTED_TEXT, fontWeight: 600, padding: '8px 2px' }}>No crew yet.</div>
      ) : (
        roster.map((m) => (
          <MemberRosterRow
            key={m.id}
            member={m}
            paid={snapshot ? (snapshot.members.find((s) => s.id === m.id)?.paid ?? 0) : null}
            isSelf={myUserId != null && m.userId === myUserId}
            canManage={isRouteHead}
            isLastRouteHead={routeHeadCount <= 1}
            isBusy={setRole.isPending || removeMember.isPending}
            error={[setRole, removeMember].find((change) => change.variables?.memberId === m.id)?.error}
            onSetRole={(role) => {
              removeMember.reset()
              setRole.mutate({ memberId: m.id, role })
            }}
            onRemove={() => {
              setRole.reset()
              removeMember.mutate({ memberId: m.id })
            }}
            onEditSelf={() => navigate('/onboarding')}
          />
        ))
      )}
    </div>
  )
}
