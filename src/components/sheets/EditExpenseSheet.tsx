import { useState } from 'react'
import { useDeleteExpense, useUpdateExpense } from '../../hooks/queries'
import { useUI } from '../../providers/UIProvider'
import { expenseDayISO, parseAmount } from '../../lib/money'
import type { Expense } from '../../data/types'
import { SheetShell } from './SheetShell'
import { ExpenseFields, type ExpenseDraft } from './ExpenseFields'
import { DANGER_BUTTON, KEEP_BUTTON, PRIMARY_BUTTON, SHEET_SUBTITLE, SHEET_TITLE } from './sheetStyles'
import { ErrorNote } from '../ui/ErrorNote'
import focus from '../ui/focus.module.css'

interface EditExpenseSheetProps {
  expense: Expense
}

/** Edit or delete an expense. Route Head and Assistants only (gated in MobileFrame). */
export function EditExpenseSheet({ expense }: EditExpenseSheetProps) {
  const { closeEditSheet } = useUI()
  const updateExpense = useUpdateExpense()
  const deleteExpense = useDeleteExpense()
  const [draft, setDraft] = useState<ExpenseDraft>({
    amount: String(expense.amount),
    title: expense.title,
    cat: expense.cat,
    payer: expense.payer,
    spentOn: expenseDayISO(expense),
  })
  const [isConfirming, setConfirming] = useState(false)

  const amount = parseAmount(draft.amount)
  const isBusy = updateExpense.isPending || deleteExpense.isPending

  const handleSave = () => updateExpense.mutate({ ...draft, expense, amount }, { onSuccess: closeEditSheet })
  const handleDelete = () => deleteExpense.mutate(expense, { onSuccess: closeEditSheet })

  const footer = (
    <>
      <ErrorNote error={updateExpense.error ?? deleteExpense.error} />
      {isConfirming ? (
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={() => setConfirming(false)} disabled={isBusy} className={`pressable ${focus.ring}`} style={KEEP_BUTTON}>
            Keep it
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={isBusy}
            className={`pressable ${focus.ring}`}
            style={{ ...DANGER_BUTTON, opacity: isBusy ? 0.6 : 1 }}
          >
            {deleteExpense.isPending ? 'Deleting…' : 'Delete expense'}
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            disabled={isBusy}
            aria-label="Delete this expense"
            className={`pressable ${focus.ring}`}
            style={{ ...KEEP_BUTTON, flex: 'none', padding: '13px 18px', color: '#c9402a' }}
          >
            Delete
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!amount || isBusy}
            className={`pressable ${focus.ringOnDark}`}
            style={{ ...PRIMARY_BUTTON, opacity: !amount || isBusy ? 0.6 : 1 }}
          >
            {updateExpense.isPending ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      )}
    </>
  )

  return (
    <SheetShell onClose={closeEditSheet} isBusy={isBusy} zIndex={42} ariaLabel={`Edit ${expense.title}`} footer={footer}>
      <div style={SHEET_TITLE}>Edit expense</div>
      <div style={SHEET_SUBTITLE}>Changes are recorded in the activity log</div>

      <ExpenseFields draft={draft} onChange={setDraft} />
    </SheetShell>
  )
}
