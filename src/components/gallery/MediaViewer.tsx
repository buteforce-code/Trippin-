import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import type { MediaItem, MediaViewSource } from '../../data/types'
import { useViewSource } from '../../hooks/queries'
import { errorMessage } from '../../lib/errors'
import { useTheme } from '../../providers/ThemeProvider'
import focus from '../ui/focus.module.css'

interface MediaViewerProps {
  item: MediaItem
  /** Thumbnail URL used as the video poster so it's clearly a playable video. */
  poster?: string | null
  onClose: () => void
}

const FILL: CSSProperties = { maxWidth: '100%', maxHeight: '100%', borderRadius: 10 }
const NOTE: CSSProperties = { color: '#fff', textAlign: 'center', fontFamily: "'Baloo 2',sans-serif", fontWeight: 700, fontSize: 14, padding: 24 }
const NOTE_ACTION: CSSProperties = { display: 'inline-block', marginTop: 14, border: 'none', cursor: 'pointer', color: '#fff', background: 'var(--primary-d)', borderRadius: 12, padding: '12px 18px', fontSize: 13.5, fontWeight: 800, fontFamily: "'Baloo 2',sans-serif", textDecoration: 'none' }

/** The photo or video itself, or a way to open it elsewhere when this browser can't show it (iPhone HEIC, some 4K video). */
function Original({ item, source, poster }: { item: MediaItem; source: MediaViewSource; poster?: string | null }) {
  const [isUnreadable, setUnreadable] = useState(false)

  if (isUnreadable) {
    return (
      <div style={NOTE}>
        <div>This browser can’t show this {item.isVideo ? 'video' : 'photo'}.</div>
        <a href={source.url} target="_blank" rel="noopener noreferrer" className={focus.ringOnDark} style={NOTE_ACTION}>
          Open the original
        </a>
      </div>
    )
  }
  if (source.kind === 'iframe') {
    return <iframe src={source.url} title="Video" allow="autoplay; fullscreen" allowFullScreen style={{ width: '100%', height: '100%', border: 'none', borderRadius: 10, background: '#000' }} />
  }
  if (source.kind === 'video') {
    return <video src={source.url} poster={poster ?? undefined} controls playsInline preload="metadata" onError={() => setUnreadable(true)} style={{ ...FILL, background: '#000' }} />
  }
  return <img src={source.url} alt={`Added by ${item.uploaderName ?? 'someone on the trip'}`} onError={() => setUnreadable(true)} style={{ ...FILL, objectFit: 'contain' }} />
}

/**
 * Full-screen inline viewer. Plays/shows the original where it lives — no
 * download. Supabase images/videos use a signed URL; large Drive videos embed
 * Drive's streaming player (iframe), Drive images use the lh3 content host.
 * Portaled to <body> so it sits above the app shell + bottom nav.
 */
export function MediaViewer({ item, poster, onClose }: MediaViewerProps) {
  const { data: source, error, refetch } = useViewSource(item)
  const { theme } = useTheme()
  const closeButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const opener = document.activeElement
    closeButton.current?.focus({ preventScroll: true })
    return () => {
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true })
    }
  }, [])

  // Close on Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Media viewer"
      data-theme={theme} // the colours are set on the frame, which this sits outside of
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        left: '50%',
        right: 'auto',
        transform: 'translateX(-50%)',
        width: 'min(100%, var(--frame-max))',
        zIndex: 1100,
        background: 'rgba(0,0,0,.94)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '54px 10px',
        animation: 'kfade .2s ease',
      }}
    >
      <button
        ref={closeButton}
        type="button"
        onClick={onClose}
        aria-label="Close viewer"
        className={`pressable ${focus.ringOnDark}`}
        style={{
          position: 'absolute',
          top: 'calc(env(safe-area-inset-top, 0px) + 12px)',
          right: 14,
          width: 40,
          height: 40,
          borderRadius: '50%',
          border: 'none',
          cursor: 'pointer',
          background: 'rgba(255,255,255,.16)',
          color: '#fff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 0,
          backdropFilter: 'blur(6px)',
          zIndex: 2,
        }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>

      {/* Taps on the photo or a button in here should not close the viewer. */}
      <div onClick={(e) => e.stopPropagation()} style={{ maxWidth: '100%', width: source?.kind === 'iframe' ? '100%' : undefined, height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {source ? (
          <Original item={item} source={source} poster={poster} />
        ) : error ? (
          <div role="alert" style={NOTE}>
            <div>{errorMessage(error)}</div>
            <button type="button" onClick={() => void refetch()} className={`pressable ${focus.ringOnDark}`} style={NOTE_ACTION}>
              Try again
            </button>
          </div>
        ) : (
          <span
            role="status"
            aria-label="Loading"
            style={{ width: 38, height: 38, borderRadius: '50%', border: '3px solid rgba(255,255,255,.3)', borderTopColor: '#fff', display: 'inline-block', animation: 'kspin 1s linear infinite' }}
          />
        )}
      </div>
    </div>,
    document.body,
  )
}
