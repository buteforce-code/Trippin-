import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, test, vi } from 'vitest'
import type { MemberDetail } from '../../data/types'
import { TripProvider } from '../../providers/TripProvider'
import { UIProvider } from '../../providers/UIProvider'
import { MemberRoster } from './MemberRoster'

const { crew } = vi.hoisted(() => ({
  crew: { raviPaid: 0, isPaymentsDown: false, refuse: null as unknown, removed: [] as string[] },
}))

vi.mock('../../providers/AuthProvider', () => ({ useAuth: () => ({ session: { user: { id: 'user-asha' } } }) }))
vi.mock('../../data', () => {
  const person = (id: string, name: string, role: string): Partial<MemberDetail> => ({
    id,
    userId: `user-${id}`,
    name,
    initials: name[0],
    color: '#12C2C2',
    role: role as MemberDetail['role'],
  })
  return {
    tripRepository: {
      listMyTrips: async () => [{ id: 'trip', name: 'Demo', myRole: 'route_head', myOnboardingComplete: true }],
      listMembers: async () =>
        [person('asha', 'Asha', 'route_head'), person('ravi', 'Ravi', 'member')].filter((p) => !crew.removed.includes(p.id ?? '')),
      getSnapshot: async () => {
        if (crew.isPaymentsDown) throw new Error('Failed to fetch')
        return { members: [{ id: 'asha', paid: 5000 }, { id: 'ravi', paid: crew.raviPaid }] }
      },
      removeMember: async (id: string) => {
        if (crew.refuse) throw crew.refuse
        crew.removed = [...crew.removed, id]
      },
    },
  }
})

async function askToRemoveRavi(): Promise<void> {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TripProvider>
        <UIProvider>
          <MemoryRouter>
            <MemberRoster tripId="trip" />
          </MemoryRouter>
        </UIProvider>
      </TripProvider>
    </QueryClientProvider>,
  )
  fireEvent.click(await screen.findByRole('button', { name: 'Remove Ravi' }))
}

beforeEach(() => {
  crew.raviPaid = 0
  crew.isPaymentsDown = false
  crew.refuse = null
  crew.removed = []
})

test('someone with money in the pool cannot be removed, so their payments are not lost', async () => {
  crew.raviPaid = 5000
  await askToRemoveRavi()

  expect(await screen.findByText(/Ravi has ₹5,000 in the pool/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'See payments' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Yes, remove' })).not.toBeInTheDocument()
})

test('nobody can be removed while it is unknown what they have paid', async () => {
  crew.isPaymentsDown = true
  await askToRemoveRavi()

  expect(await screen.findByText(/until their payments have loaded/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Yes, remove' })).not.toBeInTheDocument()
})

test('someone who has paid nothing can be removed', async () => {
  await askToRemoveRavi()
  fireEvent.click(await screen.findByRole('button', { name: 'Yes, remove' }))
  await waitFor(() => expect(screen.queryByText('Ravi')).not.toBeInTheDocument())
})

test('a refused removal says why', async () => {
  crew.refuse = { message: 'Only the Route Head can remove members', code: 'P0001' }
  await askToRemoveRavi()
  fireEvent.click(await screen.findByRole('button', { name: 'Yes, remove' }))
  expect(await screen.findByText('Only the Route Head can remove members')).toBeInTheDocument()
})
