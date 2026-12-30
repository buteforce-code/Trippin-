import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TripListItem } from '../data/types'
import { ThemeProvider } from '../providers/ThemeProvider'
import { TripProvider } from '../providers/TripProvider'
import { MyTripsScreen } from '../screens/MyTripsScreen'
import { TripGate } from './TripGate'

const TRIP: TripListItem = { id: 't1', name: 'Beach Trip', perHeadAmount: 5000, startDate: null, endDate: null, myRole: 'member', myOnboardingComplete: true }
const OFFLINE = { message: 'TypeError: Failed to fetch', code: '' }

const { repo } = vi.hoisted(() => ({ repo: { listMyTrips: vi.fn() } }))
vi.mock('../data', () => ({ tripRepository: repo }))
vi.mock('../providers/AuthProvider', () => ({ useAuth: () => ({ session: null, signOut: vi.fn() }) }))

function open(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <TripProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/my-trips" element={<MyTripsScreen />} />
              <Route path="/home" element={<TripGate><p>Trip home</p></TripGate>} />
            </Routes>
          </MemoryRouter>
        </TripProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
}

describe('when the trips do not load', () => {
  beforeEach(() => {
    localStorage.clear()
    repo.listMyTrips.mockReset()
  })

  it('never says that there are no trips', async () => {
    repo.listMyTrips.mockRejectedValue(OFFLINE)
    open('/my-trips')
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn’t load your trips/i)
    expect(screen.queryByText(/no trips yet/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/not in any trips/i)).not.toBeInTheDocument()
  })

  it('opens the trip after a second try', async () => {
    repo.listMyTrips.mockRejectedValueOnce(OFFLINE).mockResolvedValue([TRIP])
    open('/home')
    fireEvent.click(await screen.findByRole('button', { name: /try again/i }))
    expect(await screen.findByText('Trip home')).toBeInTheDocument()
  })

  it('leads someone without a trip to the page where they can make or join one', async () => {
    repo.listMyTrips.mockResolvedValue([])
    open('/home')
    expect(await screen.findByText('No trips yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /join a trip/i })).toBeInTheDocument()
  })
})
