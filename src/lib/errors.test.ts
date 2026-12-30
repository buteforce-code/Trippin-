import { describe, expect, it } from 'vitest'
import { errorMessage, isTimeout, isUnreachable } from './errors'

describe('errorMessage', () => {
  it('reads the plain objects Supabase rejects with', () => {
    expect(errorMessage({ code: 'P0001', message: 'This invite has expired' })).toBe('This invite has expired')
  })

  it('explains a lost connection in every browser’s wording', () => {
    const wordings = [
      'TypeError: Failed to fetch',
      'TypeError: network error',
      'NetworkError when attempting to fetch resource.',
      'TypeError: Load failed',
      'TypeError: The network connection was lost.',
      'TypeError: The Internet connection appears to be offline.',
    ]
    for (const message of wordings) {
      expect(errorMessage({ message, code: '' })).toMatch(/can’t reach the server/i)
    }
  })

  it('counts a timeout or a gateway page as no answer', () => {
    for (const message of ['AbortError: signal is aborted without reason', '<html><title>502 Bad Gateway</title></html>', 'upstream connect error or disconnect/reset before headers']) {
      expect(isUnreachable({ message })).toBe(true)
      expect(errorMessage({ message })).toMatch(/can’t reach the server/i)
    }
  })

  it('recognises what the libraries call a request without an answer', () => {
    for (const err of [new DOMException('signal is aborted without reason', 'AbortError'), { name: 'AuthRetryableFetchError', message: '{}', status: 503 }]) {
      expect(isUnreachable(err)).toBe(true)
      expect(errorMessage(err)).toMatch(/can’t reach the server/i)
    }
  })

  it('tells a slow server from a missing connection', () => {
    expect(isTimeout({ message: 'AbortError: signal is aborted without reason' })).toBe(true)
    expect(isTimeout(new DOMException('The request timed out', 'TimeoutError'))).toBe(true)
    expect(isTimeout(new TypeError('Failed to fetch'))).toBe(false)
  })

  it('never shows an unreadable error body', () => {
    expect(errorMessage({ message: '{}' }, 'Could not sign in.')).toBe('Could not sign in.')
    expect(errorMessage({ message: '[object Object]' }, 'Could not sign in.')).toBe('Could not sign in.')
  })

  it('does not mistake a refusal for a lost connection', () => {
    expect(isUnreachable({ code: '42501', message: 'new row violates row-level security policy' })).toBe(false)
    expect(isUnreachable(null)).toBe(false)
  })

  it('explains a blocked write', () => {
    expect(errorMessage({ code: '42501', message: 'new row violates row-level security policy' })).toMatch(/permission/i)
  })

  it('keeps an Error’s own message and falls back when there is none', () => {
    expect(errorMessage(new Error('Nope'))).toBe('Nope')
    expect(errorMessage(undefined)).toMatch(/something went wrong/i)
    expect(errorMessage({}, 'Could not save.')).toBe('Could not save.')
  })
})
