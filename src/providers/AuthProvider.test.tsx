import { act, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthImplicitGrantRedirectError, AuthRetryableFetchError, type AuthError } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthGate } from '../components/AuthGate'
import { AuthProvider, useAuth } from './AuthProvider'

interface Result {
  data: { session: { user: { id: string } } | null }
  error: AuthError | null
}

const SESSION = { user: { id: 'u1' } }

const { auth, calls, checkSignInServer } = vi.hoisted(() => ({
  calls: [] as string[],
  auth: {
    initialize: vi.fn(),
    getSession: vi.fn(),
    signInWithOAuth: vi.fn(),
    signOut: vi.fn(),
    listener: (() => {}) as (event: string, session: unknown) => void,
    onAuthStateChange(listener: (event: string, session: unknown) => void) {
      auth.listener = listener
      return { data: { subscription: { unsubscribe: () => {} } } }
    },
  },
  checkSignInServer: vi.fn(),
}))
vi.mock('../lib/supabase', () => ({
  supabase: {
    auth,
    from: (table: string) => ({ delete: () => ({ eq: async (column: string, value: string) => void calls.push(`delete ${table} ${column}=${value}`) }) }),
  },
  checkSignInServer,
}))

function open(client = new QueryClient()) {
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <AuthGate>
          <p>The app</p>
        </AuthGate>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

const signedOut: Result = { data: { session: null }, error: null }

describe('opening the app', () => {
  beforeEach(() => {
    sessionStorage.clear()
    window.history.replaceState(null, '', '/')
    auth.initialize.mockReset().mockResolvedValue({ error: null })
    auth.getSession.mockReset().mockResolvedValue(signedOut)
    auth.signInWithOAuth.mockReset().mockResolvedValue({ error: null })
    checkSignInServer.mockReset().mockResolvedValue(undefined)
  })
  afterEach(() => vi.useRealTimers())

  it('opens for someone who is signed in', async () => {
    auth.getSession.mockResolvedValue({ data: { session: SESSION }, error: null })
    open()
    expect(await screen.findByText('The app')).toBeInTheDocument()
  })

  it('offers sign-in to someone who is not', async () => {
    open()
    expect(await screen.findByRole('button', { name: /continue with google/i })).toBeInTheDocument()
  })

  it('does not ask a signed-in person to sign in again because the server is down', async () => {
    auth.getSession.mockResolvedValue({ data: { session: null }, error: new AuthRetryableFetchError('{}', 503) })
    open()
    expect(await screen.findByRole('button', { name: /try again/i })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(/can’t reach the server.*may be asleep/i)
    expect(screen.queryByRole('button', { name: /google/i })).not.toBeInTheDocument()
  })

  it('stops waiting after a few seconds, and still opens once the server answers', async () => {
    vi.useFakeTimers()
    auth.getSession.mockReturnValue(new Promise(() => {}))
    open()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(8_000))
    expect(screen.getByRole('alert')).toHaveTextContent(/can’t open right now/i)
    act(() => auth.listener('TOKEN_REFRESHED', SESSION))
    expect(screen.getByText('The app')).toBeInTheDocument()
  })

  it('stays on this page when the sign-in server cannot be reached', async () => {
    checkSignInServer.mockRejectedValue(new TypeError('Failed to fetch'))
    open()
    fireEvent.click(await screen.findByRole('button', { name: /continue with google/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/can’t reach the server/i)
    expect(auth.signInWithOAuth).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /continue with google/i })).toBeEnabled()
  })

  it('says why Google sent someone back', async () => {
    window.history.replaceState(null, '', '/?error=access_denied')
    auth.initialize.mockResolvedValue({
      error: new AuthImplicitGrantRedirectError('none', { error: 'access_denied', code: 'unspecified_code' }),
    })
    open()
    expect(await screen.findByRole('alert')).toHaveTextContent(/google sign-in was cancelled/i)
    expect(window.location.search).toBe('')
  })

  it('does not repeat words that someone put into the address', async () => {
    auth.initialize.mockResolvedValue({
      error: new AuthImplicitGrantRedirectError('Call 555 0100 to unlock your account', { error: 'server_error', code: 'unexpected_failure' }),
    })
    open()
    expect(await screen.findByText(/did not finish \(unexpected_failure\)/i)).toBeInTheDocument()
    expect(screen.queryByText(/555 0100/)).not.toBeInTheDocument()
  })

  it('lets a reload finish a sign-in that met an outage on the way back from Google', async () => {
    window.history.replaceState(null, '', '/#access_token=x')
    auth.initialize.mockResolvedValue({ error: new AuthRetryableFetchError('Failed to fetch', 0) })
    open()
    expect(await screen.findByRole('button', { name: /try again/i })).toBeInTheDocument()
    expect(window.location.hash).toBe('#access_token=x')
  })

  it('forgets everything about the last person when another signs in from a second tab', async () => {
    const client = new QueryClient()
    client.setQueryData(['trips'], ['Goa'])
    auth.getSession.mockResolvedValue({ data: { session: SESSION }, error: null })
    open(client)
    await screen.findByText('The app')
    act(() => auth.listener('INITIAL_SESSION', SESSION))
    act(() => auth.listener('SIGNED_IN', SESSION))
    expect(client.getQueryData(['trips'])).toEqual(['Goa'])
    act(() => auth.listener('SIGNED_IN', { user: { id: 'u2' } }))
    expect(client.getQueryData(['trips'])).toBeUndefined()
    expect(screen.getByText('The app')).toBeInTheDocument()
  })

  it('takes someone off the trip map before signing them out', async () => {
    auth.getSession.mockResolvedValue({ data: { session: SESSION }, error: null })
    localStorage.setItem('trippin.share.u1.goa', '1')
    auth.signOut.mockImplementation(async () => {
      calls.push('sign out')
      return { error: null }
    })
    function SignOut() {
      const { signOut } = useAuth()
      return <button onClick={() => void signOut()}>sign out</button>
    }
    render(<QueryClientProvider client={new QueryClient()}><AuthProvider><AuthGate><SignOut /></AuthGate></AuthProvider></QueryClientProvider>)
    const button = await screen.findByText('sign out')
    await act(async () => fireEvent.click(button))
    expect(calls).toEqual(['delete live_locations user_id=u1', 'sign out'])
    // Otherwise the phone would start sending again at the next sign-in.
    expect(localStorage.getItem('trippin.share.u1.goa')).toBeNull()
  })

  it('stops sharing where this phone is when the session is ended from another one', async () => {
    auth.getSession.mockResolvedValue({ data: { session: SESSION }, error: null })
    localStorage.setItem('trippin.share.u1.goa', '1')
    open()
    await screen.findByText('The app')
    act(() => auth.listener('SIGNED_IN', SESSION))
    expect(localStorage.getItem('trippin.share.u1.goa')).toBe('1')
    act(() => auth.listener('SIGNED_OUT', null))
    expect(localStorage.getItem('trippin.share.u1.goa')).toBeNull()
  })

  it('tells an invited friend what signing in is for, and keeps their invite', async () => {
    const link = `/join/${'a'.repeat(32)}`
    window.history.replaceState(null, '', link)
    open()
    expect(await screen.findByText(/you’ve been invited to a trip/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /continue with google/i }))
    expect(sessionStorage.getItem('trippin.pendingInvite')).toBe(link)
  })
})
