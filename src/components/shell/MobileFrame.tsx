import { Suspense, useEffect, useState } from 'react'
import { Outlet } from 'react-router-dom'
import { useTheme } from '../../providers/ThemeProvider'
import { useUI } from '../../providers/UIProvider'
import { useTrip } from '../../providers/TripProvider'
import { useLocationSharing } from '../../hooks/useLocationSharing'
import { useTripRealtime } from '../../hooks/useTripRealtime'
import { BottomNav } from './BottomNav'
import { MissingTripNotice, StaleTripNotice } from './TripLoadNotice'
import { UndoToast } from './UndoToast'
import { AddExpenseSheet } from '../sheets/AddExpenseSheet'
import { ActivityLogSheet } from '../sheets/ActivityLogSheet'
import { MemberPaymentsSheet } from '../sheets/MemberPaymentsSheet'
import { RecordPaymentSheet } from '../sheets/RecordPaymentSheet'
import { EditExpenseSheet } from '../sheets/EditExpenseSheet'
import { SheetHost } from '../sheets/sheetHost'
import styles from './MobileFrame.module.css'

export function MobileFrame() {
  const { theme } = useTheme()
  const { addSheetOpen, logSheetOpen, recordMemberId, paymentsMemberId, editTarget, undoOffer, dismissUndo, closeAll } = useUI()
  const { canEditMoney, currentTripId } = useTrip()
  const [frame, setFrame] = useState<HTMLElement | null>(null)
  useTripRealtime()
  // Runs here, so that it goes on while other screens of the trip are open.
  const sharing = useLocationSharing()

  // What is open belongs to the trip on screen. That can change by itself, when somebody deletes the trip.
  // An undo is gone for good after that.
  useEffect(() => closeAll, [currentTripId, closeAll])
  const undoHere = undoOffer?.tripId === currentTripId ? undoOffer : null

  return (
    <div className="app-bg">
      {/* paddingTop clears the device status bar / notch when installed as a PWA */}
      <div ref={setFrame} className={styles.frame} data-theme={theme} style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className={styles.ambient} aria-hidden="true">
          <div className={`${styles.blob} ${styles.blobSun}`} />
          <div className={`${styles.blob} ${styles.blobPrimary}`} />
          <div className={`${styles.blob} ${styles.blobAccent}`} />
        </div>

        <SheetHost value={frame}>
          <div className={styles.scroll}>
            <StaleTripNotice />
            <Suspense fallback={null}>
              <Outlet key={currentTripId} context={sharing} />
            </Suspense>
            <MissingTripNotice />
          </div>

          {/* Money-editing sheets are gated to route_head + assistant; the log and payments are readable by all. */}
          {addSheetOpen && canEditMoney && <AddExpenseSheet />}
          {logSheetOpen && <ActivityLogSheet />}
          {paymentsMemberId && <MemberPaymentsSheet memberId={paymentsMemberId} />}
          {recordMemberId && canEditMoney && <RecordPaymentSheet memberId={recordMemberId} />}
          {editTarget && canEditMoney && <EditExpenseSheet expense={editTarget} />}
        </SheetHost>

        <BottomNav />

        {/* At the top, so it never covers the buttons at the foot of a sheet. */}
        <div role="status" className={styles.toastSlot}>
          {undoHere && <UndoToast key={undoHere.key} write={undoHere} onClose={dismissUndo} />}
        </div>
      </div>
    </div>
  )
}
