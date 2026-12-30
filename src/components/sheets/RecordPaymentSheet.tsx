import { useState } from 'react'
import { useRecordPayment, useTripSnapshot } from '../../hooks/queries'
import { useUI } from '../../providers/UIProvider'
import { fmt, parseAmount } from '../../lib/money'
import type { Member } from '../../data/types'
import { SheetShell } from './SheetShell'
import { AmountField } from './AmountField'
import { MONEY_IN_BUTTON, SHEET_SUBTITLE, SHEET_TITLE } from './sheetStyles'
import { ErrorNote } from '../ui/ErrorNote'
import focus from '../ui/focus.module.css'

const CHIP = { flex: 1, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 12.5, padding: '9px 12px', borderRadius: 14, background: 'var(--tint)', color: 'var(--ink)' } as const

export function RecordPaymentSheet({ memberId }: { memberId: string }) {
  const { data } = useTripSnapshot()
  const [id] = useState(() => crypto.randomUUID())
  const member = data?.members.find((m) => m.id === memberId)
  if (!data || !member) return null

  // A first try can arrive and only its reply get lost. Then it is already in the list, but not yet settled here.
  const alreadyIn = data.payments.find((p) => p.id === id)?.amount ?? 0
  return <RecordPaymentForm id={id} member={member} owed={Math.max(0, data.perHeadFee - member.paid + alreadyIn)} />
}

interface RecordPaymentFormProps {
  /** Chosen once per opened sheet, so saving again finds the same payment. */
  id: string
  member: Member
  /** 0 means the fee is covered, so anything more is extra money for the pool. */
  owed: number
}

function RecordPaymentForm({ id, member, owed }: RecordPaymentFormProps) {
  const { closeRecordSheet } = useUI()
  const recordPayment = useRecordPayment()
  const [text, setText] = useState(owed ? String(owed) : '')

  const amount = parseAmount(text)
  const extra = owed ? amount - owed : 0
  const isBlocked = !amount || recordPayment.isPending
  const heading = owed ? `Record ${member.name}’s payment` : `Add extra for ${member.name}`
  const quickAmounts = owed
    ? [
        { label: `Full ${fmt(owed)}`, amount: owed },
        { label: `Half ${fmt(owed / 2)}`, amount: Math.round(owed / 2) },
      ]
    : [500, 1000, 2000].map((n) => ({ label: `+${fmt(n)}`, amount: n }))

  const handleSave = () => recordPayment.mutate({ id, memberId: member.id, amount, owed }, { onSuccess: closeRecordSheet })

  const footer = (
    <>
      <ErrorNote error={recordPayment.error} />
      <button
        type="button"
        onClick={handleSave}
        disabled={isBlocked}
        className={`pressable ${focus.ringOnDark}`}
        style={{ ...MONEY_IN_BUTTON, opacity: isBlocked ? 0.6 : 1 }}
      >
        {recordPayment.isPending ? 'Saving…' : owed ? 'Record payment' : 'Add extra'}
      </button>
    </>
  )

  return (
    <SheetShell onClose={closeRecordSheet} isBusy={recordPayment.isPending} zIndex={42} ariaLabel={heading} footer={footer}>
      <div style={SHEET_TITLE}>{heading}</div>
      <div style={SHEET_SUBTITLE}>
        {owed ? `${fmt(owed)} still owed. Record it once the money has arrived.` : 'Their share is already covered, so this tops up the pool.'}
      </div>

      <AmountField value={text} onChange={setText} label="Payment amount in rupees" />

      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {quickAmounts.map((quick) => (
          <button key={quick.label} type="button" onClick={() => setText(String(quick.amount))} className={`pressable ${focus.ring}`} style={CHIP}>
            {quick.label}
          </button>
        ))}
      </div>

      <div role="status">
        {extra > 0 && (
          <div style={{ fontSize: 11.5, color: 'var(--ink)', fontWeight: 700, marginBottom: 12 }}>{fmt(extra)} of this is extra into the pool.</div>
        )}
      </div>
    </SheetShell>
  )
}
