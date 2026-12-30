import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { InviteInfo, JoinTripInput, TripListItem } from '../data/types'
import { TripGate } from '../components/TripGate'
import { TripProvider } from '../providers/TripProvider'
import { UIProvider } from '../providers/UIProvider'
import { JoinTripScreen } from './JoinTripScreen'

const GOOD = 'a'.repeat(32)
const CLOSED = 'b'.repeat(32)
const HILLS: InviteInfo = { tripId: 't-hills', tripName: 'Hill Trek', inviteRole: 'member', valid: true }
const MINE: TripListItem = { id: 't-beach', name: 'Beach Trip', perHeadAmount: 5000, startDate: null, endDate: null, myRole: 'member', myOnboardingComplete: true }

const { repo } = vi.hoisted(() => ({ repo: { listMyTrips: vi.fn(), getInviteInfo: vi.fn(), joinTrip: vi.fn() } }))
vi.mock('../data', () => ({ tripRepository: repo }))

function open(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <TripProvider>
        <UIProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/join/:token?" element={<JoinTripScreen />} />
              <Route path="/home" element={<TripGate><p>Trip home</p></TripGate>} />
            </Routes>
          </MemoryRouter>
        </UIProvider>
      </TripProvider>
    </QueryClientProvider>,
  )
}

const inviteBox = () => screen.queryByLabelText(/invite link or code/i)
const paste = (text: string) => fireEvent.change(inviteBox()!, { target: { value: text } })

describe('JoinTripScreen', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    repo.listMyTrips.mockReset().mockResolvedValue([MINE])
    repo.getInviteInfo.mockReset().mockImplementation(async (token: string) => (token === GOOD ? HILLS : token === CLOSED ? { ...HILLS, valid: false } : null))
    repo.joinTrip.mockReset().mockImplementation(async (input: JoinTripInput) => {
      repo.listMyTrips.mockResolvedValue([MINE, { ...MINE, id: HILLS.tripId, name: HILLS.tripName }])
      return input.token === GOOD ? HILLS.tripId : null
    })
  })

  it('joins from a link', async () => {
    sessionStorage.setItem('trippin.pendingInvite', `/join/${GOOD}`)
    open(`/join/${GOOD}`)
    expect(await screen.findByText('Hill Trek')).toBeInTheDocument()
    expect(inviteBox()).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/nickname/i), { target: { value: 'Meera' } })
    fireEvent.click(screen.getByRole('button', { name: /join trip/i }))
    expect(await screen.findByText('Trip home')).toBeInTheDocument()
    expect(repo.joinTrip).toHaveBeenCalledWith({ token: GOOD, nickname: 'Meera', fullName: undefined })
    expect(localStorage.getItem('trippin.currentTripId')).toBe(HILLS.tripId)
    expect(sessionStorage.getItem('trippin.pendingInvite')).toBeNull()
  })

  it('opens the very first trip somebody has', async () => {
    repo.listMyTrips.mockResolvedValue([])
    open(`/join/${GOOD}`)
    expect(await screen.findByText('Hill Trek')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /join trip/i }))
    expect(await screen.findByText('Trip home')).toBeInTheDocument()
  })

  it('stays while the list can’t be refreshed, instead of opening another trip', async () => {
    open(`/join/${GOOD}`)
    expect(await screen.findByText('Hill Trek')).toBeInTheDocument()
    repo.joinTrip.mockResolvedValue(HILLS.tripId)
    repo.listMyTrips.mockRejectedValue({ message: 'TypeError: Failed to fetch', code: '' })
    fireEvent.click(screen.getByRole('button', { name: /join trip/i }))
    expect(await screen.findByText(/can’t reach the server/i)).toBeInTheDocument()
    expect(screen.queryByText('Trip home')).not.toBeInTheDocument()
  })

  it('accepts the whole message, not just the code', async () => {
    open('/join')
    paste(`Join “Hill Trek” on Trippin' 🌴 — https://trippin.example/join/${GOOD.toUpperCase()}`)
    expect(await screen.findByText('Hill Trek')).toBeInTheDocument()
    expect(repo.getInviteInfo).toHaveBeenCalledWith(GOOD)
    expect(screen.getByRole('button', { name: /join trip/i })).toBeEnabled()
  })

  it('does not look up half a code', async () => {
    open('/join')
    paste('aaaa')
    expect(screen.getByText(/no complete invite/i)).toBeInTheDocument()
    expect(repo.getInviteInfo).not.toHaveBeenCalled()
  })

  it('offers another way in when a link has stopped working', async () => {
    open(`/join/${CLOSED}`)
    expect(await screen.findByText(/doesn’t work any more/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /join trip/i })).toBeDisabled()
    paste(GOOD)
    expect(await screen.findByText('Hill Trek')).toBeInTheDocument()
  })

  it('does not call an invite invalid because the server is down', async () => {
    repo.getInviteInfo.mockRejectedValue({ message: 'TypeError: Failed to fetch', code: '' })
    open(`/join/${GOOD}`)
    expect(await screen.findByText('Couldn’t check this invite')).toBeInTheDocument()
    expect(screen.getByText(/can’t reach the server/i)).toBeInTheDocument()
    expect(screen.queryByText(/doesn’t work any more/i)).not.toBeInTheDocument()
  })

  it('opens the trip for someone who is in it already, even when the invite is closed', async () => {
    repo.listMyTrips.mockResolvedValue([MINE, { ...MINE, id: HILLS.tripId, name: HILLS.tripName }])
    open(`/join/${CLOSED}`)
    fireEvent.click(await screen.findByRole('button', { name: /open hill trek/i }))
    expect(await screen.findByText('Trip home')).toBeInTheDocument()
    expect(repo.joinTrip).not.toHaveBeenCalled()
    expect(localStorage.getItem('trippin.currentTripId')).toBe(HILLS.tripId)
  })

  it('says why joining was refused', async () => {
    repo.joinTrip.mockRejectedValue({ message: 'This invite has been used up', code: 'P0001' })
    open(`/join/${GOOD}`)
    await screen.findByText('Hill Trek')
    fireEvent.click(screen.getByRole('button', { name: /join trip/i }))
    expect(await screen.findByText('This invite has been used up')).toBeInTheDocument()
  })
})
