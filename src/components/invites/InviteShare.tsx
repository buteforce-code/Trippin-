import { useState, type CSSProperties } from 'react'
import focus from '../ui/focus.module.css'
import { inviteLink, inviteMessage, whatsappShareUrl } from './inviteLink'

interface InviteShareProps {
  token: string
  /** Current trip name, woven into the share message when present. */
  tripName?: string
}

type CopyState = 'idle' | 'copied' | 'error'

const LINK_BOX: CSSProperties = { fontSize: 12, fontWeight: 700, color: 'var(--ink)', background: 'var(--bg)', border: '1.5px solid #e3efec', borderRadius: 12, padding: '10px 12px', wordBreak: 'break-all' }
const ACTION: CSSProperties = { flex: 1, cursor: 'pointer', fontFamily: "'Baloo 2',sans-serif", fontWeight: 800, fontSize: 12.5, padding: '10px 8px', borderRadius: 14, textAlign: 'center', whiteSpace: 'nowrap' }

/** Native share when the browser supports it (mobile PWAs do). */
const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

/** An invite's link, with the ways to pass it on. */
export function InviteShare({ token, tripName }: InviteShareProps) {
  const [copyState, setCopyState] = useState<CopyState>('idle')
  const link = inviteLink(token)
  const message = inviteMessage(link, tripName)

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopyState('copied')
      window.setTimeout(() => setCopyState('idle'), 1800)
    } catch {
      setCopyState('error')
    }
  }

  const onNativeShare = () => {
    // Rejects when someone closes the share sheet, which needs no answer.
    navigator.share({ title: 'Join the trip', text: message, url: link }).catch(() => undefined)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
      <div style={LINK_BOX}>{link}</div>
      <div style={{ display: 'flex', gap: 8 }}>
        <a href={whatsappShareUrl(message)} target="_blank" rel="noopener noreferrer" className={`pressable ${focus.ring}`} style={{ ...ACTION, textDecoration: 'none', border: 'none', background: '#25D366', color: 'var(--ink)' }}>
          WhatsApp
        </a>
        {canNativeShare && (
          <button type="button" onClick={onNativeShare} className={`pressable ${focus.ring}`} style={{ ...ACTION, border: '1.5px solid var(--primary)', background: 'var(--tint)', color: 'var(--primary-d)' }}>
            Share
          </button>
        )}
        <button type="button" onClick={onCopy} className={`pressable ${focus.ring}`} style={{ ...ACTION, border: '1.5px solid #e3efec', background: 'var(--bg)', color: 'var(--ink)' }}>
          {copyState === 'copied' ? 'Copied ✓' : copyState === 'error' ? 'Copy failed' : 'Copy link'}
        </button>
      </div>
    </div>
  )
}
