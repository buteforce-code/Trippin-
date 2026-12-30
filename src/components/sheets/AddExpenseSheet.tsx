import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAddExpense, useTripSnapshot } from '../../hooks/queries'
import { useUI } from '../../providers/UIProvider'
import { parseAmount } from '../../lib/money'
import { isoDate } from '../../lib/time'
import { SheetShell } from './SheetShell'
import { ExpenseFields, type ExpenseDraft } from './ExpenseFields'
import { PRIMARY_BUTTON, SHEET_SUBTITLE, SHEET_TITLE } from './sheetStyles'
import { ErrorNote } from '../ui/ErrorNote'
import focus from '../ui/focus.module.css'

export function AddExpenseSheet() {
  const { closeAddSheet } = useUI()
  const { data } = useTripSnapshot()
  const addExpense = useAddExpense()
  const navigate = useNavigate()
  const [id] = useState(() => crypto.randomUUID())
  const [draft, setDraft] = useState<ExpenseDraft>({ amount: '', title: '', cat: 'food', payer: '', spentOn: isoDate() })
  const [isAmountMissing, setAmountMissing] = useState(false)

  const you = data?.members.find((m) => m.isYou)?.name ?? ''
  const payer = draft.payer || you

  const handleSave = () => {
    const amount = parseAmount(draft.amount)
    setAmountMissing(!amount)
    if (!amount) return
    addExpense.mutate(
      { ...draft, id, amount, payer },
      {
        onSuccess: () => {
          closeAddSheet()
          navigate('/money?tab=out')
        },
      },
    )
  }

  const footer = (
    <>
      <ErrorNote error={isAmountMissing && !parseAmount(draft.amount) ? 'Enter how much it cost first.' : addExpense.error} />
      <button
        type="button"
        onClick={handleSave}
        disabled={addExpense.isPending}
        className={`pressable ${focus.ringOnDark}`}
        style={{ ...PRIMARY_BUTTON, opacity: addExpense.isPending ? 0.6 : 1 }}
      >
        {addExpense.isPending ? 'Saving…' : 'Add expense'}
      </button>
    </>
  )

  return (
    <SheetShell onClose={closeAddSheet} isBusy={addExpense.isPending} ariaLabel="Add expense" footer={footer}>
      <div style={SHEET_TITLE}>Add expense</div>
      <div style={SHEET_SUBTITLE}>Paid for from the trip pool</div>

      <ExpenseFields draft={{ ...draft, payer }} onChange={setDraft} />
    </SheetShell>
  )
}
