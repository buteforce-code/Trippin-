import { useState, type CSSProperties } from 'react'
import { useCreateInvite, useSetInviteActive, useTripInvites } from '../../hooks/queries'
import { shortDateLabel } from '../../lib/time'
import type { TripInvite } from '../../data/types'
import { FIELD_LABEL, PRIMARY_BUTTON } from '../sheets/sheetStyles'
import { ErrorNote } from '../ui/ErrorNote'
import { LoadError } from '../ui/LoadError'
import { MUTED_TEXT } from '../ui/a11y'
import focus from '../ui/focus.module.css'
import { RoleBadge } from '../members/RoleBadge'
import { InviteShare } from './InviteShare'
import { inviteStatus, inviteUsesLabel, type InviteStatus } from './inviteLink'

interface InvitePanelProps {
  tripId: string
  /** Current trip name, woven into the share message when present. */
  tripName?: string
}

const STATUS_LABEL: Record<InviteStatus, string> = { open: 'Open', off: 'Turned off', expired: 'Expired', used: 'Used up' }
const SMALL_BUTTON: CSSProperties = { border: 'none', cursor: 'pointer', fontWeight: 800, fontSize: 12, padding: '10px 12px', borderRadius: 12, background: 'var(--bg)', color: 'var(--ink)' }

/**
 * Route-Head-only invite tool: makes a link that lets people join as members, and
 * lists every link so far. An open one can be shared again or turned off.
 */
export function InvitePanel({ tripId, tripName }: InvitePanelProps) {
  const { data: invites, error, refetch } = useTripInvites(tripId)
  const createInvite = useCreateInvite(tripId)
  const setActive = useSetInviteActive(tripId)
  const [sharedId, setSharedId] = useState<string | null>(null)
  const [nextId, setNextId] = useState(() => crypto.randomUUID())

  const onCreate = () => {
    createInvite.mutate(
      { id: nextId, role: 'member' },
      {
        onSuccess: (invite) => {
          setSharedId(invite.id)
          setNextId(crypto.randomUUID())
        },
      },
    )
  }

  const row = (invite: TripInvite) => {
    const status = inviteStatus(invite)
    const isOpen = status === 'open'
    const isShared = isOpen && sharedId === invite.id
    return (
      <li key={invite.id} style={{ background: '#fff', borderRadius: 'var(--radius-md)', padding: '11px 14px', boxShadow: '0 4px 12px rgba(11,77,74,.05)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 800, color: isOpen ? 'var(--ink)' : MUTED_TEXT }}>
              {STATUS_LABEL[status]} <RoleBadge role={invite.role} />
            </div>
            <div style={{ fontSize: 11.5, color: MUTED_TEXT, fontWeight: 600, marginTop: 3 }}>
              Made {shortDateLabel(new Date(invite.createdAt))} · {inviteUsesLabel(invite)}
            </div>
          </div>
          {isOpen && !isShared && (
            <button type="button" onClick={() => setSharedId(invite.id)} className={`pressable ${focus.ring}`} style={SMALL_BUTTON}>
              Share
            </button>
          )}
          {(isOpen || status === 'off') && (
            <button
              type="button"
              onClick={() => setActive.mutate({ id: invite.id, active: !invite.active })}
              disabled={setActive.isPending}
              className={`pressable ${focus.ring}`}
              style={{ ...SMALL_BUTTON, color: isOpen ? '#c9402a' : 'var(--ink)' }}
            >
              {isOpen ? 'Turn off' : 'Turn on'}
            </button>
          )}
        </div>
        {isShared && <InviteShare token={invite.token} tripName={tripName} />}
        <ErrorNote error={setActive.variables?.id === invite.id ? setActive.error : null} />
      </li>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <button
        type="button"
        onClick={onCreate}
        disabled={createInvite.isPending}
        className={`pressable ${focus.ringOnDark}`}
        style={{ ...PRIMARY_BUTTON, fontSize: 14, padding: 13, borderRadius: 16, opacity: createInvite.isPending ? 0.65 : 1 }}
      >
        {createInvite.isPending ? 'Creating invite…' : '＋ New invite link'}
      </button>
      <ErrorNote error={createInvite.error} />

      {!invites && error && <LoadError title="Couldn’t load the invite links" error={error} onRetry={() => void refetch()} />}
      {invites && invites.length > 0 && (
        <div>
          <div style={{ ...FIELD_LABEL, marginBottom: 6 }}>Invite links</div>
          <div style={{ fontSize: 12, fontWeight: 600, color: MUTED_TEXT, lineHeight: 1.45, marginBottom: 10 }}>
            Anyone who has an open link can join this trip.
          </div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>{invites.map(row)}</ul>
        </div>
      )}
    </div>
  )
}
