import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import type { MemberRole, Payment, TripSnapshot } from '../../data/types'
import { TripProvider } from '../../providers/TripProvider'
import { UIProvider, useUI } from '../../providers/UIProvider'
import { UndoToast } from '../shell/UndoToast'
import { MemberPaymentsSheet } from './MemberPaymentsSheet'

const WRONG_PAYMENT: Payment = {
  id: 'pay-1',
  memberId: 'ravi',
  amount: 5000,
  recordedBy: 'Asha',
  createdAt: '2026-06-26T09:00:00Z',
}

const { pool } = vi.hoisted(() => ({
  pool: { role: 'route_head' as string, payments: [] as unknown[], refuse: null as unknown },
}))

vi.mock('../../data', () => ({
  tripRepository: {
    listMyTrips: async () => [{ id: 'trip', name: 'Demo', myRole: pool.role, myOnboardingComplete: true }],
    getSnapshot: async (): Promise<Partial<TripSnapshot>> => {
      const payments = pool.payments as Payment[]
      const paid = payments.reduce((sum, p) => sum + p.amount, 0)
      return {
        perHeadFee: 5000,
        payments,
        members: [{ id: 'ravi', isYou: false, name: 'Ravi', initials: 'R', color: '#12C2C2', paid, splits: payments.length }],
      }
    },
    deletePayment: async (_tripId: string, { id }: Payment) => {
      if (pool.refuse) throw pool.refuse
      const before = pool.payments
      pool.payments = (before as Payment[]).filter((p) => p.id !== id)
      return {
        detail: 'Removed Ravi’s payment · ₹5,000',
        undo: async () => {
          pool.payments = before
        },
      }
    },
  },
}))

function Harness() {
  const { undoOffer, dismissUndo, paymentsMemberId, openPaymentsSheet } = useUI()
  return (
    <>
      <button onClick={() => openPaymentsSheet('ravi')}>Ravi</button>
      {paymentsMemberId && <MemberPaymentsSheet memberId={paymentsMemberId} />}
      {undoOffer && <UndoToast key={undoOffer.key} write={undoOffer} onClose={dismissUndo} />}
    </>
  )
}

async function openRavi(role: MemberRole): Promise<HTMLElement> {
  pool.role = role
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <TripProvider>
        <UIProvider>
          <Harness />
        </UIProvider>
      </TripProvider>
    </QueryClientProvider>,
  )
  fireEvent.click(screen.getByText('Ravi'))
  return screen.findByRole('dialog', { name: 'Ravi’s payments' })
}

beforeEach(() => {
  pool.payments = [WRONG_PAYMENT]
  pool.refuse = null
})

test('a payment recorded by mistake can be removed, and the removal undone', async () => {
  const sheet = await openRavi('route_head')
  expect(within(sheet).getByText(/fully paid/)).toBeInTheDocument()

  fireEvent.click(within(sheet).getByRole('button', { name: 'Remove the ₹5,000 payment' }))
  fireEvent.click(within(sheet).getByRole('button', { name: 'Remove payment' }))

  expect(await within(sheet).findByText('Nothing paid in yet.')).toBeInTheDocument()
  expect(within(sheet).getByText(/₹5,000 still to pay/)).toBeInTheDocument()

  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))

  expect(await within(sheet).findByText(/fully paid/)).toBeInTheDocument()
  expect(await screen.findByText('Undone')).toBeInTheDocument()
})

test('a refused removal says why and leaves the payment where it was', async () => {
  pool.refuse = { message: 'new row violates row-level security policy', code: '42501' }
  const sheet = await openRavi('route_head')

  fireEvent.click(within(sheet).getByRole('button', { name: 'Remove the ₹5,000 payment' }))
  fireEvent.click(within(sheet).getByRole('button', { name: 'Remove payment' }))

  expect(await within(sheet).findByRole('alert')).toHaveTextContent(/allowed|permission/i)
  expect(within(sheet).getByText(/fully paid/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
})

test('Escape still closes the sheet after a button in it was tapped', async () => {
  const sheet = await openRavi('route_head')
  const editButton = within(sheet).getByRole('button', { name: 'Edit the ₹5,000 payment' })
  editButton.focus()
  fireEvent.click(editButton)

  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })

  expect(sheet).not.toBeInTheDocument()
})

test('a plain member sees the payments but cannot change them', async () => {
  const sheet = await openRavi('member')

  expect(within(sheet).getByText('₹5,000')).toBeInTheDocument()
  await waitFor(() => expect(within(sheet).queryAllByRole('button', { name: /edit|remove|record/i })).toHaveLength(0))
})
