/** The browser's own wording (three kinds from iPhones), a request we stopped waiting for, or a gateway's page in place of the database. */
const NO_ANSWER =
  /failed to fetch|fetch failed|networkerror|network error|load failed|connection was lost|appears to be offline|network request failed|aborterror|timed out|upstream connect error|^\s*</i
const NO_ANSWER_NAMES = ['AbortError', 'TimeoutError', 'AuthRetryableFetchError', 'FunctionsFetchError']
const TIMED_OUT = /aborterror|timeouterror|timed out/i
/** What a library makes of an error body that it could not read. */
const UNREADABLE = ['{}', '[object Object]']

function read(err: unknown, key: 'message' | 'name' | 'code'): string {
  if (typeof err !== 'object' || err === null) return ''
  const value = (err as Record<string, unknown>)[key]
  return typeof value === 'string' ? value : ''
}

function textOf(err: unknown): string {
  const text = typeof err === 'string' ? err : read(err, 'message')
  return UNREADABLE.includes(text.trim()) ? '' : text
}

/** Whether no answer came back. What was asked for may still have happened. */
export function isUnreachable(err: unknown): boolean {
  return NO_ANSWER_NAMES.includes(read(err, 'name')) || NO_ANSWER.test(textOf(err))
}

/** Whether we stopped waiting for a slow answer, as opposed to finding no connection at all. */
export function isTimeout(err: unknown): boolean {
  return TIMED_OUT.test(`${read(err, 'name')} ${textOf(err)}`)
}

/**
 * Text a traveller can act on, for anything the data layer throws.
 * Supabase rejects with plain `{ message, code }` objects, so `instanceof Error` misses them.
 */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const text = textOf(err)
  const code = read(err, 'code')
  if (isUnreachable(err)) return 'Can’t reach the server. Check your connection and try again.'
  if (code === '42501' || /row-level security/i.test(text)) return 'You don’t have permission to change this trip.'
  if (code === '23503') return 'The person or trip this belongs to has been removed.'
  return text || fallback
}
