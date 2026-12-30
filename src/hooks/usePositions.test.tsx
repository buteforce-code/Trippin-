import type { ReactNode } from 'react'
import { act, renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { usePositions } from './queries'

const { listPositions } = vi.hoisted(() => ({ listPositions: vi.fn() }))
vi.mock('../data', () => ({ tripRepository: { listPositions } }))
vi.mock('../providers/TripProvider', () => ({ useTrip: () => ({}) }))
vi.mock('../providers/UIProvider', () => ({ useUI: () => ({}) }))

const MINUTE = 60_000
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

it('drops a phone nobody has heard from for 15 minutes, on a phone without a connection as well', async () => {
  listPositions.mockResolvedValueOnce([{ userId: 'ravi', lat: 12.4, lng: 75.7, updatedAt: new Date().toISOString() }])
  listPositions.mockRejectedValue({ message: 'TypeError: Failed to fetch' })
  const { result } = renderHook(() => usePositions('coorg'), { wrapper })
  await pass(14 * MINUTE)
  expect(result.current).toHaveLength(1)
  await pass(2 * MINUTE)
  expect(result.current).toEqual([])
})
