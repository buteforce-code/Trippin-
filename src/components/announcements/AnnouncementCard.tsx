import { useState, type CSSProperties } from 'react'
import type { Announcement } from '../../data/types'
import { useDeleteAnnouncement, useUpdateAnnouncement } from '../../hooks/queries'
import { formatRelativeTime } from '../../lib/time'
import { DANGER_BUTTON, KEEP_BUTTON, TEXT_INPUT } from '../sheets/sheetStyles'
import { ErrorNote } from '../ui/ErrorNote'
import { MUTED_TEXT } from '../ui/a11y'
import focus from '../ui/focus.module.css'

interface AnnouncementCardProps {
  tripId: string | null
  announcement: Announcement
  /** Its author and the Route Head can change it. Everyone else only reads it. */
  canManage: boolean
}

type Mode = 'view' | 'edit' | 'delete'

const SMALL_BUTTON: CSSProperties = { border: 'none', cursor: 'pointer', fontWeight: 800, fontSize: 12.5, padding: '10px 13px', borderRadius: 12, background: 'var(--bg)', color: 'var(--ink)' }

/** Initials for the small author avatar (first letters of the first two words). */
function authorInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const first = parts[0][0] ?? ''
  const second = parts.length > 1 ? parts[1][0] ?? '' : ''
  return (first + second).toUpperCase()
}

/** A single announcement in the feed. Pinned items get a tinted surface + 📌 marker. */
export function AnnouncementCard({ tripId, announcement, canManage }: AnnouncementCardProps) {
  const { id, authorName, body, pinned, createdAt } = announcement
  const update = useUpdateAnnouncement(tripId)
  const remove = useDeleteAnnouncement(tripId)
  const [mode, setMode] = useState<Mode>('view')
  const [draft, setDraft] = useState(body)
  const isBusy = update.isPending || remove.isPending
  const text = draft.trim()

  const show = (next: Mode) => {
    update.reset()
    remove.reset()
    setDraft(body)
    setMode(next)
  }

  return (
    <article
      style={{
        background: pinned ? 'var(--tint)' : '#fff',
        borderRadius: 'var(--radius-lg)',
        padding: '16px 18px',
        boxShadow: 'var(--card-shadow)',
        border: pinned ? '1.5px solid var(--primary)' : '1.5px solid transparent',
      }}
    >
      {pinned && (
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: 10.5,
            fontWeight: 800,
            letterSpacing: '.4px',
            textTransform: 'uppercase',
            color: 'var(--primary-d)',
            background: '#fff',
            padding: '4px 9px',
            borderRadius: 20,
            marginBottom: 11,
          }}
        >
          <span aria-hidden="true">📌</span> Pinned
        </div>
      )}

      {mode === 'edit' ? (
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label="Edit the announcement"
          rows={4}
          autoFocus
          className={focus.ring}
          style={{ ...TEXT_INPUT, background: '#fff', lineHeight: 1.5, fontFamily: "'Plus Jakarta Sans',sans-serif", resize: 'vertical' }}
        />
      ) : (
        <p
          style={{
            margin: 0,
            fontSize: 14.5,
            fontWeight: 600,
            lineHeight: 1.5,
            color: 'var(--ink)',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
          }}
        >
          {body}
        </p>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginTop: 13 }}>
        <div
          aria-hidden="true"
          style={{
            width: 28,
            height: 28,
            borderRadius: '50%',
            flex: 'none',
            background: 'linear-gradient(135deg,var(--primary),var(--primary-d))',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 11,
            fontWeight: 800,
            fontFamily: "'Baloo 2',sans-serif",
          }}
        >
          {authorInitials(authorName)}
        </div>
        <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--ink)' }}>{authorName}</span>
        <span style={{ fontSize: 11, fontWeight: 600, color: MUTED_TEXT }} aria-hidden="true">
          ·
        </span>
        <span style={{ fontSize: 12, fontWeight: 600, color: MUTED_TEXT }}>
          {formatRelativeTime(createdAt)}
        </span>
      </div>

      <ErrorNote error={update.error ?? remove.error} />

      {canManage && mode === 'view' && (
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button type="button" onClick={() => update.mutate({ id, change: { pinned: !pinned } })} disabled={isBusy} className={`pressable ${focus.ring}`} style={SMALL_BUTTON}>
            {pinned ? 'Unpin' : 'Pin'}
          </button>
          <button type="button" onClick={() => show('edit')} disabled={isBusy} className={`pressable ${focus.ring}`} style={SMALL_BUTTON}>
            Edit
          </button>
          <button type="button" onClick={() => show('delete')} disabled={isBusy} className={`pressable ${focus.ring}`} style={{ ...SMALL_BUTTON, color: '#c9402a' }}>
            Delete
          </button>
        </div>
      )}

      {mode === 'edit' && (
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button type="button" onClick={() => show('view')} disabled={isBusy} className={`pressable ${focus.ring}`} style={KEEP_BUTTON}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => update.mutate({ id, change: { body: text } }, { onSuccess: () => setMode('view') })}
            disabled={!text || isBusy}
            className={`pressable ${focus.ring}`}
            style={{ ...DANGER_BUTTON, background: 'var(--primary-d)', opacity: !text || isBusy ? 0.6 : 1 }}
          >
            {isBusy ? 'Saving…' : 'Save'}
          </button>
        </div>
      )}

      {mode === 'delete' && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 10 }}>Delete this for everyone on the trip?</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => show('view')} disabled={isBusy} className={`pressable ${focus.ring}`} style={KEEP_BUTTON}>
              Keep it
            </button>
            <button type="button" onClick={() => remove.mutate(id)} disabled={isBusy} className={`pressable ${focus.ring}`} style={{ ...DANGER_BUTTON, opacity: isBusy ? 0.6 : 1 }}>
              {isBusy ? 'Deleting…' : 'Delete it'}
            </button>
          </div>
        </div>
      )}
    </article>
  )
}
