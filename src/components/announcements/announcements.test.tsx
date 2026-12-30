import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Announcement } from '../../data/types'
import { AnnouncementCard } from './AnnouncementCard'
import { AnnouncementComposer } from './AnnouncementComposer'

const { repo } = vi.hoisted(() => ({ repo: { postAnnouncement: vi.fn(), updateAnnouncement: vi.fn(), deleteAnnouncement: vi.fn() } }))
vi.mock('../../data', () => ({ tripRepository: repo }))
vi.mock('../../providers/TripProvider', () => ({ useTrip: () => ({ currentTripId: 't1' }) }))
vi.mock('../../providers/UIProvider', () => ({ useUI: () => ({}) }))

const POST: Announcement = { id: 'a1', authorName: 'Asha', isMine: true, body: 'Bus at 6', pinned: false, createdAt: '2026-06-23T10:00:00Z' }
const show = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>)
const button = (name: RegExp) => screen.getByRole('button', { name })

beforeEach(() => Object.values(repo).forEach((call) => call.mockReset().mockResolvedValue(undefined)))

describe('writing an announcement', () => {
  it('keeps the text when posting fails, and tries again as the same post', async () => {
    repo.postAnnouncement.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    show(<AnnouncementComposer tripId="t1" />)
    const box = screen.getByRole('textbox')
    fireEvent.change(box, { target: { value: ' Bus at 6 ' } })
    fireEvent.click(button(/^post$/i))
    expect(await screen.findByText(/can’t reach the server/i)).toBeInTheDocument()
    expect(box).toHaveValue(' Bus at 6 ')

    // Changing something and changing it back leaves the same post.
    fireEvent.click(button(/pin/i))
    fireEvent.click(button(/pinned/i))
    fireEvent.change(box, { target: { value: 'Bus at 6' } })
    fireEvent.click(button(/^post$/i))
    await waitFor(() => expect(box).toHaveValue(''))
    const [first, second] = repo.postAnnouncement.mock.calls.map(([, input]) => input)
    expect(second).toEqual(first)
    expect(first.body).toBe('Bus at 6')
  })

  it('is a new post once the words change, so that it cannot replace the first one', async () => {
    repo.postAnnouncement.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    show(<AnnouncementComposer tripId="t1" />)
    const box = screen.getByRole('textbox')
    fireEvent.change(box, { target: { value: 'Bus at 6' } })
    fireEvent.click(button(/^post$/i))
    await screen.findByText(/can’t reach the server/i)

    fireEvent.change(box, { target: { value: 'Dinner at 8' } })
    fireEvent.click(button(/^post$/i))
    await waitFor(() => expect(box).toHaveValue(''))
    const [first, second] = repo.postAnnouncement.mock.calls.map(([, input]) => input)
    expect(second.body).toBe('Dinner at 8')
    expect(second.id).not.toBe(first.id)
  })

  it('starts a new post after one went through', async () => {
    show(<AnnouncementComposer tripId="t1" />)
    const box = screen.getByRole('textbox')
    for (const text of ['One', 'Two', 'Two']) {
      fireEvent.change(box, { target: { value: text } })
      fireEvent.click(button(/^post$/i))
      await waitFor(() => expect(box).toHaveValue(''))
    }
    const ids = repo.postAnnouncement.mock.calls.map(([, input]) => input.id)
    expect(new Set(ids).size).toBe(3)
  })
})

describe('an announcement', () => {
  it('can be reworded', async () => {
    show(<AnnouncementCard tripId="t1" announcement={POST} canManage />)
    fireEvent.click(button(/edit/i))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Bus at 7' } })
    fireEvent.click(button(/save/i))
    await waitFor(() => expect(repo.updateAnnouncement).toHaveBeenCalledWith('a1', { body: 'Bus at 7' }))
    await waitFor(() => expect(screen.queryByRole('textbox')).not.toBeInTheDocument())
  })

  it('can be pinned and unpinned', async () => {
    show(<AnnouncementCard tripId="t1" announcement={{ ...POST, pinned: true }} canManage />)
    fireEvent.click(button(/unpin/i))
    await waitFor(() => expect(repo.updateAnnouncement).toHaveBeenCalledWith('a1', { pinned: false }))
  })

  it('is deleted only after a second tap, and says why when that is refused', async () => {
    repo.deleteAnnouncement.mockRejectedValue(new Error('Only the person who posted this, or the Route Head, can delete it.'))
    show(<AnnouncementCard tripId="t1" announcement={POST} canManage />)
    fireEvent.click(button(/^delete$/i))
    expect(repo.deleteAnnouncement).not.toHaveBeenCalled()
    fireEvent.click(button(/delete it/i))
    expect(await screen.findByText(/only the person who posted this/i)).toBeInTheDocument()
  })

  it('has no buttons for someone who only reads it', () => {
    show(<AnnouncementCard tripId="t1" announcement={POST} canManage={false} />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
