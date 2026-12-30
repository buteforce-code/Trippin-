import { Fragment, type ReactNode } from 'react'
import { APP_NAME } from '../lib/brand'
import { useAuth } from '../providers/AuthProvider'
import { LoginScreen } from '../screens/LoginScreen'
import { BrandSplash } from './motion/BrandSplash'
import { LoadErrorPage } from './ui/LoadError'

const NO_ANSWER = new Error('Signing in timed out')

/** Shows the app only to someone who is signed in. */
export function AuthGate({ children }: { children: ReactNode }) {
  const { session, status } = useAuth()

  if (status === 'checking') return <BrandSplash />
  if (status === 'unreachable') {
    return <LoadErrorPage title={`${APP_NAME} can’t open right now`} error={NO_ANSWER} onRetry={() => window.location.reload()} />
  }
  if (!session) return <LoginScreen />

  // Starts afresh for another account, so that nothing half-typed or selected carries over.
  return <Fragment key={session.user.id}>{children}</Fragment>
}
