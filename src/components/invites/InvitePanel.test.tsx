import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TripInvite } from '../../data/types'
import { InvitePanel } from './InvitePanel'

const { repo } = vi.hoisted(() => ({ repo: { listInvites: vi.fn(), createInvite: vi.fn(), setInviteActive: vi.fn() } }))
vi.mock('../../data', () => ({ tripRepository: repo }))
vi.mock('../../providers/TripProvider', () => ({ useTrip: () => ({ currentTripId: 't1' }) }))
vi.mock('../../providers/UIProvider', () => ({ useUI: () => ({}) }))

const invite = (id: string, changes: Partial<TripInvite> = {}): TripInvite => ({
  id, token: id.repeat(32).slice(0, 32), role: 'member', expiresAt: null, maxUses: null, uses: 3, active: true, createdAt: '2026-06-23T10:00:00Z', ...changes,
})

function show() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <InvitePanel tripId="t1" tripName="Coorg" />
    </QueryClientProvider>,
  )
}

describe('invite links', () => {
  beforeEach(() => {
    repo.listInvites.mockReset().mockResolvedValue([invite('a')])
    repo.createInvite.mockReset()
    repo.setInviteActive.mockReset().mockResolvedValue(undefined)
  })

  it('say whether they still let people in', async () => {
    repo.listInvites.mockResolvedValue([
      invite('a'),
      invite('b', { active: false }),
      invite('c', { expiresAt: '2026-01-01T00:00:00Z' }),
      invite('d', { maxUses: 3 }),
    ])
    show()
    const rows = await screen.findAllByRole('listitem')
    expect(rows.map((row) => /open|turned off|expired|used up/i.exec(row.textContent ?? '')?.[0])).toEqual(['Open', 'Turned off', 'Expired', 'Used up'])
    expect(rows.map((row) => within(row).queryAllByRole('button').map((b) => b.textContent))).toEqual([['Share', 'Turn off'], ['Turn on'], [], []])
  })

  it('can be shared again and turned off', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Share' }))
    expect(screen.getByText(new RegExp(`/join/${'a'.repeat(32)}$`))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Turn off' }))
    await waitFor(() => expect(repo.setInviteActive).toHaveBeenCalledWith('a', false))
  })

  it('show up ready to share as soon as they are made', async () => {
    const made = invite('e', { uses: 0 })
    repo.createInvite.mockResolvedValue(made)
    show()
    await screen.findByRole('listitem')
    repo.listInvites.mockResolvedValue([made, invite('a')])
    fireEvent.click(screen.getByRole('button', { name: /new invite link/i }))
    expect(await screen.findByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', expect.stringContaining('e'.repeat(32)))
  })

  it('are not made twice when the first answer got lost', async () => {
    repo.createInvite.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(invite('e'))
    repo.listInvites.mockResolvedValue([invite('e'), invite('a')])
    show()
    await screen.findAllByRole('listitem')
    const make = screen.getByRole('button', { name: /new invite link/i })
    fireEvent.click(make)
    await screen.findByText(/can’t reach the server/i)
    fireEvent.click(make)
    await screen.findByRole('link', { name: 'WhatsApp' })
    fireEvent.click(make)
    await waitFor(() => expect(repo.createInvite).toHaveBeenCalledTimes(3))
    const [first, again, next] = repo.createInvite.mock.calls.map(([, input]) => input.id)
    expect(again).toBe(first)
    expect(next).not.toBe(first)
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('say so when they did not load', async () => {
    repo.listInvites.mockRejectedValue(new TypeError('Failed to fetch'))
    show()
    expect(await screen.findByText(/couldn’t load the invite links/i)).toBeInTheDocument()
  })
})
