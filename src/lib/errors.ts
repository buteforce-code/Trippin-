/** The browser's own wording, a request we stopped waiting for, or a gateway's page in place of the database. */
const NO_ANSWER = /failed to fetch|fetch failed|networkerror|load failed|network request failed|aborterror|timed out|upstream connect error|^\s*</i

function textOf(err: unknown): string {
  if (typeof err === 'string') return err
  if (typeof err !== 'object' || err === null) return ''
  const { message } = err as { message?: unknown }
  return typeof message === 'string' ? message : ''
}

/** Whether no answer came back. What was asked for may still have happened. */
export function isUnreachable(err: unknown): boolean {
  return NO_ANSWER.test(textOf(err))
}

/**
 * Text a traveller can act on, for anything the data layer throws.
 * Supabase rejects with plain `{ message, code }` objects, so `instanceof Error` misses them.
 */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const text = textOf(err)
  const code = typeof err === 'object' && err !== null && 'code' in err ? err.code : undefined
  if (isUnreachable(err)) return 'Can’t reach the server. Check your connection and try again.'
  if (code === '42501' || /row-level security/i.test(text)) return 'You don’t have permission to change this trip.'
  if (code === '23503') return 'The person or trip this belongs to has been removed.'
  return text || fallback
}
