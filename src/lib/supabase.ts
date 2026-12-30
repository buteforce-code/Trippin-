import { AuthRetryableFetchError, createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { giveUpAfter } from './timeout'

const url: string = import.meta.env.VITE_SUPABASE_URL ?? ''
const anonKey: string = import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''

if (!url || !anonKey) {
  throw new Error("Supabase environment variables are missing.")
}

/** On a weak signal the browser itself can leave a request hanging for minutes. */
const DATABASE_LIMIT_MS = 20_000
const SIGN_IN_CHECK_LIMIT_MS = 8_000
/** For everything else: signing in, links to photos, small pictures. */
const REQUEST_LIMIT_MS = 60_000

const fetchWithLimit: typeof fetch = (input, init) => fetch(input, { ...init, signal: init?.signal ?? giveUpAfter(REQUEST_LIMIT_MS) })

export const supabase: SupabaseClient<Database> = createClient<Database>(url, anonKey, {
  db: { timeout: DATABASE_LIMIT_MS },
  global: { fetch: fetchWithLimit },
})

/**
 * Resolves once the sign-in server has answered. A paused Supabase project has no address at all,
 * so leaving for Google without asking first ends on the browser's own error page.
 */
export async function checkSignInServer(): Promise<void> {
  const response = await fetch(`${url}/auth/v1/health`, {
    headers: { apikey: anonKey },
    signal: giveUpAfter(SIGN_IN_CHECK_LIMIT_MS),
  })
  if (response.status >= 500) throw new AuthRetryableFetchError('The sign-in server is not available', response.status)
}
