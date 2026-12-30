import { useState } from 'react'
import { useDeletePayment, useUpdatePayment } from '../../hooks/queries'
import { isUnreachable } from '../../lib/errors'
import { fmt, parseAmount } from '../../lib/money'
import { dateTimeLabel } from '../../lib/time'
import type { Payment } from '../../data/types'
import { AmountField } from './AmountField'
import { DANGER_BUTTON, KEEP_BUTTON } from './sheetStyles'
import { ErrorNote } from '../ui/ErrorNote'
import { MUTED_TEXT } from '../ui/a11y'
import focus from '../ui/focus.module.css'

interface PaymentItemProps {
  payment: Payment
  canEdit: boolean
}

type Mode = 'view' | 'edit' | 'remove'

const SMALL_BUTTON = { border: 'none', cursor: 'pointer', fontWeight: 800, fontSize: 12, padding: '10px 12px', borderRadius: 12, background: '#fff' } as const

/** One recorded payment, with ways to correct it or take it out. */
export function PaymentItem({ payment, canEdit }: PaymentItemProps) {
  const update = useUpdatePayment()
  const remove = useDeletePayment()
  const [mode, setMode] = useState<Mode>('view')
  const [text, setText] = useState('')
  /** The payment as it was when the button was tapped. The list can change underneath. */
  const [opened, setOpened] = useState(payment)

  const amount = parseAmount(text)
  const isBusy = update.isPending || remove.isPending
  const amountStr = fmt(payment.amount)

  const show = (next: Mode) => {
    update.reset()
    remove.reset()
    setText(String(payment.amount))
    setOpened(payment)
    setMode(next)
  }
  const outcome = {
    onSuccess: () => setMode('view'),
    // Refused means that the payment is no longer what it was, so start again from the latest.
    // Without an answer, the same try can be repeated.
    onError: (error: Error) => {
      if (!isUnreachable(error)) setMode('view')
    },
  }

  return (
    <li style={{ background: 'var(--bg)', borderRadius: 16, padding: '12px 14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 16.5, fontWeight: 800, fontFamily: "'Baloo 2',sans-serif" }}>{amountStr}</div>
          <div style={{ fontSize: 11.5, fontWeight: 600, color: MUTED_TEXT, lineHeight: 1.4 }}>
            {dateTimeLabel(payment.createdAt)}
            {payment.recordedBy && ` · recorded by ${payment.recordedBy}`}
          </div>
        </div>
        {canEdit && mode === 'view' && (
          <>
            <button type="button" onClick={() => show('edit')} aria-label={`Edit the ${amountStr} payment`} className={`pressable ${focus.ring}`} style={{ ...SMALL_BUTTON, color: 'var(--ink)' }}>
              Edit
            </button>
            <button type="button" onClick={() => show('remove')} aria-label={`Remove the ${amountStr} payment`} className={`pressable ${focus.ring}`} style={{ ...SMALL_BUTTON, color: '#c9402a' }}>
              Remove
            </button>
          </>
        )}
      </div>

      {mode === 'edit' && (
        <div style={{ marginTop: 10 }}>
          <AmountField value={text} onChange={setText} label="Correct amount in rupees" />
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => show('view')} disabled={isBusy} className={`pressable ${focus.ring}`} style={KEEP_BUTTON}>
              Cancel
            </button>
            <button
              type="button"
              onClick={() => update.mutate({ payment: opened, amount }, outcome)}
              disabled={!amount || isBusy}
              className={`pressable ${focus.ring}`}
              style={{ ...DANGER_BUTTON, background: 'var(--primary-d)', opacity: !amount || isBusy ? 0.6 : 1 }}
            >
              {isBusy ? 'Saving…' : 'Save amount'}
            </button>
          </div>
        </div>
      )}

      {mode === 'remove' && (
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 10 }}>Take this {fmt(opened.amount)} back out of the pool?</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => show('view')} disabled={isBusy} className={`pressable ${focus.ring}`} style={KEEP_BUTTON}>
              Keep it
            </button>
            <button
              type="button"
              onClick={() => remove.mutate(opened, outcome)}
              disabled={isBusy}
              className={`pressable ${focus.ring}`}
              style={{ ...DANGER_BUTTON, opacity: isBusy ? 0.6 : 1 }}
            >
              {isBusy ? 'Removing…' : 'Remove payment'}
            </button>
          </div>
        </div>
      )}

      <ErrorNote error={update.error ?? remove.error} />
    </li>
  )
}
