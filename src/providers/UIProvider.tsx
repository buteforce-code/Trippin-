import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import type { Expense, PoolWrite } from '../data/types'

/** A finished pool write that can still be undone, and the trip it belongs to. */
type UndoOffer = PoolWrite & { tripId: string }

interface UIContextValue {
  addSheetOpen: boolean
  logSheetOpen: boolean
  /** Member whose new payment is being recorded, or null. */
  recordMemberId: string | null
  /** Member whose past payments are listed, or null. */
  paymentsMemberId: string | null
  /** The expense being edited, or null. */
  editTarget: Expense | null
  /** The latest pool write, while its undo is on offer. `key` changes with every write. */
  undoOffer: (UndoOffer & { key: number }) | null
  openAddSheet: () => void
  closeAddSheet: () => void
  openLogSheet: () => void
  closeLogSheet: () => void
  openRecordSheet: (memberId: string) => void
  closeRecordSheet: () => void
  openPaymentsSheet: (memberId: string) => void
  closePaymentsSheet: () => void
  openEditSheet: (expense: Expense) => void
  closeEditSheet: () => void
  offerUndo: (offer: UndoOffer) => void
  dismissUndo: () => void
  /** For leaving a trip: closes every sheet and withdraws the undo. */
  closeAll: () => void
}

const UIContext = createContext<UIContextValue | null>(null)

export function UIProvider({ children }: { children: ReactNode }) {
  const [addSheetOpen, setAddSheetOpen] = useState(false)
  const [logSheetOpen, setLogSheetOpen] = useState(false)
  const [recordMemberId, setRecordMemberId] = useState<string | null>(null)
  const [paymentsMemberId, setPaymentsMemberId] = useState<string | null>(null)
  const [editTarget, setEditTarget] = useState<Expense | null>(null)
  const [undoOffer, setUndoOffer] = useState<UIContextValue['undoOffer']>(null)

  const actions = useMemo(
    () => ({
      openAddSheet: () => setAddSheetOpen(true),
      closeAddSheet: () => setAddSheetOpen(false),
      openLogSheet: () => setLogSheetOpen(true),
      closeLogSheet: () => setLogSheetOpen(false),
      openRecordSheet: setRecordMemberId,
      closeRecordSheet: () => setRecordMemberId(null),
      openPaymentsSheet: setPaymentsMemberId,
      closePaymentsSheet: () => setPaymentsMemberId(null),
      openEditSheet: setEditTarget,
      closeEditSheet: () => setEditTarget(null),
      offerUndo: (offer: UndoOffer) => setUndoOffer((prev) => ({ ...offer, key: (prev?.key ?? 0) + 1 })),
      dismissUndo: () => setUndoOffer(null),
      closeAll: () => {
        setAddSheetOpen(false)
        setLogSheetOpen(false)
        setRecordMemberId(null)
        setPaymentsMemberId(null)
        setEditTarget(null)
        setUndoOffer(null)
      },
    }),
    [],
  )
  const value = useMemo<UIContextValue>(
    () => ({ addSheetOpen, logSheetOpen, recordMemberId, paymentsMemberId, editTarget, undoOffer, ...actions }),
    [addSheetOpen, logSheetOpen, recordMemberId, paymentsMemberId, editTarget, undoOffer, actions],
  )

  return <UIContext.Provider value={value}>{children}</UIContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useUI(): UIContextValue {
  const ctx = useContext(UIContext)
  if (!ctx) throw new Error('useUI must be used within UIProvider')
  return ctx
}
