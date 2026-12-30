import type { ReactNode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useUploads } from './uploads'

const { uploadMedia } = vi.hoisted(() => ({ uploadMedia: vi.fn() }))
vi.mock('../data', () => ({ tripRepository: { uploadMedia } }))
vi.mock('../providers/TripProvider', () => ({ useTrip: () => ({ currentTripId: 't9' }) }))
vi.mock('../providers/UIProvider', () => ({ useUI: () => ({}) }))

const file = (name: string, tripId = 't1') => ({ tripId, id: name, file: new File(['x'], name) })

function start() {
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  return () => renderHook(() => useUploads(), { wrapper })
}

describe('uploads', () => {
  beforeEach(() => {
    uploadMedia.mockReset().mockResolvedValue(undefined)
  })

  it('go one after the other, and one that fails does not stop the rest', async () => {
    const finish: Record<string, (error?: Error) => void> = {}
    uploadMedia.mockImplementation((_trip: string, { id }: { id: string }) => new Promise<void>((resolve, reject) => { finish[id] = (error) => (error ? reject(error) : resolve()) }))
    const { result } = start()()

    act(() => result.current.send([file('a'), file('b')]))
    await waitFor(() => expect(uploadMedia).toHaveBeenCalledTimes(1))
    expect(result.current.uploads.map((upload) => upload.status)).toEqual(['pending', 'pending'])

    act(() => finish.a(new Error('No')))
    await waitFor(() => expect(uploadMedia).toHaveBeenCalledTimes(2))
    act(() => finish.b())
    await waitFor(() => expect(result.current.uploads.map((upload) => upload.status)).toEqual(['error', 'success']))
  })

  it('that failed are still there after leaving the screen, and go again under the same id', async () => {
    uploadMedia.mockRejectedValueOnce(new Error('No'))
    const open = start()
    const first = open()
    act(() => first.result.current.send([file('a')]))
    await waitFor(() => expect(first.result.current.uploads[0]?.status).toBe('error'))
    first.unmount()

    const { result } = open()
    act(() => result.current.send(result.current.uploads))
    await waitFor(() => expect(result.current.uploads.map((upload) => upload.status)).toEqual(['success']))
    expect(uploadMedia.mock.calls.map(([tripId, input]) => [tripId, input.id])).toEqual([['t1', 'a'], ['t1', 'a']])
  })

  it('go to the trip they were chosen for, on every try', async () => {
    uploadMedia.mockRejectedValueOnce(new Error('No')).mockRejectedValueOnce(new Error('No'))
    const { result } = start()()
    act(() => result.current.send([file('a', 't1'), file('b', 't2')]))
    await waitFor(() => expect(result.current.uploads.map((upload) => upload.status)).toEqual(['error', 'error']))
    act(() => result.current.send(result.current.uploads))
    await waitFor(() => expect(result.current.uploads.map((upload) => upload.status)).toEqual(['success', 'success']))
    expect(uploadMedia.mock.calls.map(([tripId, input]) => [input.id, tripId])).toEqual([['a', 't1'], ['b', 't2'], ['a', 't1'], ['b', 't2']])
  })

  it('can be dismissed once they have failed', async () => {
    uploadMedia.mockRejectedValue(new Error('No'))
    const { result } = start()()
    act(() => result.current.send([file('a')]))
    await waitFor(() => expect(result.current.uploads[0]?.status).toBe('error'))
    act(() => result.current.forget(['a']))
    await waitFor(() => expect(result.current.uploads).toEqual([]))
  })
})
