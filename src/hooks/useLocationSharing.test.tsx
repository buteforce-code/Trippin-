import type { ReactNode } from 'react'
import { act, renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { stopSharing } from '../lib/sharing'
import { useLocationSharing } from './useLocationSharing'

const { calls, repo, trip, person } = vi.hoisted(() => ({
  calls: [] as string[],
  repo: { sharePosition: vi.fn(), clearPosition: vi.fn() },
  trip: { currentTripId: 'coorg' },
  person: { id: 'asha' },
}))
vi.mock('../data', () => ({ tripRepository: repo }))
vi.mock('../providers/TripProvider', () => ({ useTrip: () => trip }))
vi.mock('../providers/UIProvider', () => ({ useUI: () => ({}) }))
vi.mock('../providers/AuthProvider', () => ({ useAuth: () => ({ session: { user: person } }) }))

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const OFFLINE = { message: 'TypeError: Failed to fetch', code: '' }
const HERE = { coords: { latitude: 12.4, longitude: 75.7 } }

type Found = (position: unknown) => void
type Failed = (error: { code: number }) => void
const getCurrentPosition = vi.fn<(found: Found, failed: Failed) => void>()

const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

async function open() {
  const hook = renderHook(() => useLocationSharing(), { wrapper })
  await pass(0)
  return hook
}
async function openAndShare() {
  const hook = await open()
  await act(async () => hook.result.current.turnOn())
  await pass(0)
  return hook
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  calls.length = 0
  trip.currentTripId = 'coorg'
  person.id = 'asha'
  repo.sharePosition.mockReset().mockImplementation(async (tripId: string) => void calls.push(`share ${tripId}`))
  repo.clearPosition.mockReset().mockImplementation(async (tripId: string) => void calls.push(`clear ${tripId}`))
  getCurrentPosition.mockReset().mockImplementation((found) => found(HERE))
  Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true })
})
afterEach(() => vi.useRealTimers())

describe('sharing where this phone is', () => {
  it('never starts by itself', async () => {
    // What the version before this one left behind.
    localStorage.setItem('trippin.share.coorg', '1')
    const { result } = await open()
    expect(result.current.isOn).toBe(false)
    expect(getCurrentPosition).not.toHaveBeenCalled()
  })

  it('sends the position at once, and every minute after that', async () => {
    const { result } = await openAndShare()
    expect(result.current.isOn).toBe(true)
    expect(repo.sharePosition).toHaveBeenCalledWith('coorg', { lat: 12.4, lng: 75.7 })
    await pass(3 * MINUTE)
    expect(calls).toEqual(['share coorg', 'share coorg', 'share coorg', 'share coorg'])
  })

  it('takes this phone off the map when it is switched off', async () => {
    const { result } = await openAndShare()
    await act(async () => result.current.turnOff())
    await pass(5 * MINUTE)
    expect(result.current.isOn).toBe(false)
    expect(calls).toEqual(['share coorg', 'clear coorg'])
  })

  it('leaves the map after a position that was still on its way, and not before', async () => {
    let arrive = () => {}
    repo.sharePosition.mockImplementation(() => new Promise<void>((resolve) => { arrive = () => { calls.push('share coorg'); resolve() } }))
    const { result } = await openAndShare()
    await act(async () => result.current.turnOff())
    expect(calls).toEqual([])
    await act(async () => arrive())
    expect(calls).toEqual(['share coorg', 'clear coorg'])
  })

  it('does not send a position that is only found after switching off', async () => {
    let find: Found = () => {}
    getCurrentPosition.mockImplementation((found) => { find = found })
    const { result } = await openAndShare()
    await act(async () => result.current.turnOff())
    await act(async () => find(HERE))
    expect(calls).toEqual(['clear coorg'])
  })

  it('does not send a position that is only found after another tab switched it off', async () => {
    let find: Found = () => {}
    getCurrentPosition.mockImplementation((found) => { find = found })
    const { result } = await openAndShare()
    localStorage.clear()
    await act(async () => find(HERE))
    expect(calls).toEqual(['clear coorg'])
    expect(result.current.isOn).toBe(false)
  })

  it('is over for good when this person signs out, whatever is still on its way', async () => {
    let arrive = () => {}
    repo.sharePosition.mockImplementation(() => new Promise<void>((resolve) => { arrive = () => { calls.push('share coorg'); resolve() } }))
    localStorage.setItem('trippin.share.asha.goa', '1')
    localStorage.setItem('trippin.share.ravi.coorg', '1')
    await openAndShare()
    let left: Promise<void> | undefined
    act(() => { left = stopSharing('asha', async () => void calls.push('leave every map')) })
    expect(calls).toEqual([])
    await act(async () => arrive())
    await left
    expect(calls.slice(0, 2)).toEqual(['share coorg', 'leave every map'])
    await pass(5 * MINUTE)
    expect(repo.sharePosition).toHaveBeenCalledOnce()
    expect(Object.keys(localStorage)).toEqual(['trippin.share.ravi.coorg'])
  })

  it('goes on after the app is opened again, until a day has passed', async () => {
    const first = await openAndShare()
    first.unmount()
    await pass(23 * HOUR)
    const second = await open()
    expect(second.result.current.isOn).toBe(true)
    expect(calls).toEqual(['share coorg', 'clear coorg', 'share coorg'])
    await pass(1 * HOUR + MINUTE)
    expect(second.result.current.isOn).toBe(false)
    expect(calls.at(-1)).toBe('clear coorg')
    second.unmount()
    expect((await open()).result.current.isOn).toBe(false)
  })

  it('stays with the trip and the person it was switched on for', async () => {
    const { result, rerender } = await openAndShare()
    trip.currentTripId = 'goa'
    rerender()
    await pass(5 * MINUTE)
    expect(result.current.isOn).toBe(false)
    expect(calls).toEqual(['share coorg', 'clear coorg'])
    trip.currentTripId = 'coorg'
    person.id = 'ravi'
    rerender()
    expect(result.current.isOn).toBe(false)
  })

  it('stops when it is switched off in another tab', async () => {
    const { result } = await openAndShare()
    localStorage.clear()
    await pass(MINUTE)
    expect(result.current.isOn).toBe(false)
    expect(calls).toEqual(['share coorg', 'clear coorg'])
  })
})

describe('when sharing does not work', () => {
  it('switches itself off and says why, if the phone refuses', async () => {
    getCurrentPosition.mockImplementation((_found, failed) => failed({ code: 1 }))
    const { result } = await openAndShare()
    expect(result.current).toMatchObject({ isOn: false, problem: expect.stringMatching(/allow it in the browser’s settings/i) })
    await pass(5 * MINUTE)
    expect(getCurrentPosition).toHaveBeenCalledOnce()
  })

  it('keeps trying when the position cannot be found just now', async () => {
    getCurrentPosition.mockImplementationOnce((_found, failed) => failed({ code: 3 }))
    const { result } = await openAndShare()
    expect(result.current).toMatchObject({ isOn: true, problem: expect.stringMatching(/couldn’t find where you are/i) })
    await pass(MINUTE)
    expect(result.current).toMatchObject({ isOn: true, problem: null })
    expect(calls).toEqual(['share coorg'])
  })

  it('keeps trying without a connection', async () => {
    repo.sharePosition.mockRejectedValueOnce(OFFLINE)
    const { result } = await openAndShare()
    expect(result.current).toMatchObject({ isOn: true, problem: expect.stringMatching(/no connection/i) })
    await pass(MINUTE)
    expect(result.current.problem).toBeNull()
  })

  it('says so when it could not leave the map', async () => {
    repo.clearPosition.mockRejectedValue(OFFLINE)
    const { result } = await openAndShare()
    await act(async () => result.current.turnOff())
    expect(result.current).toMatchObject({ isOn: false, problem: expect.stringMatching(/within 15 minutes/i) })
  })
})
