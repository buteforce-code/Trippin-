/** The browser's own wording, a request we stopped waiting for, or a gateway's page in place of the database. */
const NO_ANSWER = /failed to fetch|fetch failed|networkerror|load failed|network request failed|aborterror|timed out|upstream connect error|^\s*</i
const NO_ANSWER_NAMES = ['AbortError', 'TimeoutError', 'AuthRetryableFetchError', 'FunctionsFetchError']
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
