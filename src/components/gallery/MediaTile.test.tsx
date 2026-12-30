import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MediaItem } from '../../data/types'
import { ThemeProvider } from '../../providers/ThemeProvider'
import { MediaTile } from './MediaTile'

const { repo, trip } = vi.hoisted(() => ({
  repo: { deleteMedia: vi.fn(), getThumbUrl: vi.fn(), getViewSource: vi.fn(), getOriginalUrl: vi.fn() },
  trip: { currentTripId: 't1', isRouteHead: false },
}))
vi.mock('../../data', () => ({ tripRepository: repo }))
vi.mock('../../providers/TripProvider', () => ({ useTrip: () => trip }))
vi.mock('../../providers/UIProvider', () => ({ useUI: () => ({}) }))

const ITEM: MediaItem = {
  id: 'm1', place: 'Kollam', quality: 'HQ', device: 'Android', isVideo: true, ratio: '1/1', c1: '#111', c2: '#222',
  thumbPath: 'x', originalPath: 'y', originalProvider: 'supabase', uploaderName: 'Ravi', isMine: false, locationTag: null,
}

function show(item: Partial<MediaItem> = {}) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ThemeProvider>
        <MediaTile item={{ ...ITEM, ...item }} />
      </ThemeProvider>
    </QueryClientProvider>,
  )
}

const button = (name: RegExp) => screen.getByRole('button', { name })

describe('a photo in the gallery', () => {
  beforeEach(() => {
    trip.isRouteHead = false
    repo.deleteMedia.mockReset().mockResolvedValue(undefined)
    repo.getThumbUrl.mockReset().mockResolvedValue('https://example.test/thumb')
    repo.getViewSource.mockReset().mockResolvedValue({ kind: 'video', url: 'https://example.test/video' })
    repo.getOriginalUrl.mockReset().mockResolvedValue('https://example.test/original')
  })

  it('can be deleted by whoever added it, after a second tap', async () => {
    show({ isMine: true })
    fireEvent.click(button(/delete ravi's video/i))
    expect(repo.deleteMedia).not.toHaveBeenCalled()
    fireEvent.click(button(/^delete video$/i))
    await waitFor(() => expect(repo.deleteMedia).toHaveBeenCalledWith(expect.objectContaining({ id: 'm1' })))
  })

  it('can be deleted by the Route Head, and by nobody else', () => {
    show()
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument()
    trip.isRouteHead = true
    show()
    expect(button(/delete ravi's video/i)).toBeInTheDocument()
  })

  it('says why it could not be deleted, and keeps asking', async () => {
    repo.deleteMedia.mockRejectedValue(new Error('Only the person who added this, or the Route Head, can delete it.'))
    show({ isMine: true })
    fireEvent.click(button(/delete ravi's video/i))
    fireEvent.click(button(/^delete video$/i))
    expect(await screen.findByText(/only the person who added this/i)).toBeInTheDocument()
    expect(button(/keep it/i)).toBeEnabled()
  })

  it('opens full screen and closes with a tap beside it', async () => {
    show()
    fireEvent.click(button(/open ravi's video/i))
    fireEvent.click(await screen.findByRole('dialog', { name: /media viewer/i }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('explains a photo that will not open, and tries again', async () => {
    repo.getViewSource.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    show()
    fireEvent.click(button(/open ravi's video/i))
    expect(await screen.findByText(/can’t reach the server/i)).toBeInTheDocument()
    fireEvent.click(button(/try again/i))
    await waitFor(() => expect(document.querySelector('video')).toHaveAttribute('src', 'https://example.test/video'))
  })

  it('says so when a download fails', async () => {
    repo.getOriginalUrl.mockRejectedValue(new Error('Object not found'))
    show()
    fireEvent.click(button(/download ravi's video/i))
    expect(await screen.findByText('Object not found')).toBeInTheDocument()
  })
})
