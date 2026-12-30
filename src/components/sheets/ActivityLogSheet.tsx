import { useTripSnapshot } from '../../hooks/queries'
import { useTrip } from '../../providers/TripProvider'
import { useUI } from '../../providers/UIProvider'
import { LogRow } from '../ui/LogRow'
import { SheetShell } from './SheetShell'
import { SHEET_SUBTITLE, SHEET_TITLE } from './sheetStyles'

export function ActivityLogSheet() {
  const { closeLogSheet } = useUI()
  const { canEditMoney } = useTrip()
  const { data } = useTripSnapshot()
  const log = data?.log ?? []

  return (
    <SheetShell onClose={closeLogSheet} zIndex={41} ariaLabel="Activity log">
      <div style={SHEET_TITLE}>Activity log</div>
      <div style={SHEET_SUBTITLE}>
        Every payment, expense and change to the pool.
        {canEditMoney && ' Spotted a mistake? Open Money and tap the person or the expense to fix it.'}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {log.map((entry, i) => (
          <LogRow key={i} entry={entry} />
        ))}
      </div>
    </SheetShell>
  )
}
