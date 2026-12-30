import { useMemo, useRef, useState } from 'react'
import { useTripSnapshot } from '../hooks/queries'
import { useUploads } from '../hooks/uploads'
import { useTrip } from '../providers/TripProvider'
import { useCountUp } from '../hooks/useCountUp'
import { MediaTile } from '../components/gallery/MediaTile'
import { CameraCapture } from '../components/gallery/CameraCapture'
import { UploadFailures } from '../components/gallery/UploadFailures'
import { FilterChips, type FilterChip } from '../components/ui/FilterChips'
import { MUTED_TEXT } from '../components/ui/a11y'
import focus from '../components/ui/focus.module.css'

const FILTER_LABEL = { fontSize: 11, fontWeight: 800, letterSpacing: '.4px', textTransform: 'uppercase', color: MUTED_TEXT, margin: '8px 2px -6px' } as const

/** The chosen filter, or everything once its last photo is gone. */
const stillThere = (chips: readonly FilterChip[], key: string): string => (chips.some((chip) => chip.key === key) ? key : 'all')

export function GalleryScreen() {
  const { data } = useTripSnapshot()
  const { currentTripId } = useTrip()
  const { uploads, send, forget } = useUploads()
  const t = useCountUp()
  const [chosenPlace, setPlace] = useState('all')
  const [chosenPerson, setPerson] = useState('all')
  const [cameraOpen, setCameraOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Filter chips are derived from the media itself — locations and uploaders
  // appear automatically as photos are added, so there's nothing hardcoded.
  const placeChips = useMemo<FilterChip[]>(() => {
    const set = new Set<string>()
    for (const m of data?.media ?? []) if (m.locationTag) set.add(m.locationTag)
    return [{ key: 'all', label: 'All places' }, ...[...set].sort().map((p) => ({ key: p, label: p }))]
  }, [data?.media])

  const personChips = useMemo<FilterChip[]>(() => {
    const set = new Set<string>()
    for (const m of data?.media ?? []) if (m.uploaderName) set.add(m.uploaderName)
    return [{ key: 'all', label: 'Everyone' }, ...[...set].sort().map((p) => ({ key: p, label: p }))]
  }, [data?.media])

  if (!data) return null

  const place = stillThere(placeChips, chosenPlace)
  const person = stillThere(personChips, chosenPerson)
  const visibleMedia = data.media.filter(
    (m) => (place === 'all' || m.locationTag === place) && (person === 'all' || m.uploaderName === person),
  )
  const mediaCount = Math.round(data.media.length * t)

  const onTheirWay = uploads.filter((upload) => upload.status === 'pending').length
  const failed = uploads.filter((upload) => upload.status === 'error')

  const onFiles = (input: HTMLInputElement) => {
    send(Array.from(input.files ?? [], (file) => ({ tripId: currentTripId as string, id: crypto.randomUUID(), file })))
    input.value = '' // so that the same photo can be chosen again
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 2px 12px' }}>
        <div style={{ fontSize: 24, fontWeight: 800, fontFamily: "'Baloo 2',sans-serif" }}>Gallery</div>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: MUTED_TEXT }}>{mediaCount} {data.media.length === 1 ? 'item' : 'items'}</div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        hidden
        onChange={(e) => onFiles(e.target)}
      />
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className={`pressable ${focus.ringOnDark}`}
        style={{ width: '100%', textAlign: 'left', position: 'relative', overflow: 'hidden', display: 'flex', alignItems: 'center', gap: 11, border: 'none', cursor: 'pointer', background: 'linear-gradient(135deg,var(--primary),var(--primary-d))', borderRadius: 18, padding: '13px 16px', color: '#fff', boxShadow: '0 12px 26px var(--shadow)' }}
      >
        <div style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: '46%', background: 'linear-gradient(100deg,transparent,rgba(255,255,255,.22),transparent)', animation: 'kshine 4.5s ease-in-out infinite' }} aria-hidden="true" />
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" style={{ position: 'relative', animation: onTheirWay ? 'kspin 1s linear infinite' : 'kfloat 3s ease-in-out infinite' }} aria-hidden="true">
          <path d="M12 16V4M8 8l4-4 4 4" />
          <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
        </svg>
        <div style={{ position: 'relative', flex: 1 }}>
          <div style={{ fontSize: 14, fontWeight: 800, fontFamily: "'Baloo 2',sans-serif" }}>
            {onTheirWay ? `Uploading… ${onTheirWay} to go` : 'Upload to shared bucket'}
          </div>
          <div style={{ fontSize: 11, fontWeight: 600, opacity: 0.92 }}>
            {onTheirWay ? 'Keep the app open. You can look around in the meantime.' : 'Originals kept — iPhone 4K & Android HQ, no compression'}
          </div>
        </div>
      </button>
      <UploadFailures failed={failed} onRetry={() => send(failed)} onDismiss={() => forget(failed.map((upload) => upload.id))} />

      {/* Auto location filter — only shown once at least one place exists. */}
      {placeChips.length > 1 && (
        <>
          <div style={FILTER_LABEL}>Places</div>
          <FilterChips chips={placeChips} active={place} onSelect={setPlace} activeBg="var(--primary)" />
        </>
      )}

      {/* Auto uploader filter — only shown once more than one person has posted. */}
      {personChips.length > 2 && (
        <>
          <div style={FILTER_LABEL}>Added by</div>
          <FilterChips chips={personChips} active={person} onSelect={setPerson} activeBg="var(--accent)" />
        </>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 11, marginTop: 12 }}>
        <button
          type="button"
          onClick={() => setCameraOpen(true)}
          aria-label="Capture an Instant with the camera"
          className={`pressable ${focus.ring}`}
          style={{ position: 'relative', overflow: 'hidden', aspectRatio: '3 / 4', border: 'none', cursor: 'pointer', borderRadius: 18, padding: 0, color: '#fff', background: 'linear-gradient(150deg,var(--primary),var(--accent))', boxShadow: '0 10px 22px var(--shadow)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 9 }}
        >
          <div style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: '46%', background: 'linear-gradient(100deg,transparent,rgba(255,255,255,.22),transparent)', animation: 'kshine 4.5s ease-in-out infinite' }} aria-hidden="true" />
          <div style={{ position: 'relative', width: 52, height: 52, borderRadius: '50%', background: 'rgba(255,255,255,.92)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 6px 14px rgba(0,0,0,.18)', animation: 'kfloat 3s ease-in-out infinite' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--primary-d)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 8a2 2 0 0 1 2-2h1.5l1-1.5h5l1 1.5H18a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
              <circle cx="12" cy="12.5" r="3.2" />
            </svg>
          </div>
          <div style={{ position: 'relative', textAlign: 'center' }}>
            <div style={{ fontSize: 14, fontWeight: 800, fontFamily: "'Baloo 2',sans-serif" }}>Capture</div>
            <div style={{ fontSize: 10.5, fontWeight: 700, opacity: 0.92 }}>Snap an Instant</div>
          </div>
        </button>

        {visibleMedia.map((m) => (
          <MediaTile key={m.id} item={m} />
        ))}
      </div>

      {cameraOpen && <CameraCapture onClose={() => setCameraOpen(false)} />}
    </div>
  )
}
