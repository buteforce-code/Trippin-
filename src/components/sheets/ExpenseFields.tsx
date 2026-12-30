import { useTripSnapshot } from '../../hooks/queries'
import { CATS, CATEGORY_ORDER } from '../../lib/catalog'
import type { CategoryKey } from '../../data/types'
import { AmountField } from './AmountField'
import { DateField } from './DateField'
import { FIELD_LABEL, TEXT_INPUT } from './sheetStyles'
import { MUTED_TEXT } from '../ui/a11y'
import focus from '../ui/focus.module.css'

/** An expense as typed. `amount` stays text until it is saved. */
export interface ExpenseDraft {
  amount: string
  title: string
  cat: CategoryKey
  payer: string
  spentOn: string
}

interface ExpenseFieldsProps {
  draft: ExpenseDraft
  onChange: (draft: ExpenseDraft) => void
}

const CHIP = { border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 13, padding: '9px 14px', borderRadius: 16, transition: 'all .18s' } as const
const CHIPS = { display: 'flex', gap: 8, flexWrap: 'wrap' } as const

/** The form shared by the Add and Edit expense sheets. */
export function ExpenseFields({ draft, onChange }: ExpenseFieldsProps) {
  const set = (patch: Partial<ExpenseDraft>) => onChange({ ...draft, ...patch })

  return (
    <>
      <AmountField value={draft.amount} onChange={(amount) => set({ amount })} label="Amount in rupees" />

      <div style={FIELD_LABEL}>Category</div>
      <div style={{ ...CHIPS, marginBottom: 18 }}>
        {CATEGORY_ORDER.map((k) => {
          const def = CATS[k]
          const active = draft.cat === k
          return (
            <button
              key={k}
              type="button"
              onClick={() => set({ cat: k })}
              aria-pressed={active}
              className={`pressable ${focus.ring}`}
              style={{ ...CHIP, background: active ? def.color : def.tint, color: active ? '#fff' : 'var(--ink)', display: 'flex', alignItems: 'center', gap: 6 }}
            >
              {def.emoji} {def.label}
            </button>
          )
        })}
      </div>

      <div style={FIELD_LABEL}>What for?</div>
      <input
        value={draft.title}
        onChange={(e) => set({ title: e.target.value })}
        placeholder="e.g. Houseboat dinner"
        aria-label="What for?"
        className={focus.ring}
        style={{ ...TEXT_INPUT, marginBottom: 18 }}
      />

      <PayerField value={draft.payer} onChange={(payer) => set({ payer })} />
      <DateField value={draft.spentOn} onChange={(spentOn) => set({ spentOn })} />
    </>
  )
}

function PayerField({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  const { data } = useTripSnapshot()
  // An older expense may name someone who has since left the trip or changed their name.
  const names = [...new Set([...(data?.members.map((m) => m.name) ?? []), value])].filter(Boolean)

  return (
    <div style={{ marginBottom: 18 }}>
      <div style={FIELD_LABEL} id="payer-label">Who paid?</div>
      <div style={CHIPS} role="group" aria-labelledby="payer-label">
        {names.map((name) => {
          const active = name === value
          return (
            <button
              key={name}
              type="button"
              onClick={() => onChange(name)}
              aria-pressed={active}
              className={`pressable ${focus.ring}`}
              style={{ ...CHIP, background: active ? 'var(--primary-d)' : 'var(--tint)', color: active ? '#fff' : 'var(--ink)' }}
            >
              {name}
            </button>
          )
        })}
      </div>
      <div style={{ fontSize: 11.5, fontWeight: 600, color: MUTED_TEXT, marginTop: 8 }}>The cost comes out of the pool, whoever paid.</div>
    </div>
  )
}
