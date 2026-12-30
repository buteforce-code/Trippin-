import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import type { MemberRole, Payment, TripSnapshot, UpdatePaymentInput } from '../../data/types'
import { TripProvider } from '../../providers/TripProvider'
import { UIProvider, useUI } from '../../providers/UIProvider'
import { UndoToast } from '../shell/UndoToast'
import { MemberPaymentsSheet } from './MemberPaymentsSheet'

const WRONG_PAYMENT: Payment = {
  id: 'pay-1',
  memberId: 'ravi',
  amount: 5000,
  recordedBy: 'Asha',
  recordedById: 'user-asha',
  createdAt: '2026-06-26T09:00:00Z',
}

const { pool } = vi.hoisted(() => ({
  pool: {
    role: 'route_head' as string,
    payments: [] as unknown[],
    refuse: null as unknown,
    /** Holds a removal back until it is resolved, like a slow connection. */
    slow: null as Promise<void> | null,
    calls: [] as { amount: number; isRetry: boolean }[],
  },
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
    updatePayment: async (_tripId: string, { payment }: UpdatePaymentInput, isRetry: boolean) => {
      pool.calls = [...pool.calls, { amount: payment.amount, isRetry }]
      throw pool.refuse
    },
    deletePayment: async (_tripId: string, { id }: Payment) => {
      await pool.slow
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
  pool.slow = null
  pool.calls = []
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

test('a correction starts from the amount that was on screen when Edit was tapped', async () => {
  pool.refuse = { message: 'TypeError: Failed to fetch', code: '' }
  const sheet = await openRavi('route_head')
  fireEvent.click(within(sheet).getByRole('button', { name: 'Edit the ₹5,000 payment' }))
  fireEvent.change(within(sheet).getByLabelText('Correct amount in rupees'), { target: { value: '4000' } })
  pool.payments = [{ ...WRONG_PAYMENT, amount: 700 }]

  fireEvent.click(within(sheet).getByRole('button', { name: 'Save amount' }))
  await within(sheet).findByText(/can’t reach the server/i)
  await within(sheet).findByText('₹700')
  fireEvent.click(within(sheet).getByRole('button', { name: 'Save amount' }))

  // The second try says that the first may have gone through, since it got no answer.
  await waitFor(() =>
    expect(pool.calls).toEqual([
      { amount: 5000, isRetry: false },
      { amount: 5000, isRetry: true },
    ]),
  )
})

test('a refused correction closes the editor, so the next one starts from the latest amount', async () => {
  pool.refuse = new Error('This has been changed in the meantime.')
  const sheet = await openRavi('route_head')
  fireEvent.click(within(sheet).getByRole('button', { name: 'Edit the ₹5,000 payment' }))
  fireEvent.click(within(sheet).getByRole('button', { name: 'Save amount' }))

  expect(await within(sheet).findByText('This has been changed in the meantime.')).toBeInTheDocument()
  expect(within(sheet).queryByRole('button', { name: 'Save amount' })).not.toBeInTheDocument()
  expect(within(sheet).getByRole('button', { name: 'Edit the ₹5,000 payment' })).toBeInTheDocument()
})

test('the sheet stays open until a removal has gone through or failed', async () => {
  let arrive = () => {}
  pool.slow = new Promise((resolve) => {
    arrive = resolve
  })
  pool.refuse = { message: 'TypeError: Failed to fetch', code: '' }
  const sheet = await openRavi('route_head')
  fireEvent.click(within(sheet).getByRole('button', { name: 'Remove the ₹5,000 payment' }))
  fireEvent.click(within(sheet).getByRole('button', { name: 'Remove payment' }))
  await within(sheet).findByText('Removing…')

  fireEvent.keyDown(document.body, { key: 'Escape' })
  expect(sheet).toBeInTheDocument()

  arrive()
  expect(await within(sheet).findByText(/can’t reach the server/i)).toBeInTheDocument()
  fireEvent.keyDown(document.body, { key: 'Escape' })
  expect(sheet).not.toBeInTheDocument()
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
