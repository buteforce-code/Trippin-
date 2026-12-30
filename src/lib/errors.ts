const OFFLINE = /failed to fetch|fetch failed|networkerror|load failed|network request failed/i

/**
 * Text a traveller can act on, for anything the data layer throws.
 * Supabase rejects with plain `{ message, code }` objects, so `instanceof Error` misses them.
 */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (typeof err === 'string') return err
  if (typeof err !== 'object' || err === null) return fallback
  const { message, code } = err as { message?: unknown; code?: unknown }
  const text = typeof message === 'string' ? message : ''
  if (OFFLINE.test(text)) return 'Can’t reach the server. Check your connection and try again.'
  if (code === '42501' || /row-level security/i.test(text)) return 'You don’t have permission to change this trip.'
  if (code === '23503') return 'The person or trip this belongs to has been removed.'
  return text || fallback
}
