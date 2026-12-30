import { useState } from 'react'
import type { Stop, StopState } from '../../data/types'
import { useSaveStop, useTripSnapshot } from '../../hooks/queries'
import { formOf, readStop, type StopForm } from '../../lib/stopForm'
import { SheetShell } from '../sheets/SheetShell'
import { FIELD_LABEL, PRIMARY_BUTTON, SHEET_SUBTITLE, SHEET_TITLE, TEXT_INPUT } from '../sheets/sheetStyles'
import { ErrorNote } from '../ui/ErrorNote'
import { MUTED_TEXT } from '../ui/a11y'
import focus from '../ui/focus.module.css'

const STATES: { value: StopState; label: string }[] = [
  { value: 'up', label: 'Upcoming' },
  { value: 'current', label: 'Now' },
  { value: 'done', label: 'Visited' },
]

const HINT = { fontSize: 11.5, fontWeight: 600, color: MUTED_TEXT, lineHeight: 1.4, marginTop: -10, marginBottom: 18 } as const

interface StopEditorSheetProps {
  tripId: string
  stop: Stop
  isNew: boolean
  onClose: () => void
}

/** Adds a stop, or changes one. */
export function StopEditorSheet({ tripId, stop, isNew, onClose }: StopEditorSheetProps) {
  const save = useSaveStop()
  const [form, setForm] = useState(() => formOf(stop))
  const [mistake, setMistake] = useState<string | null>(null)
  const title = isNew ? 'Add destination' : 'Edit destination'

  const change = (patch: Partial<StopForm>) => {
    setForm({ ...form, ...patch })
    setMistake(null)
  }
  const handleSave = () => {
    const typed = readStop(stop.id, form)
    if (typeof typed === 'string') return setMistake(typed)
    save.mutate({ tripId, seen: isNew ? null : stop, stop: typed }, { onSuccess: onClose })
  }

  return (
    <SheetShell
      onClose={onClose}
      isBusy={save.isPending}
      ariaLabel={title}
      footer={
        <>
          <ErrorNote error={mistake ?? save.error} />
          <button type="button" onClick={handleSave} disabled={save.isPending} className={`pressable ${focus.ringOnDark}`} style={{ ...PRIMARY_BUTTON, opacity: save.isPending ? 0.7 : 1 }}>
            {save.isPending ? 'Saving…' : isNew ? 'Add destination' : 'Save changes'}
          </button>
        </>
      }
    >
      <div style={SHEET_TITLE}>{title}</div>
      <div style={SHEET_SUBTITLE}>Everyone on the trip sees it on the route</div>

      <TextField label="Destination name" value={form.name} onChange={(name) => change({ name })} placeholder="e.g. Munnar" />
      <TextField label="When" value={form.dates} onChange={(dates) => change({ dates })} placeholder="e.g. Jun 18 to 20" />
      <TextField label="Nights" value={form.nights} onChange={(nights) => change({ nights })} placeholder="e.g. 2" inputMode="numeric" />
      <StateField stop={stop} value={form.state} onChange={(state) => change({ state })} />

      <div style={FIELD_LABEL}>Note</div>
      <textarea
        value={form.note}
        onChange={(e) => change({ note: e.target.value })}
        placeholder="What's the plan here?"
        aria-label="Note"
        rows={2}
        className={focus.ring}
        style={{ ...TEXT_INPUT, marginBottom: 18, resize: 'vertical', fontFamily: "'Plus Jakarta Sans',sans-serif" }}
      />

      <TextField label="Map position" value={form.position} onChange={(position) => change({ position })} placeholder="e.g. 8.7379, 76.7163" />
      <div style={HINT}>Puts the stop on the map and brings its weather. In Google Maps, press and hold the place, then copy the two numbers.</div>

      <WeatherFields form={form} onChange={change} />
    </SheetShell>
  )
}

interface TextFieldProps {
  label: string
  value: string
  onChange: (text: string) => void
  placeholder: string
  inputMode?: 'numeric'
}

function TextField({ label, value, onChange, placeholder, inputMode }: TextFieldProps) {
  return (
    <>
      <div style={FIELD_LABEL}>{label}</div>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        inputMode={inputMode}
        aria-label={label}
        className={focus.ring}
        style={{ ...TEXT_INPUT, marginBottom: 18 }}
      />
    </>
  )
}

function StateField({ stop, value, onChange }: { stop: Stop; value: StopState; onChange: (state: StopState) => void }) {
  const { data } = useTripSnapshot()
  const isArriving = value === 'current' && stop.state !== 'current'
  const others = isArriving && data ? data.stops.filter((s) => s.state === 'current' && s.id !== stop.id) : []

  return (
    <>
      <div style={FIELD_LABEL} id="stop-state">Status</div>
      <div role="group" aria-labelledby="stop-state" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
        {STATES.map((option) => {
          const active = value === option.value
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => onChange(option.value)}
              aria-pressed={active}
              className={`pressable ${focus.ring}`}
              style={{ border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 13, padding: '9px 16px', borderRadius: 16, transition: 'all .18s', background: active ? 'var(--primary)' : 'var(--tint)', color: active ? '#fff' : 'var(--ink)' }}
            >
              {option.label}
            </button>
          )
        })}
      </div>
      {others.length > 0 && <div style={HINT}>Takes over “Now” from {others.map((s) => s.name).join(' and ')}.</div>}
    </>
  )
}

function WeatherFields({ form, onChange }: { form: StopForm; onChange: (patch: Partial<StopForm>) => void }) {
  return (
    <>
      <div style={FIELD_LABEL}>Weather by hand</div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
        <input value={form.icon} onChange={(e) => onChange({ icon: e.target.value })} placeholder="☀️" aria-label="Weather icon" className={focus.ring} style={{ ...TEXT_INPUT, width: 70, textAlign: 'center' }} />
        <input value={form.temp} onChange={(e) => onChange({ temp: e.target.value })} placeholder="29°" aria-label="Temperature" className={focus.ring} style={{ ...TEXT_INPUT, flex: 1 }} />
        <input value={form.cond} onChange={(e) => onChange({ cond: e.target.value })} placeholder="Sunny" aria-label="Condition" className={focus.ring} style={{ ...TEXT_INPUT, flex: 1 }} />
      </div>
      <div style={HINT}>Shown only when there is no live weather for this stop.</div>
    </>
  )
}
