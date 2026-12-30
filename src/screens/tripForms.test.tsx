import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TripListItem } from '../data/types'
import { TripSettings } from '../components/trips/TripSettings'
import { TripGate } from '../components/TripGate'
import { TripProvider, useTrip } from '../providers/TripProvider'
import { CreateTripScreen } from './CreateTripScreen'
import { OnboardingScreen } from './OnboardingScreen'

const { repo } = vi.hoisted(() => ({
  repo: { listMyTrips: vi.fn(), createTrip: vi.fn(), updateTrip: vi.fn(), deleteTrip: vi.fn(), listMembers: vi.fn(), updateMyOnboarding: vi.fn(), getSnapshot: vi.fn() },
}))
vi.mock('../data', () => ({ tripRepository: repo }))
vi.mock('../providers/AuthProvider', () => ({ useAuth: () => ({ session: { user: { id: 'asha' } } }) }))
vi.mock('../providers/UIProvider', () => ({ useUI: () => ({}) }))

const GOA: TripListItem = { id: 'goa', name: 'Goa', perHeadAmount: 7000, startDate: '2026-06-28', endDate: '2026-06-30', myRole: 'route_head', myOnboardingComplete: true }
const COORG: TripListItem = { ...GOA, id: 'coorg', name: 'Coorg' }
const OFFLINE = { message: 'TypeError: Failed to fetch', code: '' }

function Settings() {
  const { currentTrip, isRouteHead } = useTrip()
  return <TripSettings trip={currentTrip as TripListItem} canDelete={isRouteHead} />
}

function open(path: string) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TripProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/create-trip" element={<CreateTripScreen />} />
            <Route path="/onboarding" element={<OnboardingScreen />} />
            <Route path="/trips" element={<TripGate><Settings /></TripGate>} />
            <Route path="/home" element={<TripGate><p>Trip home</p></TripGate>} />
            <Route path="/my-trips" element={<p>All trips</p>} />
          </Routes>
        </MemoryRouter>
      </TripProvider>
    </QueryClientProvider>,
  )
}
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  localStorage.clear()
  for (const call of Object.values(repo)) call.mockReset()
  repo.listMyTrips.mockResolvedValue([GOA, COORG])
  repo.getSnapshot.mockResolvedValue({ payments: [{ amount: 7000 }, { amount: 7000 }], expenses: [{}], media: [{}, {}] })
})

describe('starting a trip', () => {
  it('says what is missing, and asks nothing of the server', async () => {
    open('/create-trip')
    press('Create trip')
    expect(screen.getByText('Give the trip a name.')).toBeInTheDocument()
    type('Trip name', 'Munnar')
    type('First day', '2026-07-05')
    type('Last day', '2026-07-01')
    press('Create trip')
    expect(screen.getByText(/can’t end before it starts/i)).toBeInTheDocument()
    expect(repo.createTrip).not.toHaveBeenCalled()
  })

  it('opens the very first trip somebody has', async () => {
    repo.listMyTrips.mockResolvedValue([])
    repo.createTrip.mockImplementation(async () => {
      repo.listMyTrips.mockResolvedValue([GOA])
      return 'goa'
    })
    open('/create-trip')
    type('Trip name', 'Goa')
    press('Create trip')
    expect(await screen.findByText('Trip home')).toBeInTheDocument()
  })

  it('stays while the list can’t be refreshed, instead of opening another trip', async () => {
    repo.createTrip.mockResolvedValue('munnar')
    open('/create-trip')
    await screen.findByText('Your trips')
    type('Trip name', 'Munnar')
    repo.listMyTrips.mockRejectedValue(OFFLINE)
    press('Create trip')
    expect(await screen.findByText(/can’t reach the server/i)).toBeInTheDocument()
    expect(localStorage.getItem('trippin.currentTripId')).toBe('goa')
    repo.listMyTrips.mockResolvedValue([GOA, COORG, { ...GOA, id: 'munnar' }])
    press('Create trip')
    expect(await screen.findByText('Trip home')).toBeInTheDocument()
    expect(repo.createTrip.mock.calls[1][1]).toEqual({ names: ['Munnar'], knownIds: ['goa', 'coorg'] })
    expect(localStorage.getItem('trippin.currentTripId')).toBe('munnar')
  })

  it('tells the second try about the first one, whose answer got lost', async () => {
    repo.createTrip.mockRejectedValueOnce(OFFLINE).mockResolvedValue('munnar')
    open('/create-trip')
    await screen.findByText('Your trips')
    type('Trip name', 'Munnar')
    type(/each person pays in/i, '5,500')
    press('Create trip')
    expect(await screen.findByText(/can’t reach the server/i)).toBeInTheDocument()
    // The trip that was made after all is on the list by now, which must not make it look like an old one.
    repo.listMyTrips.mockResolvedValue([GOA, COORG, { ...GOA, id: 'munnar' }])
    type('Trip name', 'Munnar hills')
    press('Create trip')
    expect(await screen.findByText('Trip home')).toBeInTheDocument()
    const typed = { name: 'Munnar', perHeadAmount: 5500, startDate: null, endDate: null, nickname: undefined, fullName: undefined }
    expect(repo.createTrip.mock.calls).toEqual([
      [typed, { names: [], knownIds: ['goa', 'coorg'] }],
      [{ ...typed, name: 'Munnar hills' }, { names: ['Munnar'], knownIds: ['goa', 'coorg'] }],
    ])
    expect(localStorage.getItem('trippin.currentTripId')).toBe('munnar')
  })
})

describe('changing a trip', () => {
  it('saves what was typed, and warns when everybody’s share changes', async () => {
    open('/trips')
    fireEvent.click(await screen.findByRole('button', { name: /edit name, fee or dates/i }))
    expect(screen.queryByText(/share becomes/i)).not.toBeInTheDocument()
    type(/each person pays in/i, '8000')
    expect(screen.getByText(/share becomes ₹8,000/i)).toBeInTheDocument()
    press('Save changes')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(repo.updateTrip).toHaveBeenCalledWith('goa', [GOA], { name: 'Goa', perHeadAmount: 8000, startDate: '2026-06-28', endDate: '2026-06-30' })
  })

  it('can take back a change whose answer got lost', async () => {
    repo.updateTrip.mockRejectedValueOnce(OFFLINE).mockResolvedValue(undefined)
    open('/trips')
    fireEvent.click(await screen.findByRole('button', { name: /edit name, fee or dates/i }))
    type('Trip name', 'Gao')
    press('Save changes')
    expect(await screen.findByText(/can’t reach the server/i)).toBeInTheDocument()
    type('Trip name', 'Goa')
    press('Save changes')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(repo.updateTrip.mock.calls[1]).toEqual(['goa', [GOA, expect.objectContaining({ name: 'Gao' })], expect.objectContaining({ name: 'Goa' })])
  })
})

describe('deleting a trip', () => {
  it('needs the name typed, says what goes, and leads to the other trips', async () => {
    open('/trips')
    fireEvent.click(await screen.findByRole('button', { name: 'Delete trip' }))
    expect(await screen.findByText(/₹14,000 paid in, 1 expense and 2 photos and videos/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete for everyone' })).toBeDisabled()
    type('Type Goa to delete it', 'Coorg')
    expect(screen.getByRole('button', { name: 'Delete for everyone' })).toBeDisabled()
    type('Type Goa to delete it', 'goa ')
    repo.listMyTrips.mockResolvedValue([COORG])
    press('Delete for everyone')
    expect(await screen.findByText('All trips')).toBeInTheDocument()
    expect(repo.deleteTrip.mock.calls).toEqual([['goa']])
  })

  it('stays open and says why when it did not work', async () => {
    repo.deleteTrip.mockRejectedValue(OFFLINE)
    open('/trips')
    fireEvent.click(await screen.findByRole('button', { name: 'Delete trip' }))
    type('Type Goa to delete it', 'Goa')
    press('Delete for everyone')
    expect(await screen.findByText(/can’t reach the server/i)).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('is not offered to an Assistant', async () => {
    repo.listMyTrips.mockResolvedValue([{ ...GOA, myRole: 'assistant' }])
    open('/trips')
    expect(await screen.findByRole('button', { name: /edit name, fee or dates/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete trip' })).not.toBeInTheDocument()
  })
})

describe('your own details', () => {
  const me = { id: 'm', userId: 'asha', nickname: 'Ash', fullName: 'Asha Rao', priorContributionNote: null }

  it('lets a newcomer in when the list can’t be refreshed after saving', async () => {
    repo.listMyTrips.mockResolvedValueOnce([{ ...GOA, myOnboardingComplete: false }]).mockRejectedValue(OFFLINE)
    repo.listMembers.mockResolvedValue([{ ...me, nickname: null, fullName: null }])
    open('/home')
    fireEvent.change(await screen.findByLabelText(/nickname/i), { target: { value: 'Asha' } })
    press('Enter the trip')
    expect(await screen.findByText('Trip home')).toBeInTheDocument()
  })

  it('lets a newcomer in the first time they say who they are', async () => {
    repo.listMyTrips.mockResolvedValueOnce([{ ...GOA, myOnboardingComplete: false }])
    repo.listMembers.mockResolvedValue([{ ...me, nickname: null, fullName: null }])
    open('/home')
    fireEvent.change(await screen.findByLabelText(/nickname/i), { target: { value: ' Asha ' } })
    press('Enter the trip')
    expect(await screen.findByText('Trip home')).toBeInTheDocument()
    expect(repo.updateMyOnboarding).toHaveBeenCalledWith({ tripId: 'goa', nickname: 'Asha', fullName: null, priorContributionNote: null })
  })

  it('opens with what is there, for a name that has to be corrected', async () => {
    repo.listMembers.mockResolvedValue([me])
    open('/onboarding')
    expect(await screen.findByLabelText(/nickname/i)).toHaveValue('Ash')
    expect(screen.getByLabelText(/full name/i)).toHaveValue('Asha Rao')
    type(/nickname/i, 'Asha')
    press('Save')
    expect(await screen.findByRole('button', { name: /edit name, fee or dates/i })).toBeInTheDocument()
  })
})
