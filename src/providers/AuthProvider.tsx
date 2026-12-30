import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { isAuthImplicitGrantRedirectError, type AuthError, type Session } from '@supabase/supabase-js'
import { checkSignInServer, supabase } from '../lib/supabase'
import { isUnreachable } from '../lib/errors'
import { rememberInvite } from '../lib/pendingInvite'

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

function googleProblem(error: AuthError): Error {
  if (!isAuthImplicitGrantRedirectError(error)) return error
  const isCancelled = error.details?.error === 'access_denied' && error.details.code === 'unspecified_code'
  return new Error(isCancelled ? 'Google sign-in was cancelled.' : `Google sign-in did not finish. ${error.message}`)
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [status, setStatus] = useState<AuthStatus>('checking')
  const [signInError, setSignInError] = useState<unknown>(null)
  const queryClient = useQueryClient()

  useEffect(() => {
    const tooLong = setTimeout(() => setStatus((now) => (now === 'checking' ? 'unreachable' : now)), START_LIMIT_MS)

    void supabase.auth.initialize().then(({ error }) => {
      if (!error) return
      setSignInError(googleProblem(error))
      // The refusal is in the address. Left there, every reload would report it again.
      if (isAuthImplicitGrantRedirectError(error)) window.history.replaceState(null, '', window.location.pathname)
    })
    void supabase.auth.getSession().then(({ data, error }) => {
      setSession(data.session)
      setStatus(!data.session && isUnreachable(error) ? 'unreachable' : 'ready')
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next)
      if (next || event === 'SIGNED_OUT') setStatus('ready')
      // On sign-out, clear every cached query so the next account never sees
      // the previous user's trips/snapshot before a fresh fetch.
      if (event === 'SIGNED_OUT') queryClient.clear()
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
