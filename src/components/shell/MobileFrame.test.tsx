import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, test, vi } from 'vitest'
import { ThemeProvider } from '../../providers/ThemeProvider'
import { TripProvider, useTrip } from '../../providers/TripProvider'
import { UIProvider, useUI } from '../../providers/UIProvider'
import { MobileFrame } from './MobileFrame'

vi.mock('../../hooks/useTripRealtime', () => ({ useTripRealtime: () => undefined }))
vi.mock('../../providers/AuthProvider', () => ({ useAuth: () => ({ session: { user: { id: 'u1' } } }) }))
vi.mock('../../data', () => ({
  tripRepository: {
    listMyTrips: async () => ['coorg', 'goa'].map((id) => ({ id, name: id, myRole: 'route_head', myOnboardingComplete: true })),
    getSnapshot: async () => ({ members: [], payments: [], expenses: [], log: [], stops: [], media: [] }),
  },
}))

function Screen() {
  const { offerUndo } = useUI()
  const { currentTripId, setCurrentTripId } = useTrip()
  return (
    <>
      <h1>{currentTripId}</h1>
      <button onClick={() => offerUndo({ tripId: 'coorg', detail: 'Recorded Ravi’s payment', undo: async () => undefined })}>record in coorg</button>
      <button onClick={() => setCurrentTripId('goa')}>switch trip</button>
      <Link to="/my-trips">all trips</Link>
    </>
  )
}

async function openCoorg(): Promise<void> {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ThemeProvider>
        <TripProvider>
          <UIProvider>
            <MemoryRouter initialEntries={['/home']}>
              <Routes>
                <Route element={<MobileFrame />}>
                  <Route path="/home" element={<Screen />} />
                </Route>
                <Route path="/my-trips" element={<Link to="/home">back to the trip</Link>} />
              </Routes>
            </MemoryRouter>
          </UIProvider>
        </TripProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
  await screen.findByRole('heading', { name: 'coorg' })
}

async function recordAPayment(): Promise<void> {
  await openCoorg()
  fireEvent.click(screen.getByText('record in coorg'))
  expect(await screen.findByRole('button', { name: 'Undo' })).toBeInTheDocument()
}

async function switchToGoa(): Promise<void> {
  fireEvent.click(screen.getByText('switch trip'))
  await screen.findByRole('heading', { name: 'goa' })
}

beforeEach(() => localStorage.clear())

test('an undo is not offered on another trip', async () => {
  await recordAPayment()
  await switchToGoa()
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
})

test('nor is one that only comes back after the switch', async () => {
  await openCoorg()
  await switchToGoa()
  fireEvent.click(screen.getByText('record in coorg'))
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
})

test('an undo does not come back after leaving the trip and returning', async () => {
  await recordAPayment()
  fireEvent.click(screen.getByText('all trips'))
  fireEvent.click(await screen.findByText('back to the trip'))
  await screen.findByRole('heading', { name: 'coorg' })
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
})
