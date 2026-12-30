import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Stop } from '../data/types'
import { TripScreen } from './TripScreen'

const { repo, trip, offerUndo, sharing } = vi.hoisted(() => ({
  repo: { getSnapshot: vi.fn(), listMembers: vi.fn(), listPositions: vi.fn(), liveWeather: vi.fn(), addStop: vi.fn(), updateStop: vi.fn(), removeStop: vi.fn() },
  trip: { currentTripId: 'coorg', canEditMoney: true },
  offerUndo: vi.fn(),
  sharing: { isOn: false, problem: null as string | null, turnOn: vi.fn(), turnOff: vi.fn() },
}))
vi.mock('../data', () => ({ tripRepository: repo }))
vi.mock('../providers/TripProvider', () => ({ useTrip: () => trip }))
vi.mock('../providers/UIProvider', () => ({ useUI: () => ({ offerUndo }) }))
vi.mock('../providers/AuthProvider', () => ({ useAuth: () => ({ session: { user: { id: 'asha' } } }) }))
vi.mock('../components/trip/LiveTripMap', () => ({ LiveTripMap: () => null }))

const MYSURU: Stop = { id: 'm', name: 'Mysuru', dates: 'Jun 23', nights: 1, note: '', state: 'done', icon: '', temp: '', cond: '', lat: 12.3, lng: 76.6 }
const MADIKERI: Stop = { ...MYSURU, id: 'k', name: 'Madikeri', dates: 'Jun 24', nights: 2, state: 'current', icon: '☀️', temp: '30°', cond: 'By hand' }

async function open(stops: Stop[]) {
  repo.getSnapshot.mockResolvedValue({ stops })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <Routes>
          <Route element={<Outlet context={sharing} />}>
            <Route path="/" element={<TripScreen />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await screen.findByText('Itinerary')
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const field = (name: string) => screen.getByRole('textbox', { name })
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } })
const sheet = () => screen.queryByRole('dialog')

beforeEach(() => {
  trip.canEditMoney = true
  sharing.problem = null
  offerUndo.mockReset()
  sharing.turnOn.mockReset()
  repo.listMembers.mockResolvedValue([])
  repo.listPositions.mockResolvedValue([])
  repo.liveWeather.mockReset().mockResolvedValue(new Map())
  for (const write of [repo.addStop, repo.updateStop, repo.removeStop]) write.mockReset().mockResolvedValue(undefined)
})

describe('editing a stop', () => {
  it('keeps everything that was not touched, live weather out of it', async () => {
    repo.liveWeather.mockResolvedValue(new Map([['k', { icon: '🌧️', temp: '19°', cond: 'Rain' }]]))
    await open([MYSURU, MADIKERI])
    await screen.findByText('Rain')
    fireEvent.click(button('Edit Madikeri'))
    type('Note', 'Homestay')
    fireEvent.click(button('Save changes'))
    await waitFor(() => expect(sheet()).not.toBeInTheDocument())
    expect(repo.updateStop).toHaveBeenCalledWith('coorg', [MADIKERI], { ...MADIKERI, note: 'Homestay' })
  })

  it('says what is wrong next to the button, and saves nothing', async () => {
    await open([MYSURU])
    fireEvent.click(button('Edit Mysuru'))
    type('Map position', 'near the palace')
    fireEvent.click(button('Save changes'))
    expect(screen.getByText(/must be two numbers/i)).toBeInTheDocument()
    expect(repo.updateStop).not.toHaveBeenCalled()
    type('Map position', '12.3, 76.6')
    expect(screen.queryByText(/must be two numbers/i)).not.toBeInTheDocument()
  })

  it('shows a refusal in the open sheet, with what was typed', async () => {
    repo.updateStop.mockRejectedValue(new Error('Only the Route Head or an Assistant can change the route.'))
    await open([MYSURU])
    fireEvent.click(button('Edit Mysuru'))
    type('Note', 'Palace')
    fireEvent.click(button('Save changes'))
    expect(await within(sheet() as HTMLElement).findByText(/only the route head/i)).toBeInTheDocument()
    expect(field('Note')).toHaveValue('Palace')
  })

  it('tells which stop hands over “Now”', async () => {
    await open([MYSURU, MADIKERI])
    fireEvent.click(button('Edit Mysuru'))
    expect(screen.queryByText(/takes over/i)).not.toBeInTheDocument()
    fireEvent.click(button('Now'))
    expect(screen.getByText('Takes over “Now” from Madikeri.')).toBeInTheDocument()
  })


})

describe('adding a stop', () => {
  it('sends the same stop again after a lost answer', async () => {
    repo.addStop.mockRejectedValueOnce({ message: 'Failed to fetch' })
    await open([])
    fireEvent.click(button(/add destination/i))
    type('Destination name', 'Kabini')
    fireEvent.click(within(sheet() as HTMLElement).getByRole('button', { name: 'Add destination' }))
    await screen.findByText(/can’t reach the server/i)
    fireEvent.click(within(sheet() as HTMLElement).getByRole('button', { name: 'Add destination' }))
    await waitFor(() => expect(sheet()).not.toBeInTheDocument())
    const [first, second] = repo.addStop.mock.calls
    expect(first[1]).toMatchObject({ name: 'Kabini', state: 'up', nights: null })
    expect(second).toEqual(first)
  })
})

describe('removing a stop', () => {
  it('asks first, and offers to put it back', async () => {
    const putBack = vi.fn().mockResolvedValue(undefined)
    repo.removeStop.mockResolvedValue(putBack)
    await open([MYSURU])
    fireEvent.click(button('Remove Mysuru'))
    expect(repo.removeStop).not.toHaveBeenCalled()
    fireEvent.click(button('Remove'))
    await waitFor(() => expect(sheet()).not.toBeInTheDocument())
    expect(repo.removeStop).toHaveBeenCalledWith('m')
    expect(offerUndo).toHaveBeenCalledWith(expect.objectContaining({ tripId: 'coorg', detail: 'Removed Mysuru' }))
    await offerUndo.mock.calls[0][0].undo()
    expect(putBack).toHaveBeenCalledOnce()
  })
})

describe('what the screen shows', () => {
  it('gives plain members the route without the buttons', async () => {
    trip.canEditMoney = false
    await open([MYSURU])
    expect(screen.getByText('Jun 23 · 1 night')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /edit|remove|add/i })).not.toBeInTheDocument()
  })

  it('shows weather typed by hand where there is none live, and no empty cards', async () => {
    await open([MYSURU, MADIKERI])
    expect(await screen.findByText('By hand')).toBeInTheDocument()
    expect(screen.getAllByText('Mysuru')).toHaveLength(1)
  })

  it('asks for the weather again when somebody else has moved a stop', async () => {
    await open([MYSURU])
    await waitFor(() => expect(repo.liveWeather).toHaveBeenCalledOnce())
    repo.getSnapshot.mockResolvedValue({ stops: [{ ...MYSURU, lat: 8.7, lng: 76.7 }] })
    act(() => { focusManager.setFocused(false); focusManager.setFocused(true) })
    await waitFor(() => expect(repo.liveWeather).toHaveBeenCalledTimes(2))
  })

  it('does not ask for weather while no stop has a place on the map, and says what is missing', async () => {
    await open([{ ...MYSURU, lat: null, lng: null }])
    expect(screen.getByText(/once a stop has its map position/i)).toBeInTheDocument()
    expect(repo.liveWeather).not.toHaveBeenCalled()
  })

  it('has the location switch say why it is not working', async () => {
    sharing.problem = 'Your phone doesn’t let this app see where you are.'
    await open([])
    expect(screen.getByText(/doesn’t let this app see/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('switch', { name: /live location/i }))
    expect(sharing.turnOn).toHaveBeenCalledOnce()
  })
})
