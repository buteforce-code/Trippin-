import { useState, type CSSProperties } from 'react'
import { useUI } from '../../providers/UIProvider'
import { fmt } from '../../lib/money'
import { Avatar } from '../ui/Avatar'
import { ErrorNote } from '../ui/ErrorNote'
import { MUTED_TEXT } from '../ui/a11y'
import focus from '../ui/focus.module.css'
import type { MemberDetail, MemberRole } from '../../data/types'
import { RoleBadge } from './RoleBadge'
import { ROLE_ORDER } from './roleBadgeStyles'

interface MemberRosterRowProps {
  member: MemberDetail
  /** What they have paid into the pool, or null while that is unknown. Only someone who has paid nothing can be removed. */
  paid: number | null
  /** Marks the signed-in user's own row (no self role controls). */
  isSelf: boolean
  /** Whether the viewer may change roles and remove people (Route Head only). */
  canManage: boolean
  /** Blocks demoting or removing the final Route Head off the trip. */
  isLastRouteHead: boolean
  /** Disable controls while a change is in flight. */
  isBusy: boolean
  /** Why the last change to this person failed. */
  error: unknown
  onSetRole: (role: MemberRole) => void
  onRemove: () => void
  /** Changes the viewer's own name. */
  onEditSelf: () => void
}

interface RoleAction {
  label: string
  role: MemberRole
  /** Promote actions use the filled accent; demote uses a quiet outline. */
  variant: 'up' | 'down'
}

const LABEL: Record<MemberRole, string> = {
  route_head: 'Route Head',
  assistant: 'Assistant',
  member: 'Member',
}

const PILL: CSSProperties = { border: 'none', cursor: 'pointer', fontWeight: 800, fontSize: 11.5, padding: '9px 13px', borderRadius: 12, whiteSpace: 'nowrap', color: '#fff' }
const QUIET_PILL: CSSProperties = { ...PILL, border: '1.5px solid #e3efec', background: 'var(--bg)', color: MUTED_TEXT }

/** Build the promote/demote buttons available for a member's current role. */
function roleActions(role: MemberRole, isLastRouteHead: boolean): RoleAction[] {
  const idx = ROLE_ORDER.indexOf(role)
  const actions: RoleAction[] = []

  const higher = ROLE_ORDER[idx + 1]
  if (higher) actions.push({ label: `Make ${LABEL[higher]}`, role: higher, variant: 'up' })

  const lower = ROLE_ORDER[idx - 1]
  // Never let the UI demote the last route head — the trip needs an owner.
  if (lower && !(role === 'route_head' && isLastRouteHead)) {
    actions.push({ label: `Make ${LABEL[lower]}`, role: lower, variant: 'down' })
  }

  return actions
}

export function MemberRosterRow({ member, paid, isSelf, canManage, isLastRouteHead, isBusy, error, onSetRole, onRemove, onEditSelf }: MemberRosterRowProps) {
  const displayName = member.nickname || member.name
  const actions = canManage && !isSelf ? roleActions(member.role, isLastRouteHead) : []
  const [isConfirming, setConfirming] = useState(false)

  // Never offer removal for self or for the trip's sole Route Head — a trip must
  // always keep an owner, and self-removal would orphan the caller's view.
  const canRemove = canManage && !isSelf && !(member.role === 'route_head' && isLastRouteHead)

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        background: '#fff',
        borderRadius: 'var(--radius-md)',
        padding: '12px 14px',
        boxShadow: '0 4px 12px rgba(11,77,74,.05)',
      }}
    >
      <Avatar initials={member.initials} color={member.color} size={38} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span style={{ fontSize: 14.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{displayName}</span>
          {isSelf && <span style={{ fontSize: 11, color: 'var(--primary-d)', fontWeight: 800, flex: 'none' }}>You</span>}
        </div>
        {member.fullName && member.fullName !== displayName && (
          <div style={{ fontSize: 11.5, color: MUTED_TEXT, fontWeight: 600, marginTop: 3 }}>{member.fullName}</div>
        )}
        {isSelf && (
          <button type="button" onClick={onEditSelf} className={`pressable ${focus.ring}`} style={{ ...QUIET_PILL, marginTop: 8 }}>
            Edit my name
          </button>
        )}
        {actions.length > 0 && !isConfirming && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            {actions.map((a) => (
              <button
                key={a.role}
                type="button"
                disabled={isBusy}
                onClick={() => onSetRole(a.role)}
                className={`pressable ${focus.ring}`}
                style={{ ...(a.variant === 'up' ? { ...PILL, background: 'var(--accent)' } : QUIET_PILL), opacity: isBusy ? 0.55 : 1 }}
              >
                {a.label}
              </button>
            ))}
          </div>
        )}
        {canRemove && isConfirming && (
          <RemoveConfirm name={displayName} memberId={member.id} paid={paid} isBusy={isBusy} onRemove={onRemove} onCancel={() => setConfirming(false)} />
        )}
        <ErrorNote error={error} />
      </div>
      {canRemove && !isConfirming ? (
        <button
          type="button"
          disabled={isBusy}
          onClick={() => setConfirming(true)}
          className={`pressable ${focus.ring}`}
          aria-label={`Remove ${displayName}`}
          style={{
            flex: 'none',
            width: 38,
            height: 38,
            borderRadius: 12,
            border: '1.5px solid #f3d4d5',
            background: '#fff',
            color: '#c9402a',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 0,
            opacity: isBusy ? 0.55 : 1,
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
            <path d="M10 11v6M14 11v6" />
          </svg>
        </button>
      ) : (
        !isConfirming && <RoleBadge role={member.role} />
      )}
    </div>
  )
}

interface RemoveConfirmProps {
  name: string
  memberId: string
  paid: number | null
  isBusy: boolean
  onRemove: () => void
  onCancel: () => void
}

/** Taking someone off the trip would take their payments along, so those have to be dealt with first. */
function RemoveConfirm({ name, memberId, paid, isBusy, onRemove, onCancel }: RemoveConfirmProps) {
  const { openPaymentsSheet } = useUI()
  const hasPaid = paid !== null && paid > 0
  const question =
    paid === null
      ? `${name} can’t be removed until their payments have loaded.`
      : hasPaid
        ? `${name} has ${fmt(paid)} in the pool. Remove their payments first.`
        : `Remove ${name} from this trip?`

  return (
    <div style={{ marginTop: 6 }}>
      <div role="status" style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.4, marginBottom: 8 }}>
        {question}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {hasPaid && (
          <button type="button" onClick={() => openPaymentsSheet(memberId)} className={`pressable ${focus.ring}`} style={{ ...PILL, background: 'var(--primary-d)' }}>
            See payments
          </button>
        )}
        {paid === 0 && (
          <button type="button" disabled={isBusy} onClick={onRemove} className={`pressable ${focus.ring}`} style={{ ...PILL, background: '#c9402a', opacity: isBusy ? 0.55 : 1 }}>
            {isBusy ? 'Removing…' : 'Yes, remove'}
          </button>
        )}
        <button type="button" disabled={isBusy} onClick={onCancel} className={`pressable ${focus.ring}`} style={QUIET_PILL}>
          Cancel
        </button>
      </div>
    </div>
  )
}
