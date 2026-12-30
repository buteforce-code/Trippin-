import { useState, type CSSProperties } from 'react'
import { useMutation } from '@tanstack/react-query'
import type { MediaItem } from '../../data/types'
import { useThumbUrl } from '../../hooks/queries'
import { saveOriginal } from '../../lib/download'
import { useTrip } from '../../providers/TripProvider'
import { SheetShell } from '../sheets/SheetShell'
import { DANGER_BUTTON, KEEP_BUTTON, SHEET_TITLE } from '../sheets/sheetStyles'
import { ErrorNote } from '../ui/ErrorNote'
import focus from '../ui/focus.module.css'
import { DeleteMediaSheet } from './DeleteMediaSheet'
import { MediaViewer } from './MediaViewer'

interface MediaTileProps {
  item: MediaItem
}

const OVERLAY = 'radial-gradient(120% 80% at 70% 10%, rgba(255,255,255,.35), transparent 60%)'
const BADGE: CSSProperties = { fontSize: 9, fontWeight: 800, padding: '3px 7px', borderRadius: 10, color: '#fff' }
const ROUND_BUTTON: CSSProperties = { width: 32, height: 32, borderRadius: '50%', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, flex: 'none' }

/** One photo or video in the gallery grid. Tapping it opens it full screen. */
export function MediaTile({ item }: MediaTileProps) {
  const { currentTripId, isRouteHead } = useTrip()
  const { data: thumbUrl } = useThumbUrl(item)
  const download = useMutation({ mutationFn: () => saveOriginal(item) })
  const [isOpen, setOpen] = useState(false)
  const [isDeleting, setDeleting] = useState(false)
  /** A link that did not load, expired for instance. The tile shows its colours until there is a new one. */
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null)

  const kind = item.isVideo ? 'video' : 'photo'
  // Tile byline: who added the photo (falls back to its place/"Trip" for old rows).
  const byline = item.uploaderName ?? item.place

  return (
    <div style={{ position: 'relative', borderRadius: 18, overflow: 'hidden', aspectRatio: item.ratio, background: `linear-gradient(150deg, ${item.c1}, ${item.c2})`, boxShadow: '0 6px 16px rgba(11,77,74,.1)' }}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Open ${byline}'s ${kind}`}
        className={focus.ringInside}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 'none', padding: 0, background: 'transparent', cursor: 'pointer' }}
      >
        {thumbUrl && thumbUrl !== brokenUrl ? (
          <img
            src={thumbUrl}
            alt=""
            loading="lazy"
            onError={() => setBrokenUrl(thumbUrl)}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          <span style={{ position: 'absolute', inset: 0, background: OVERLAY }} aria-hidden="true" />
        )}
      </button>

      <div style={{ position: 'absolute', top: 9, left: 9, display: 'flex', gap: 5, pointerEvents: 'none' }}>
        <span style={{ ...BADGE, background: 'rgba(0,0,0,.42)', backdropFilter: 'blur(4px)' }}>{item.quality}</span>
        <span style={{ ...BADGE, background: item.device === 'iPhone' ? 'rgba(20,20,30,.55)' : 'rgba(60,150,90,.7)' }}>{item.device}</span>
      </div>

      {(isRouteHead || item.isMine) && (
        <button
          type="button"
          onClick={() => setDeleting(true)}
          aria-label={`Delete ${byline}'s ${kind}`}
          className={`pressable ${focus.ringOnDark}`}
          style={{ ...ROUND_BUTTON, position: 'absolute', top: 6, right: 6, background: 'rgba(0,0,0,.5)', backdropFilter: 'blur(4px)' }}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" />
          </svg>
        </button>
      )}

      {item.isVideo && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }} aria-hidden="true">
          <div style={{ width: 42, height: 42, borderRadius: '50%', background: 'rgba(255,255,255,.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 12px rgba(0,0,0,.2)', animation: 'kfloat 3.5s ease-in-out infinite' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="var(--ink)">
              <path d="M8 5v14l11-7z" />
            </svg>
          </div>
        </div>
      )}

      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: '18px 8px 7px 11px', background: 'linear-gradient(transparent,rgba(0,0,0,.5))', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 6, pointerEvents: 'none' }}>
        <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1, paddingBottom: 2 }}>
          <span style={{ fontSize: 11.5, fontWeight: 800, color: '#fff', fontFamily: "'Baloo 2',sans-serif", whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {byline}
          </span>
          {item.locationTag && (
            <span style={{ fontSize: 9.5, fontWeight: 700, color: 'rgba(255,255,255,.85)', display: 'flex', alignItems: 'center', gap: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }} aria-hidden="true">
                <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
                <circle cx="12" cy="10" r="2.4" />
              </svg>
              {item.locationTag}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => download.mutate()}
          disabled={download.isPending}
          aria-label={`Download ${byline}'s ${kind}`}
          className={focus.ringOnDark}
          style={{ ...ROUND_BUTTON, background: 'rgba(255,255,255,.92)', pointerEvents: 'auto', opacity: download.isPending ? 0.6 : 1 }}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--ink)" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <path d="M12 4v12M7 11l5 5 5-5" />
            <path d="M5 20h14" />
          </svg>
        </button>
      </div>

      {isDeleting && currentTripId && <DeleteMediaSheet item={item} tripId={currentTripId} onClose={() => setDeleting(false)} />}
      {download.isError && (
        <SheetShell onClose={download.reset} ariaLabel="Download failed">
          <div style={SHEET_TITLE}>Couldn’t download this {kind}</div>
          <ErrorNote error={download.error} />
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" onClick={download.reset} className={`pressable ${focus.ring}`} style={KEEP_BUTTON}>
              Close
            </button>
            <button type="button" onClick={() => download.mutate()} className={`pressable ${focus.ring}`} style={{ ...DANGER_BUTTON, background: 'var(--primary-d)' }}>
              Try again
            </button>
          </div>
        </SheetShell>
      )}
      {isOpen && <MediaViewer item={item} poster={thumbUrl} onClose={() => setOpen(false)} />}
    </div>
  )
}
