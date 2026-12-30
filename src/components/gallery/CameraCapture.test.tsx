import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ThemeProvider } from '../../providers/ThemeProvider'
import { CameraCapture } from './CameraCapture'

const { uploadMedia, trip } = vi.hoisted(() => ({ uploadMedia: vi.fn(), trip: { currentTripId: 't1' } }))
vi.mock('../../data', () => ({ tripRepository: { uploadMedia } }))
vi.mock('../../providers/TripProvider', () => ({ useTrip: () => trip }))
vi.mock('../../providers/UIProvider', () => ({ useUI: () => ({}) }))

const client = new QueryClient()
const onClose = vi.fn()
const camera = () => (
  <QueryClientProvider client={client}>
    <ThemeProvider>
      <CameraCapture onClose={onClose} />
    </ThemeProvider>
  </QueryClientProvider>
)
const button = (name: string) => screen.getByRole('button', { name })

/** This browser has no live camera, so the picture comes from the phone's own camera app. */
function takePicture() {
  const { rerender } = render(camera())
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files: [new File(['x'], 'sunset.jpg', { type: 'image/jpeg' })] } })
  return rerender
}

describe('a picture taken in the app', () => {
  beforeEach(() => {
    client.clear()
    trip.currentTripId = 't1'
    onClose.mockReset()
    uploadMedia.mockReset().mockResolvedValue(undefined)
    URL.createObjectURL = () => 'blob:sunset'
    URL.revokeObjectURL = () => undefined
  })

  it('is posted, and the camera closes', async () => {
    takePicture()
    fireEvent.click(button('Post'))
    expect(await screen.findByText('Posted!')).toBeInTheDocument()
    await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 2000 })
  })

  it('stays on screen with the reason when it could not be posted, and goes again as the same one', async () => {
    uploadMedia.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    takePicture()
    fireEvent.click(button('Post'))
    expect(await screen.findByText(/can’t reach the server/i)).toBeInTheDocument()
    fireEvent.click(button('Try again'))
    await screen.findByText('Posted!')
    const [first, second] = uploadMedia.mock.calls.map(([tripId, { id }]) => `${tripId} ${id}`)
    expect(second).toBe(first)
  })

  it('goes to the trip it was taken in, even when another one is on screen by then', async () => {
    const rerender = takePicture()
    act(() => { trip.currentTripId = 't2' })
    rerender(camera())
    fireEvent.click(button('Post'))
    await screen.findByText('Posted!')
    expect(uploadMedia.mock.calls[0][0]).toBe('t1')
  })
})
