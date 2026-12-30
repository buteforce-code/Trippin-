import { useIsPoolBusy, useTripSnapshot } from '../../hooks/queries'
import { useTrip } from '../../providers/TripProvider'
import { useUI } from '../../providers/UIProvider'
import { fmt } from '../../lib/money'
import { SheetShell } from './SheetShell'
import { PaymentItem } from './PaymentItem'
import { MONEY_IN_BUTTON, SHEET_SUBTITLE, SHEET_TITLE } from './sheetStyles'
import { Avatar } from '../ui/Avatar'
import { MUTED_TEXT } from '../ui/a11y'
import focus from '../ui/focus.module.css'

/** Everything one person has paid in, and where a wrong payment is corrected or removed. */
export function MemberPaymentsSheet({ memberId }: { memberId: string }) {
  const { data } = useTripSnapshot()
  const { canEditMoney } = useTrip()
  const { closePaymentsSheet, openRecordSheet } = useUI()
  const isBusy = useIsPoolBusy()

  const member = data?.members.find((m) => m.id === memberId)
  if (!data || !member) return null

  const payments = data.payments.filter((p) => p.memberId === memberId)
  const owed = data.perHeadFee - member.paid
  const balance = owed > 0 ? `${fmt(owed)} still to pay` : owed < 0 ? `${fmt(-owed)} extra` : 'fully paid'

  const footer = canEditMoney && (
    <button type="button" onClick={() => openRecordSheet(memberId)} className={`pressable ${focus.ringOnDark}`} style={MONEY_IN_BUTTON}>
      {owed > 0 ? 'Record a payment' : 'Add extra'}
    </button>
  )

  return (
    <SheetShell onClose={closePaymentsSheet} isBusy={isBusy} zIndex={41} ariaLabel={`${member.name}’s payments`} footer={footer}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Avatar initials={member.initials} color={member.color} size={42} />
        <div style={{ minWidth: 0 }}>
          <div style={{ ...SHEET_TITLE, marginBottom: 0 }}>{member.name}’s payments</div>
          <div style={{ ...SHEET_SUBTITLE, marginBottom: 0 }}>
            {fmt(member.paid)} of {fmt(data.perHeadFee)} · {balance}
          </div>
        </div>
      </div>

      {payments.length ? (
        <ul style={{ listStyle: 'none', padding: 0, margin: '16px 0', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {payments.map((p) => (
            <PaymentItem key={p.id} payment={p} canEdit={canEditMoney} />
          ))}
        </ul>
      ) : (
        <div style={{ textAlign: 'center', color: MUTED_TEXT, fontSize: 13, fontWeight: 600, padding: '26px 0' }}>Nothing paid in yet.</div>
      )}
    </SheetShell>
  )
}
