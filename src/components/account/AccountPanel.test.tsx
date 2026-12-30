import { act, fireEvent, render, screen } from '@testing-library/react'
import { MutationObserver, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, test, vi } from 'vitest'
import { AccountPanel } from './AccountPanel'

const { signOut } = vi.hoisted(() => ({ signOut: vi.fn() }))
vi.mock('../../data', () => ({ tripRepository: {} }))
vi.mock('../../providers/AuthProvider', () => ({ useAuth: () => ({ session: { user: { email: 'asha@example.test' } }, signOut }) }))
vi.mock('../../providers/TripProvider', () => ({ useTrip: () => ({}) }))
vi.mock('../../providers/UIProvider', () => ({ useUI: () => ({}) }))

let client: QueryClient
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  signOut.mockReset().mockResolvedValue(undefined)
  client = new QueryClient()
  render(<QueryClientProvider client={client}><AccountPanel /></QueryClientProvider>)
})

test('signs out with one tap', async () => {
  await act(async () => click('Sign out'))
  expect(signOut).toHaveBeenCalledOnce()
})

test('says what would be lost before signing out in the middle of an upload', async () => {
  await act(async () => {
    void new MutationObserver<void, Error, { id: string }>(client, { mutationKey: ['upload'], mutationFn: () => new Promise(() => {}) }).mutate({ id: 'a' })
  })
  click('Sign out')
  expect(signOut).not.toHaveBeenCalled()
  expect(screen.getByRole('alert')).toHaveTextContent('A photo or video hasn’t been uploaded yet. Signing out now loses it.')
  await act(async () => click('Sign out anyway'))
  expect(signOut).toHaveBeenCalledOnce()
})
