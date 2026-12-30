import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { isAuthImplicitGrantRedirectError, type AuthError, type Session } from '@supabase/supabase-js'
import { checkSignInServer, supabase } from '../lib/supabase'
import { isUnreachable } from '../lib/errors'
import { rememberInvite } from '../lib/pendingInvite'
import { stopSharing } from '../lib/sharing'
import { bestEffort } from '../lib/timeout'

/** `unreachable`: someone may well be signed in, but only the server can tell and it does not answer. */
export type AuthStatus = 'checking' | 'unreachable' | 'ready'

interface AuthContextValue {
  session: Session | null
  status: AuthStatus
  /** Why the last trip to Google came back without a sign-in. */
  signInError: unknown
  /** Leaves for Google's sign-in page, and rejects when that is out of reach. */
  signInWithGoogle: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

/** The sign-in library keeps trying for about 25 seconds, which is too long to look at a splash screen. */
const START_LIMIT_MS = 8_000
const LEAVE_MAP_LIMIT_MS = 5_000

function googleProblem(error: AuthError): Error {
  if (!isAuthImplicitGrantRedirectError(error)) return error
  const { error: reason = '', code = '' } = error.details ?? {}
  if (reason === 'access_denied' && code === 'unspecified_code') return new Error('Google sign-in was cancelled.')
  // The message comes out of the address, where anyone can write one, so only a short code is repeated.
  const name = [code, reason].find((text) => text !== 'unspecified_code' && /^\w{1,40}$/.test(text))
  return new Error(`Google sign-in did not finish${name ? ` (${name})` : ''}. Please try again.`)
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [status, setStatus] = useState<AuthStatus>('checking')
  const [signInError, setSignInError] = useState<unknown>(null)
  const queryClient = useQueryClient()

  useEffect(() => {
    const tooLong = setTimeout(() => setStatus((now) => (now === 'checking' ? 'unreachable' : now)), START_LIMIT_MS)

    void Promise.all([supabase.auth.initialize(), supabase.auth.getSession()]).then(([start, { data, error }]) => {
      const isRefusal = isAuthImplicitGrantRedirectError(start.error)
      const isOutage = isUnreachable(error) || (!isRefusal && isUnreachable(start.error))
      setSession(data.session)
      // On the way back from Google the sign-in is still in the address, so a later reload can finish it.
      setStatus(!data.session && isOutage ? 'unreachable' : 'ready')
      if (start.error && !isOutage) setSignInError(googleProblem(start.error))
      // A refusal is in the address too. Left there, every reload would report it again.
      if (isRefusal) window.history.replaceState(null, '', window.location.pathname)
    })
    let userId: string | undefined
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      // Someone else can sign in from another tab. Nothing of the last person may stay on screen.
      if (next && userId && next.user.id !== userId) queryClient.clear()
      userId = next?.user.id ?? userId
      setSession(next)
      if (next || event === 'SIGNED_OUT') setStatus('ready')
      // On sign-out, clear every cached query so the next account never sees
      // the previous user's trips/snapshot before a fresh fetch.
      if (event !== 'SIGNED_OUT') return
      queryClient.clear()
      // The session can end from another phone as well.
      if (userId) void stopSharing(userId)
    })
    return () => {
      clearTimeout(tooLong)
      sub.subscription.unsubscribe()
    }
  }, [queryClient])

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      status,
      signInError,
      signInWithGoogle: async () => {
        rememberInvite(window.location.pathname)
        await checkSignInServer()
        const { error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: window.location.origin },
        })
        if (error) throw error
      },
      signOut: async () => {
        // Only possible while still signed in. Without an answer, the position fades from the map by itself.
        if (session) {
          const leaveMap = async () => void (await supabase.from('live_locations').delete().eq('user_id', session.user.id))
          await bestEffort(stopSharing(session.user.id, leaveMap), undefined, LEAVE_MAP_LIMIT_MS)
        }
        const { error } = await supabase.auth.signOut()
        if (error) throw error
        // Drop the persisted current-trip pointer so the next account doesn't
        // inherit a stale selection from the previous one. Wrapped because
        // localStorage can throw in private-mode / locked-down browsers.
        try {
          localStorage.removeItem('trippin.currentTripId')
        } catch {
          // best-effort cleanup — ignore
        }
      },
    }),
    [session, status, signInError],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
